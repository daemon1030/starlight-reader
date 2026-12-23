#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const yaml = require("js-yaml");

function parseVersion(value) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) throw new Error(`정식 버전만 사용할 수 있습니다: ${value}`);
  const parts = value.split(".").map(Number);
  if (parts.some(n => !Number.isSafeInteger(n))) throw new Error("버전 번호가 너무 큽니다.");
  return parts;
}
function compareVersions(a, b) {
  const left = parseVersion(a), right = parseVersion(b);
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return Math.sign(left[i] - right[i]);
  return 0;
}
function nextVersion(current, bump = "patch") {
  const parts = parseVersion(current);
  const index = ["major", "minor", "patch"].indexOf(bump);
  if (index >= 0) {
    parts[index]++;
    for (let i = index + 1; i < 3; i++) parts[i] = 0;
    bump = parts.join(".");
  }
  parseVersion(bump);
  if (compareVersions(bump, current) <= 0) throw new Error("새 버전은 현재 버전보다 높아야 합니다.");
  return bump;
}
function parseArgs(args) {
  const flags = new Set(args.filter(a => a.startsWith("--")));
  for (const flag of flags) if (!["--dry-run", "--resume", "--draft"].includes(flag)) throw new Error(`알 수 없는 옵션: ${flag}`);
  const bumps = args.filter(a => !a.startsWith("--"));
  if (bumps.length > 1 || (flags.has("--resume") && bumps.length)) throw new Error("사용법: pnpm release [patch|minor|major|버전] [--dry-run|--resume] [--draft]");
  return { bump: bumps[0] || "patch", dryRun: flags.has("--dry-run"), resume: flags.has("--resume"), draft: flags.has("--draft") };
}
const digest = (data, algorithm = "sha256", encoding = "hex") => createHash(algorithm).update(data).digest(encoding);
function collectArtifacts(directory, version, platform) {
  const manifestName = platform === "win32" ? "latest.yml" : "latest-mac.yml";
  const manifest = yaml.load(fs.readFileSync(path.join(directory, manifestName), "utf8"));
  if (manifest?.version !== version || !Array.isArray(manifest.files) || !manifest.files.length) throw new Error("업데이트 메타데이터의 버전 또는 파일 목록이 잘못되었습니다.");
  const names = new Set([manifestName]);
  for (const file of manifest.files) {
    const name = file.url;
    if (typeof name !== "string" || !name || name !== path.basename(name) || /[\\/?#]/.test(name)) throw new Error("잘못된 업데이트 파일 경로입니다.");
    const bytes = fs.readFileSync(path.join(directory, name));
    if (digest(bytes, "sha512", "base64") !== file.sha512 || (file.size !== undefined && bytes.length !== file.size)) throw new Error(`설치 파일 검증 실패: ${name}`);
    names.add(name);
    if (platform === "win32" || name.endsWith(".zip")) {
      const blockmap = name + ".blockmap";
      if (!fs.existsSync(path.join(directory, blockmap))) throw new Error(`blockmap이 없습니다: ${blockmap}`);
      names.add(blockmap);
    }
  }
  if (platform === "win32" && ![...names].some(n => n.endsWith(".exe"))) throw new Error("Windows 설치 파일이 없습니다.");
  if (platform === "darwin" && ![...names].some(n => n.endsWith(".zip"))) throw new Error("macOS 업데이트 ZIP 파일이 없습니다.");
  return [...names].map(name => {
    const bytes = fs.readFileSync(path.join(directory, name));
    return { name, size: bytes.length, sha256: digest(bytes) };
  });
}
function execute(command, args, cwd, capture = true, input) {
  const result = spawnSync(command, args, {
    cwd, encoding: "utf8", windowsHide: true, input,
    stdio: capture ? "pipe" : "inherit",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "Never" },
  });
  if (result.error || result.status !== 0) throw new Error(`${command === "git" ? "git " + args[0] : path.basename(command)} 실행 실패${capture && result.stderr ? ": " + result.stderr.trim() : ""}`);
  return result.stdout?.trim() || "";
}
function getToken(root) {
  if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN) return process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  try { return execute("gh", ["auth", "token"], root); } catch { /* Use the existing Git login next. */ }
  try {
    const credentials = execute("git", ["credential", "fill"], root, true, "protocol=https\nhost=github.com\n\n");
    const token = credentials.match(/^password=(.+)$/m)?.[1].trim();
    if (token) return token;
  } catch { /* Never print credential helper output. */ }
  throw new Error("GitHub 인증이 필요합니다. gh auth login 또는 GH_TOKEN을 설정하세요(저장소 Contents 읽기·쓰기 권한).");
}
function githubClient(token, fetchImpl = fetch) {
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "StarLight-release" };
  return async (route, method = "GET", body, binary = false) => {
    const url = route.startsWith("https://") ? new URL(route) : new URL(route, "https://api.github.com");
    if (!["api.github.com", "uploads.github.com"].includes(url.hostname) || url.protocol !== "https:") throw new Error("허용되지 않은 GitHub API 주소입니다.");
    const response = await fetchImpl(url, {
      method, redirect: "error", signal: AbortSignal.timeout(binary ? 300_000 : 30_000),
      headers: { ...headers, ...(body === undefined ? {} : { "Content-Type": binary ? "application/octet-stream" : "application/json" }) },
      body: body === undefined ? undefined : binary ? body : JSON.stringify(body),
    });
    if (response.status === 404 && method === "GET") return null;
    if (!response.ok) throw new Error(`GitHub ${method} ${url.pathname}: HTTP ${response.status}`);
    return response.json();
  };
}
async function publishRelease(api, state, draftOnly, log = console.log) {
  const prefix = `/repos/${state.repo}`;
  let existing;
  for (let page = 1; ; page++) {
    const releases = await api(`${prefix}/releases?per_page=100&page=${page}`);
    existing = releases.find(item => item.tag_name === state.tag);
    if (existing || releases.length < 100) break;
  }
  let release = existing || await api(`${prefix}/releases`, "POST", {
    tag_name: state.tag, target_commitish: state.commit, name: `StarLight ${state.version}`,
    draft: true, prerelease: false, generate_release_notes: true,
    body: state.platform === "win32" ? "Windows x64용 StarLight 업데이트입니다." : "macOS ARM64·Intel용 StarLight 업데이트입니다.",
  });
  if (release.target_commitish !== state.commit || release.prerelease) throw new Error("기존 릴리즈의 커밋 또는 채널이 다릅니다.");
  for (const file of state.artifacts) {
    const uploaded = release.assets.find(a => a.name === file.name);
    if (uploaded) {
      if (uploaded.state !== "uploaded" || uploaded.size !== file.size || uploaded.digest !== `sha256:${file.sha256}`) throw new Error(`기존 업로드 파일이 다릅니다: ${file.name}`);
      continue;
    }
    if (!release.draft) throw new Error("게시된 릴리즈의 파일을 변경하지 않습니다.");
    log(`업로드: ${file.name}`);
    await api(release.upload_url.replace(/\{.*$/, "") + "?name=" + encodeURIComponent(file.name), "POST", fs.readFileSync(path.join(state.directory, file.name)), true);
  }
  // Re-read the server's asset list before making the release visible.
  release = await api(`${prefix}/releases/${release.id}`);
  for (const file of state.artifacts) {
    if (!release.assets.some(a => a.name === file.name && a.state === "uploaded" && a.size === file.size && a.digest === `sha256:${file.sha256}`)) throw new Error(`업로드 검증 실패: ${file.name}`);
  }
  if (!draftOnly && release.draft) release = await api(`${prefix}/releases/${release.id}`, "PATCH", { draft: false, make_latest: "true" });
  return release;
}

async function main(args = process.argv.slice(2), runtime = {}) {
  const options = parseArgs(args);
  const root = runtime.root || path.resolve(__dirname, "..");
  const git = runtime.git || ((...args) => execute("git", args, root));
  const tools = path.join(root, ".tools");
  const stateFile = path.join(tools, "release-state.json");
  const packageFile = path.join(root, "package.json");
  const pkg = JSON.parse(fs.readFileSync(packageFile, "utf8"));
  const platform = runtime.platform || process.platform;
  if (!["win32", "darwin"].includes(platform)) throw new Error("배포는 Windows 또는 macOS에서 실행하세요.");
  const branch = git("symbolic-ref", "--short", "HEAD");
  const publish = pkg.build.publish;
  const repo = `${publish.owner}/${publish.repo}`;
  const origin = git("remote", "get-url", "origin");
  if (publish.provider !== "github" || !["https://github.com/" + repo, "git@github.com:" + repo, "ssh://git@github.com/" + repo].includes(origin.replace(/\.git$/, ""))) throw new Error("origin과 GitHub 배포 저장소가 일치하지 않습니다.");
  let state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : null;
  if (state && !options.resume) throw new Error(`진행 중인 ${state.tag} 배포가 있습니다. pnpm release --resume 으로 재개하세요.`);
  if (!state && options.resume) throw new Error("재개할 배포가 없습니다.");
  const version = state?.version || nextVersion(pkg.version, options.bump);
  const tag = `v${version}`;
  console.log(`${options.dryRun ? "배포 계획" : "배포"}: ${tag} (${platform}, ${branch})`);
  if (options.dryRun) {
    console.log("커밋 상태·GitHub 권한 확인 → 버전 증가 → 단위 테스트 → 빌드 → UI 테스트(실패 시 1회 재시도) → 패키징·메타데이터 검증 → 버전 커밋·태그·push → 업로드 검증 → " + (options.draft ? "초안 유지" : "정식 릴리즈 게시"));
    console.log("작업 트리: " + (git("status", "--porcelain") ? "변경 있음(배포 전에 커밋 필요)" : "깨끗함"));
    return;
  }
  fs.mkdirSync(tools, { recursive: true });
  const lock = path.join(tools, "release.lock");
  let descriptor;
  try { descriptor = fs.openSync(lock, "wx"); fs.writeSync(descriptor, String(process.pid)); }
  catch { throw new Error("다른 배포가 실행 중이거나 release.lock이 남아 있습니다. 실행 중인 배포가 없는지 확인하세요."); }
  const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n");
  const runBin = runtime.runBin || ((name, args) => {
    console.log(`실행: ${name} ${args.join(" ")}`);
    const directory = path.join(root, "node_modules", name);
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
    const bin = typeof manifest.bin === "string" ? manifest.bin : Object.values(manifest.bin)[0];
    execute(process.execPath, [path.join(directory, bin), ...args], root, false);
  });
  try {
    const head = git("rev-parse", "HEAD");
    if (state) {
      if (state.repo !== repo || state.platform !== platform || state.branch !== branch || head !== (state.commit || state.baseCommit)) throw new Error("재개하려면 배포를 시작한 브랜치·커밋·운영체제를 유지하세요.");
      const expected = state.commit ? "" : " M package.json";
      if (git("status", "--porcelain").trim() !== expected.trim() || fs.readFileSync(packageFile, "utf8") !== state.bumpedPackage) throw new Error("배포 중 소스가 변경되었습니다. 작업 내용을 확인하세요.");
    } else if (git("status", "--porcelain")) throw new Error("수정한 코드를 먼저 git commit 하세요. 배포는 커밋된 소스를 사용합니다.");
    const api = runtime.api || githubClient(getToken(root));
    const remoteRepo = await api(`/repos/${repo}`);
    if (!remoteRepo?.permissions?.push || remoteRepo.private) throw new Error("공개 배포 저장소의 쓰기 권한이 필요합니다.");
    const latest = await api(`/repos/${repo}/releases/latest`);
    if (latest && compareVersions(version, latest.tag_name.replace(/^v/, "")) <= 0 && !(state && latest.tag_name === tag)) throw new Error("최신 배포보다 높은 버전을 사용하세요.");
    if (!state) {
      if (await api(`/repos/${repo}/git/ref/tags/${tag}`) || git("tag", "--list", tag)) throw new Error(`${tag} 태그가 이미 있습니다.`);
      const originalPackage = fs.readFileSync(packageFile, "utf8");
      const bumpedPackage = originalPackage.replace(/"version"\s*:\s*"[^"]+"/, `"version": "${version}"`);
      const outputRoot = path.join(root, "release");
      fs.mkdirSync(outputRoot, { recursive: true });
      state = { repo, platform, branch, version, tag, baseCommit: head, originalPackage, bumpedPackage, directory: fs.mkdtempSync(path.join(outputRoot, `automated-${tag}-`)), draftOnly: options.draft };
      save();
      fs.writeFileSync(packageFile, bumpedPackage);
    }
    if (!state.artifacts) {
      try {
        runBin("vitest", ["run"]);
        runBin("typescript", ["--noEmit"]);
        runBin("electron-vite", ["build"]);
        runBin("@playwright/test", ["test", "--retries=1"]);
        runBin("electron-builder", [platform === "win32" ? "--win" : "--mac", ...(platform === "win32" ? ["--x64"] : ["--arm64", "--x64", "--config.forceCodeSigning=true"]), "--publish", "never", `--config.directories.output=${state.directory}`]);
        state.artifacts = collectArtifacts(state.directory, version, platform);
        save();
      } catch (error) {
        fs.writeFileSync(packageFile, state.originalPackage);
        fs.unlinkSync(stateFile);
        state = null;
        throw error;
      }
    }
    if (JSON.stringify(collectArtifacts(state.directory, version, platform)) !== JSON.stringify(state.artifacts)) throw new Error("빌드 결과가 배포 시작 후 변경되었습니다.");
    if (!state.commit) {
      if (git("rev-parse", "HEAD") !== state.baseCommit || git("status", "--porcelain").trim() !== "M package.json" || fs.readFileSync(packageFile, "utf8") !== state.bumpedPackage) throw new Error("테스트 중 소스가 변경되었습니다. 배포를 중단합니다.");
      git("add", "--", "package.json");
      git("commit", "-m", `chore: release ${tag}`);
      state.commit = git("rev-parse", "HEAD");
      save();
    }
    const localTag = git("tag", "--list", tag);
    if (!localTag) git("tag", tag, state.commit);
    else if (git("rev-parse", `${tag}^{commit}`) !== state.commit) throw new Error("태그가 다른 커밋을 가리킵니다.");
    console.log("소스와 태그 push");
    git("push", "--atomic", "origin", `HEAD:refs/heads/${branch}`, `refs/tags/${tag}`);
    const release = await publishRelease(api, state, state.draftOnly, console.log);
    state.url = release.html_url;
    state.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(state.directory, "release-report.json"), JSON.stringify(state, null, 2) + "\n");
    fs.unlinkSync(stateFile);
    state = null;
    console.log(`${release.draft ? "초안 업로드" : "배포"} 완료: ${release.html_url}`);
  } catch (error) {
    if (state) console.error(`배포 상태를 보관했습니다. 원인을 해결한 뒤 pnpm release --resume 을 실행하세요.\n상태: ${stateFile}`);
    throw error;
  } finally {
    fs.closeSync(descriptor);
    fs.unlinkSync(lock);
  }
}
module.exports = { parseArgs, nextVersion, compareVersions, collectArtifacts, githubClient, publishRelease, main };
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
