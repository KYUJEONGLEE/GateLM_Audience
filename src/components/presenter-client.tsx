"use client";

import Image from "next/image";
import QRCode from "qrcode";
import {
  Copy,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Plus,
  QrCode as QrCodeIcon,
  ShieldCheck
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import type { SessionRecord } from "@/lib/shared/types";

const CSRF_HEADER = "x-gatelm-audience-csrf";

type AuthPayload = {
  authenticated: boolean;
  csrfToken: string | null;
};

export function PresenterClient() {
  const [authState, setAuthState] = useState<"loading" | "signed-out" | "signed-in">("loading");
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "danger" | "success"; text: string } | null>(null);

  const joinUrl = useMemo(
    () => (session && typeof window !== "undefined" ? `${window.location.origin}/join/${session.code}` : null),
    [session]
  );

  const applySession = useCallback(async (nextSession: SessionRecord | null) => {
    setSession(nextSession);
    if (!nextSession) {
      setQrDataUrl(null);
      return;
    }

    const url = `${window.location.origin}/join/${nextSession.code}`;
    setQrDataUrl(
      await QRCode.toDataURL(url, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 720,
        color: { dark: "#132b2d", light: "#ffffff" }
      })
    );
  }, []);

  const loadSession = useCallback(async () => {
    const response = await fetch("/api/presenter/session", { cache: "no-store" });
    if (response.status === 401) {
      setAuthState("signed-out");
      setCsrfToken(null);
      return;
    }
    const payload = (await response.json()) as { session?: SessionRecord | null };
    if (response.ok) {
      await applySession(payload.session ?? null);
    }
  }, [applySession]);

  const bootstrap = useCallback(async () => {
    try {
      const response = await fetch("/api/presenter/auth", { cache: "no-store" });
      const payload = (await response.json()) as AuthPayload;
      setCsrfToken(payload.csrfToken);
      setAuthState(payload.authenticated ? "signed-in" : "signed-out");
      if (payload.authenticated) {
        await loadSession();
      }
    } catch {
      setAuthState("signed-out");
      setMessage({ tone: "danger", text: "발표자 화면에 연결할 수 없습니다." });
    }
  }, [loadSession]);

  useEffect(() => {
    const timer = window.setTimeout(() => void bootstrap(), 0);
    return () => window.clearTimeout(timer);
  }, [bootstrap]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction("login");
    setMessage(null);
    try {
      const response = await fetch("/api/presenter/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret })
      });
      const payload = (await response.json()) as AuthPayload & { error?: { message: string } };
      if (!response.ok) {
        setMessage({ tone: "danger", text: payload.error?.message ?? "발표자 인증에 실패했습니다." });
        return;
      }
      setSecret("");
      setCsrfToken(payload.csrfToken);
      setAuthState("signed-in");
      await loadSession();
    } catch {
      setMessage({ tone: "danger", text: "발표자 화면에 연결할 수 없습니다." });
    } finally {
      setBusyAction(null);
    }
  }

  async function logout() {
    if (!csrfToken) return;
    setBusyAction("logout");
    await fetch("/api/presenter/auth", {
      method: "DELETE",
      headers: { [CSRF_HEADER]: csrfToken }
    }).catch(() => undefined);
    setAuthState("signed-out");
    setCsrfToken(null);
    setSession(null);
    setQrDataUrl(null);
    setBusyAction(null);
  }

  async function createSession() {
    if (!csrfToken) return;
    setBusyAction("create");
    setMessage(null);
    try {
      const response = await fetch("/api/presenter/session", {
        method: "POST",
        headers: { [CSRF_HEADER]: csrfToken }
      });
      const payload = (await response.json()) as {
        session?: SessionRecord;
        error?: { message: string };
      };
      if (!response.ok || !payload.session) {
        setMessage({ tone: "danger", text: payload.error?.message ?? "참여 QR을 만들지 못했습니다." });
        return;
      }
      await applySession(payload.session);
    } catch {
      setMessage({ tone: "danger", text: "참여 QR을 만들지 못했습니다." });
    } finally {
      setBusyAction(null);
    }
  }

  if (authState === "loading") {
    return (
      <main className="centered-state"><LoaderCircle className="spin" size={26} /><span>발표자 화면 확인 중</span></main>
    );
  }

  if (authState === "signed-out") {
    return (
      <main className="presenter-login-shell">
        <section className="presenter-login-panel">
          <div className="product-mark"><ShieldCheck size={19} /> GateLM</div>
          <h1>발표자 로그인</h1>
          <p>청중 참여용 QR 코드를 생성합니다.</p>
          <form onSubmit={login}>
            <input
              aria-hidden="true"
              autoComplete="username"
              className="visually-hidden-input"
              name="username"
              readOnly
              tabIndex={-1}
              type="text"
              value="presenter"
            />
            <label htmlFor="presenter-secret">Presenter secret</label>
            <div className="secret-input-wrap">
              <LockKeyhole aria-hidden="true" size={18} />
              <input
                autoComplete="current-password"
                id="presenter-secret"
                onChange={(event) => setSecret(event.target.value)}
                type="password"
                value={secret}
              />
            </div>
            <button className="primary-action" disabled={!secret || busyAction === "login"} type="submit">
              {busyAction === "login" ? <LoaderCircle className="spin" size={19} /> : <ShieldCheck size={19} />}
              로그인
            </button>
          </form>
          {message && <div className="inline-message" data-tone={message.tone}>{message.text}</div>}
        </section>
      </main>
    );
  }

  return (
    <main className="presenter-shell presenter-qr-shell">
      <header className="presenter-header presenter-qr-header">
        <div>
          <div className="product-mark"><ShieldCheck size={18} /> GateLM</div>
          <h1>청중 참여</h1>
        </div>
        <button className="icon-button" disabled={busyAction === "logout"} onClick={logout} title="로그아웃" type="button">
          <LogOut size={18} />
        </button>
      </header>

      {!session ? (
        <section className="empty-session presenter-qr-empty">
          <QrCodeIcon size={42} />
          <h2>참여 QR을 만들어 주세요</h2>
          <p>QR을 생성하면 청중이 바로 질문을 보낼 수 있습니다.</p>
          <button className="primary-action compact" disabled={busyAction === "create"} onClick={createSession} type="button">
            {busyAction === "create" ? <LoaderCircle className="spin" size={18} /> : <Plus size={18} />}
            QR 만들기
          </button>
        </section>
      ) : (
        <section className="presenter-qr-stage">
          <div className="presenter-qr-title">
            <h2>QR 코드를 스캔해 참여해 주세요</h2>
            <p>청중의 요청은 실제 GateLM을 통해 전달됩니다.</p>
          </div>

          <div className="presenter-qr-visual">
            {qrDataUrl ? (
              <Image
                alt={`청중 참여 코드 ${session.code} QR 코드`}
                height={360}
                priority
                src={qrDataUrl}
                unoptimized
                width={360}
              />
            ) : (
              <div className="presenter-qr-placeholder"><LoaderCircle className="spin" /></div>
            )}
          </div>

          <strong className="presenter-qr-code">{session.code}</strong>

          <div className="presenter-qr-actions">
            <button
              className="secondary-button"
              disabled={!joinUrl}
              onClick={() => joinUrl && void navigator.clipboard.writeText(joinUrl)}
              type="button"
            ><Copy size={17} />참여 링크 복사</button>
            <button
              className="secondary-button"
              disabled={!joinUrl}
              onClick={() => joinUrl && window.open(joinUrl, "_blank", "noopener,noreferrer")}
              type="button"
            ><ExternalLink size={17} />청중 화면 열기</button>
            <button
              className="secondary-button"
              disabled={busyAction === "create"}
              onClick={createSession}
              type="button"
            >{busyAction === "create" ? <LoaderCircle className="spin" size={17} /> : <Plus size={17} />}새 QR</button>
          </div>
        </section>
      )}

      {message && <div className="inline-message wide" data-tone={message.tone}>{message.text}</div>}
    </main>
  );
}
