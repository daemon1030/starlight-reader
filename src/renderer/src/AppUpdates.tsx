import { useEffect, useState } from "react";
import type { UpdateState } from "../../shared/types";

export function AppUpdates({ banner = false }: { banner?: boolean }) {
  const [state, setState] = useState<UpdateState | null>(null);
  const [requestError, setRequestError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    let receivedEvent = false;
    const unsubscribe = window.folio.onUpdateState((value) => {
      receivedEvent = true;
      if (active) setState(value);
    });
    void window.folio.getUpdateState().then((value) => {
      if (active && !receivedEvent) setState(value);
    }).catch(() => { if (active) setRequestError(true); });
    return () => { active = false; unsubscribe(); };
  }, []);

  async function action() {
    setBusy(true);
    setRequestError(false);
    try {
      if (state?.status === "ready") await window.folio.installUpdate();
      else await window.folio.checkForUpdates();
    } catch {
      setRequestError(true);
    } finally {
      setBusy(false);
    }
  }

  if (banner && state?.status !== "ready") return null;
  const status = state?.status;
  const text = requestError ? "업데이트 상태를 확인하지 못했습니다. 다시 시도하세요."
    : status === "disabled" ? "자동 업데이트는 설치된 Windows·macOS 앱에서 사용할 수 있습니다."
    : status === "checking" ? "새 버전을 확인하고 있습니다."
    : status === "downloading" ? `${state?.version} 다운로드 중 · ${state?.percent ?? 0}%`
    : status === "ready" ? `${state?.version} 업데이트 준비 완료`
    : status === "up-to-date" ? "최신 버전입니다."
    : status === "error" ? "업데이트에 실패했습니다. 인터넷 연결을 확인하고 다시 시도하세요."
    : "실행 시와 6시간마다 새 버전을 확인하고 자동으로 다운로드합니다.";
  return (
    <section className={banner ? "update-banner" : "app-updates"} aria-label="앱 업데이트">
      {!banner && <strong>앱 업데이트{state ? ` · v${state.currentVersion}` : ""}</strong>}
      <p role="status">{text}</p>
      <button type="button" className={banner ? "primary" : ""} onClick={() => void action()}
        disabled={busy || !state || ["disabled", "checking", "downloading"].includes(status!)}>
        {status === "ready" ? "재시작하고 업데이트" : "업데이트 확인"}
      </button>
    </section>
  );
}
