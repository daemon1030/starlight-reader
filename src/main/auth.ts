import { app, safeStorage, shell } from "electron";
import { createServer } from "node:http";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AuthStatus } from "../shared/types";
const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const tokenUrl = `${issuer}/api/accounts/oauth/token`;
const scope =
  "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
interface Account {
  id: string;
  subject: string;
  label: string;
  email: string;
  access?: string;
  refresh?: string;
  idToken?: string;
  expiry?: number;
  scopes?: string[];
}
interface Vault {
  host: string;
  apiKey?: string;
  active?: string;
  accounts: Account[];
}
interface Tokens {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in: number;
  scope?: string;
}
let vault: Vault | undefined;
const refreshFlights = new Map<string, Promise<string>>();
let pending = false;
function path() {
  return join(app.getPath("userData"), "credentials.enc");
}
function getVault(): Vault {
  if (vault) return vault;
  if (existsSync(path())) {
    if (!safeStorage.isEncryptionAvailable())
      throw new Error("보안 저장소를 사용할 수 없습니다.");
    vault = JSON.parse(
      safeStorage.decryptString(readFileSync(path())),
    ) as Vault;
  } else vault = { host: `urn:uuid:${randomUUID()}`, accounts: [] };
  return vault;
}
function persist() {
  if (!safeStorage.isEncryptionAvailable())
    throw new Error("OS 보안 저장소를 사용할 수 없습니다.");
  const tmp = `${path()}.tmp`;
  writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(getVault())), {
    mode: 0o600,
  });
  renameSync(tmp, path());
}
export function status(): AuthStatus {
  const v = getVault();
  return {
    apiKey: Boolean(v.apiKey),
    accounts: v.accounts.map((a) => ({
      id: a.id,
      label: a.label,
      connected: Boolean(a.refresh || a.access),
    })),
    activeAccount: v.active,
  };
}
export function saveApiKey(key: string) {
  getVault().apiKey = key.trim() || undefined;
  persist();
}
export function apiKey() {
  const key = getVault().apiKey;
  if (!key) throw new Error("설정에서 OpenAI API 키를 연결하세요.");
  return key;
}
export function selectAccount(id: string) {
  if (!getVault().accounts.some((a) => a.id === id))
    throw new Error("계정을 찾을 수 없습니다.");
  getVault().active = id;
  persist();
  return status();
}
async function exchange(params: Record<string, string>): Promise<Tokens> {
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, resource }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new Error(`OAuth 토큰 요청 실패 (${response.status})`);
  return response.json() as Promise<Tokens>;
}
export async function signIn(id?: string): Promise<AuthStatus> {
  if (pending) throw new Error("이미 로그인 요청이 진행 중입니다.");
  pending = true;
  try {
    const v = getVault();
    persist();
    const existing = v.accounts.find((a) => a.id === id);
    const state = randomBytes(24).toString("base64url"),
      nonce = randomBytes(24).toString("base64url"),
      verifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const { code, clientId, redirect } = await new Promise<{
      code: string;
      clientId: string;
      redirect: string;
    }>((resolve, reject) => {
      let redirect = "";
      const finish = (
        err?: Error,
        result?: { code: string; clientId: string; redirect: string },
      ) => {
        clearTimeout(timer);
        server.close();
        if (err) reject(err);
        else resolve(result!);
      };
      const server = createServer((req, res) => {
        const url = new URL(req.url || "/", redirect);
        if (url.pathname !== "/auth/callback") {
          res.writeHead(404).end();
          return;
        }
        if (url.searchParams.get("state") !== state) {
          res.writeHead(400).end("Invalid state");
          return;
        }
        const code = url.searchParams.get("code"),
          clientId = url.searchParams.get("client_id") || existing?.id;
        if (
          url.searchParams.has("error") ||
          !code ||
          !clientId ||
          (existing && clientId !== existing.id)
        ) {
          res.writeHead(400).end("Sign-in cancelled or invalid.");
          finish(new Error("로그인이 취소되었거나 유효하지 않습니다."));
          return;
        }
        res
          .writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
          .end("StarLight로 돌아가세요. 인증 결과를 확인합니다.");
        finish(undefined, { code, clientId, redirect });
      });
      const timer = setTimeout(
        () => finish(new Error("로그인 시간이 초과되었습니다.")),
        180000,
      );
      server.on("error", (e) => finish(e));
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (!address || typeof address === "string") {
          finish(new Error("콜백 서버를 열 수 없습니다."));
          return;
        }
        redirect = `http://127.0.0.1:${address.port}/auth/callback`;
        const params: Record<string, string> = {
          client_id: existing?.id || "dynamic_agent_client",
          ext_agent_host_id: v.host,
          response_type: "code",
          redirect_uri: redirect,
          scope,
          resource,
          state,
          nonce,
          code_challenge_method: "S256",
          code_challenge: challenge,
        };
        if (!existing) params.agent_name_hint = "StarLight";
        else if (existing.idToken) params.id_token_hint = existing.idToken;
        shell
          .openExternal(
            `${issuer}/api/accounts/authorize?${new URLSearchParams(params)}`,
          )
          .catch((e) => finish(e));
      });
    });
    const tokens = await exchange({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirect,
    });
    if (
      !tokens.id_token ||
      !tokens.scope?.split(" ").includes("chatgpt.tokens.use.direct")
    )
      throw new Error("ChatGPT 구독 사용 권한이 승인되지 않았습니다.");
    const config = (await fetch(
      `${issuer}/.well-known/openid-configuration`,
    ).then((r) => r.json())) as { jwks_uri: string };
    const { payload } = await jwtVerify(
      tokens.id_token,
      createRemoteJWKSet(new URL(config.jwks_uri)),
      { issuer, audience: clientId },
    );
    if (
      payload.nonce !== nonce ||
      !payload.sub ||
      (existing && payload.sub !== existing.subject)
    )
      throw new Error("인증 계정 또는 nonce가 일치하지 않습니다.");
    const email = typeof payload.email === "string" ? payload.email : "";
    const account: Account = {
      id: clientId,
      subject: payload.sub,
      email,
      label: `${email || "ChatGPT"} · ${clientId.slice(-6)}`,
      access: tokens.access_token,
      refresh: tokens.refresh_token,
      idToken: tokens.id_token,
      expiry: Date.now() + tokens.expires_in * 1000,
      scopes: tokens.scope.split(" "),
    };
    v.accounts = v.accounts.filter((a) => a.id !== clientId).concat(account);
    v.active = clientId;
    persist();
    return status();
  } finally {
    pending = false;
  }
}
export async function oauthToken(): Promise<string> {
  const v = getVault();
  const account = v.accounts.find((a) => a.id === v.active);
  if (!account?.access) throw new Error("ChatGPT 계정을 연결하세요.");
  if ((account.expiry || 0) > Date.now() + 60000) return account.access;
  if (!account.refresh) throw new Error("다시 로그인하세요.");
  if (!refreshFlights.has(account.id))
    refreshFlights.set(
      account.id,
      (async () => {
        const tokens = await exchange({
          grant_type: "refresh_token",
          client_id: account.id,
          refresh_token: account.refresh!,
        });
        account.access = tokens.access_token;
        account.refresh = tokens.refresh_token || account.refresh;
        account.expiry = Date.now() + tokens.expires_in * 1000;
        persist();
        return tokens.access_token;
      })().finally(() => {
        refreshFlights.delete(account.id);
      }),
    );
  return refreshFlights.get(account.id)!;
}
export async function signOut(id: string) {
  const a = getVault().accounts.find((a) => a.id === id);
  if (!a) return status();
  await refreshFlights.get(id)?.catch(() => {});
  let confirmed = true;
  if (a.refresh)
    try {
      const config = (await fetch(
        `${issuer}/.well-known/openid-configuration`,
      ).then((r) => r.json())) as { revocation_endpoint: string };
      const response = await fetch(config.revocation_endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          token: a.refresh,
          token_type_hint: "refresh_token",
          client_id: id,
        }),
      });
      confirmed = response.ok;
    } catch {
      confirmed = false;
    }
  a.access = undefined;
  a.refresh = undefined;
  a.idToken = undefined;
  a.expiry = undefined;
  persist();
  if (!confirmed)
    throw new Error(
      "로컬 로그아웃 완료. 원격 세션 취소는 확인되지 않았습니다.",
    );
  return status();
}
