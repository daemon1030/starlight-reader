import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import yaml from "js-yaml";
import release from "../scripts/release.cjs";

const directories = [];
const tempRoot = fs.realpathSync(os.tmpdir());
const temporary = () => {
  const dir = fs.mkdtempSync(path.join(tempRoot, "starlight-release-"));
  directories.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of directories.splice(0)) {
    const resolved = fs.realpathSync(dir);
    if (path.dirname(resolved) !== tempRoot || !path.basename(resolved).startsWith("starlight-release-")) throw new Error("Unexpected test cleanup path");
    fs.rmSync(resolved, { recursive: true, force: true });
  }
});

function artifacts(directory, version = "0.1.2") {
  fs.mkdirSync(directory, { recursive: true });
  const name = `StarLight-Setup-${version}-x64.exe`;
  const bytes = Buffer.from("test installer " + version);
  fs.writeFileSync(path.join(directory, name), bytes);
  fs.writeFileSync(path.join(directory, name + ".blockmap"), "blockmap");
  fs.writeFileSync(path.join(directory, "latest.yml"), yaml.dump({ version, files: [{ url: name, size: bytes.length, sha512: createHash("sha512").update(bytes).digest("base64") }] }));
}
function fixture({ failUpload = false, failTests = false, failStep } = {}) {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const root = temporary(), remote = temporary();
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Release Test");
  git("config", "user.email", "release@example.test");
  git("config", "core.autocrlf", "false");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", path.join(root, ".git/test-hooks"));
  execFileSync("git", ["init", "--bare", remote], { stdio: "pipe" });
  git("remote", "add", "origin", remote);
  fs.writeFileSync(path.join(root, ".gitignore"), ".tools/\nrelease/\n");
  const original = JSON.stringify({ version: "0.1.1", build: { publish: { provider: "github", owner: "test-owner", repo: "test-repo" } } }, null, 2) + "\n";
  fs.writeFileSync(path.join(root, "package.json"), original);
  git("add", "."); git("commit", "-m", "initial source");
  let draft = null, shouldFailUpload = failUpload;
  const calls = [];
  const api = vi.fn(async (route, method = "GET", body, binary) => {
    calls.push({ route, method });
    if (route === "/repos/test-owner/test-repo") return { private: false, permissions: { push: true } };
    if (route.endsWith("/releases/latest") || route.includes("/git/ref/")) return null;
    if (route.includes("/releases?")) return draft ? [structuredClone(draft)] : [];
    if (method === "POST" && route.endsWith("/releases")) {
      draft = { ...body, id: 123, assets: [], upload_url: "https://uploads.github.com/upload{?name}", html_url: "https://github.com/test-owner/test-repo/releases/tag/v0.1.2" };
      return structuredClone(draft);
    }
    if (binary) {
      if (shouldFailUpload) { shouldFailUpload = false; throw new Error("upload offline"); }
      draft.assets.push({ name: new URL(route).searchParams.get("name"), size: body.length, state: "uploaded", digest: "sha256:" + createHash("sha256").update(body).digest("hex") });
      return structuredClone(draft.assets.at(-1));
    }
    if (method === "PATCH") { Object.assign(draft, body); return structuredClone(draft); }
    if (route.endsWith("/releases/123")) return structuredClone(draft);
    throw new Error("Unexpected API call: " + route);
  });
  const runBin = vi.fn((name, args) => {
    if (name === "vitest" && failTests) throw new Error("tests failed");
    if (name === failStep) throw new Error("build check failed");
    if (name === "electron-builder") artifacts(args.find(a => a.startsWith("--config.directories.output=")).split("=")[1]);
  });
  const runtime = { root, platform: "win32", api, runBin, git: (...args) => args.join(" ") === "remote get-url origin" ? "https://github.com/test-owner/test-repo.git" : git(...args) };
  return { root, git, api, calls, runBin, runtime, original, draft: () => draft };
}

describe("release automation", () => {
  it("increments patch/minor/major and validates explicit versions", () => {
    expect(release.nextVersion("0.1.1")).toBe("0.1.2");
    expect(release.nextVersion("0.1.9", "minor")).toBe("0.2.0");
    expect(release.nextVersion("0.1.9", "major")).toBe("1.0.0");
    expect(release.nextVersion("0.1.1", "0.3.0")).toBe("0.3.0");
    for (const value of ["0.1.1", "0.1.0", "01.2.0", "1.2.3-beta", "garbage"]) expect(() => release.nextVersion("0.1.1", value)).toThrow();
    expect(() => release.parseArgs(["--unknown"])).toThrow();
    expect(() => release.parseArgs(["minor", "--resume"])).toThrow();
  });

  it("rejects stale metadata, corrupted installers, missing blockmaps and path traversal", () => {
    const dir = temporary(); artifacts(dir);
    expect(release.collectArtifacts(dir, "0.1.2", "win32")).toHaveLength(3);
    expect(() => release.collectArtifacts(dir, "0.1.3", "win32")).toThrow();
    fs.appendFileSync(path.join(dir, "StarLight-Setup-0.1.2-x64.exe"), "corruption");
    expect(() => release.collectArtifacts(dir, "0.1.2", "win32")).toThrow(/검증 실패/);
    artifacts(dir); fs.unlinkSync(path.join(dir, "StarLight-Setup-0.1.2-x64.exe.blockmap"));
    expect(() => release.collectArtifacts(dir, "0.1.2", "win32")).toThrow(/blockmap/);
    fs.writeFileSync(path.join(dir, "latest.yml"), yaml.dump({ version: "0.1.2", files: [{ url: "../outside.exe" }] }));
    expect(() => release.collectArtifacts(dir, "0.1.2", "win32")).toThrow(/경로/);
  });

  it("runs checks before committing/pushing and publishes only after all verified uploads", async () => {
    const f = fixture();
    await release.main([], f.runtime);
    expect(f.runBin.mock.calls.map(c => c[0])).toEqual(["vitest", "typescript", "electron-vite", "@playwright/test", "electron-builder"]);
    expect(JSON.parse(fs.readFileSync(path.join(f.root, "package.json"))).version).toBe("0.1.2");
    expect(f.git("show", "v0.1.2:package.json")).toContain('"0.1.2"');
    expect(f.git("ls-remote", "origin", "refs/tags/v0.1.2")).toContain(f.git("rev-parse", "HEAD"));
    expect(f.draft().draft).toBe(false);
    expect(f.draft().assets).toHaveLength(3);
    expect(f.git("status", "--porcelain")).toBe("");
    expect(fs.existsSync(path.join(f.root, ".tools/release-state.json"))).toBe(false);
  });

  it("restores the version and never tags, pushes or uploads when tests fail", async () => {
    const f = fixture({ failTests: true });
    const before = f.git("rev-parse", "HEAD");
    await expect(release.main([], f.runtime)).rejects.toThrow("tests failed");
    expect(fs.readFileSync(path.join(f.root, "package.json"), "utf8")).toBe(f.original);
    expect(f.git("rev-parse", "HEAD")).toBe(before);
    expect(f.git("tag", "--list")).toBe("");
    expect(f.api.mock.calls.every(c => !c[1] || c[1] === "GET")).toBe(true);
    expect(f.runBin).toHaveBeenCalledTimes(1);
  });

  it("resumes a failed upload without incrementing or rebuilding again", async () => {
    const f = fixture({ failUpload: true });
    await expect(release.main([], f.runtime)).rejects.toThrow("upload offline");
    expect(f.draft().draft).toBe(true);
    await expect(release.main([], f.runtime)).rejects.toThrow(/--resume/);
    const releaseCommit = f.git("rev-parse", "HEAD");
    await release.main(["--resume"], f.runtime);
    expect(f.git("rev-parse", "HEAD")).toBe(releaseCommit);
    expect(f.runBin).toHaveBeenCalledTimes(5);
    expect(f.draft().draft).toBe(false);
  });

  it.each(["typescript", "electron-vite", "@playwright/test", "electron-builder"])("does not publish when %s fails", async failStep => {
    const f = fixture({ failStep });
    await expect(release.main([], f.runtime)).rejects.toThrow("build check failed");
    expect(fs.readFileSync(path.join(f.root, "package.json"), "utf8")).toBe(f.original);
    expect(f.git("tag", "--list")).toBe("");
    expect(f.api.mock.calls.every(c => !c[1] || c[1] === "GET")).toBe(true);
  });

  it("dry-run has no mutations or API requests; dirty sources block publication", async () => {
    const f = fixture();
    await release.main(["--dry-run"], f.runtime);
    expect(f.api).not.toHaveBeenCalled();
    expect(f.runBin).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(f.root, ".tools"))).toBe(false);
    fs.writeFileSync(path.join(f.root, "uncommitted.txt"), "new code");
    await expect(release.main([], f.runtime)).rejects.toThrow(/commit/);
    expect(f.api).not.toHaveBeenCalled();
  });

  it("keeps a requested draft unpublished", async () => {
    const f = fixture();
    await release.main(["--draft"], f.runtime);
    expect(f.draft().draft).toBe(true);
    expect(f.calls.some(c => c.method === "PATCH")).toBe(false);
  });

  it("never publishes a server asset with a mismatched digest", async () => {
    const f = fixture({ failUpload: true });
    await expect(release.main([], f.runtime)).rejects.toThrow();
    const state = JSON.parse(fs.readFileSync(path.join(f.root, ".tools/release-state.json")));
    f.draft().assets.push({ name: state.artifacts[0].name, state: "uploaded", size: state.artifacts[0].size, digest: "sha256:wrong" });
    await expect(release.main(["--resume"], f.runtime)).rejects.toThrow(/파일이 다릅니다/);
    expect(f.draft().draft).toBe(true);
  });

  it("does not send authentication headers to other hosts or follow redirects", async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    const api = release.githubClient("test-token", fetch);
    await expect(api("https://elsewhere.example/upload", "POST", Buffer.from("x"), true)).rejects.toThrow(/주소/);
    expect(fetch).not.toHaveBeenCalled();
    await api("/repos/test/repo");
    expect(fetch.mock.calls[0][1].redirect).toBe("error");
  });
});
