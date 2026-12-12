"use client";
import { useCallback, useEffect, useRef, useState, useId } from "react";
import { QrCode, KeyRound } from "lucide-react";
type QR = { id: string; qr: string; number: number; expiresAt: string };
export function NativeKagimoLogin({
  endpoint,
  onSuccess,
  successPath = "/",
  buttonClass = "primary",
  preview = false,
}: {
  endpoint: string;
  onSuccess?: () => void | Promise<void>;
  successPath?: string;
  buttonClass?: string;
  preview?: boolean;
}) {
  const [tab, setTab] = useState<"email" | "qr">("qr");
  const tabId = useId();
  const [qr, setQR] = useState<QR | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [remaining, setRemaining] = useState(60);
  const mounted = useRef(true),
    generation = useRef(0),
    starting = useRef<Promise<QR> | null>(null),
    popup = useRef<Window | null>(null),
    popupState = useRef(""),
    complete = useRef(false),
    success = useRef(onSuccess);
  success.current = onSuccess;
  const call = useCallback(
    async (body: unknown) => {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error || "本人確認を完了できませんでした");
      return data;
    },
    [endpoint],
  );
  const done = useCallback(async () => {
    if (complete.current) return;
    complete.current = true;
    setStatus("本人確認できました。ログインしています…");
    try {
      if (success.current) await success.current();
      else window.location.assign(successPath);
    } catch {
      complete.current = false;
      setError("ログイン後の画面を開けませんでした。もう一度お試しください。");
    }
  }, [successPath]);
  const startQR = useCallback(async () => {
    const current = ++generation.current;
    setError("");
    setStatus("QRを準備しています…");
    setBusy(true);
    setQR(null);
    complete.current = false;
    starting.current ??= call({ action: "qr" }) as Promise<QR>;
    try {
      const result = await starting.current;
      if (mounted.current && current === generation.current) {
        setQR(result);
        setStatus("スマホでQRを読み取り、PCの2桁の番号を入力してください");
      }
    } catch (e) {
      if (mounted.current && current === generation.current) {
        setError(e instanceof Error ? e.message : "QRを表示できませんでした");
        setStatus("");
      }
    } finally {
      starting.current = null;
      if (mounted.current && current === generation.current) setBusy(false);
    }
  }, [call]);
  useEffect(() => {
    mounted.current = true;
    if (!preview) void startQR();
    return () => {
      mounted.current = false;
      generation.current++;
      popup.current?.close();
    };
  }, [startQR, preview]);
  useEffect(() => {
    if (!qr) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await call({ action: "poll", id: qr.id });
        if (stopped || !mounted.current) return;
        if (result.status === "complete") {
          await done();
          return;
        }
        if (result.status === "expired" || result.status === "denied") {
          setQR(null);
          setStatus("");
          setError(
            result.status === "denied"
              ? "このログインは取り消されました。"
              : "QRの有効期限が切れました。表示し直してください。",
          );
          return;
        }
        if (result.status === "scanned")
          setStatus("スマホで本人確認してください");
        timer = setTimeout(
          () => void poll(),
          result.status === "scanned" ? 500 : 1000,
        );
      } catch (e) {
        if (!stopped && mounted.current) {
          setQR(null);
          setStatus("");
          setError(
            e instanceof Error ? e.message : "本人確認を確認できませんでした",
          );
        }
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [qr, call, done]);
  useEffect(() => {
    if (!qr) return;
    const tick = () =>
      setRemaining(
        Math.max(0, Math.ceil((Date.parse(qr.expiresAt) - Date.now()) / 1000)),
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [qr]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== popup.current ||
        event.data?.type !== "kagimo:login" ||
        !popupState.current ||
        event.data.state !== popupState.current
      )
        return;
      popupState.current = "";
      popup.current = null;
      setBusy(false);
      if (event.data.ok) void done();
      else {
        setStatus("");
        setError(
          "本人確認を完了できませんでした。PCの認証をやり直してください。",
        );
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [done]);
  async function pc() {
    if (busy) return;
    const child = window.open(
      "about:blank",
      `kagimo-${Date.now()}`,
      "popup,width=500,height=740",
    );
    if (!child) {
      setError(
        "認証ウィンドウを開けませんでした。ポップアップを許可するか、スマホのQRで認証してください。",
      );
      return;
    }
    generation.current++;
    setQR(null);
    setError("");
    setBusy(true);
    setStatus("小さな認証ウィンドウでパスキーを使ってください");
    popup.current = child;
    complete.current = false;
    try {
      const result = await call({ action: "popup" });
      if (!mounted.current) {
        child.close();
        return;
      }
      popupState.current = result.state;
      child.location.replace(result.url);
      const started = Date.now();
      const timer = setInterval(() => {
        if (popup.current !== child || !mounted.current) {
          clearInterval(timer);
          return;
        }
        if (child.closed || Date.now() - started > 180000) {
          clearInterval(timer);
          child.close();
          popup.current = null;
          popupState.current = "";
          setBusy(false);
          setStatus("");
          setError(
            "認証が完了する前にウィンドウを閉じたか、有効期限が切れました。もう一度お試しください。",
          );
        }
      }, 500);
    } catch (e) {
      child.close();
      popup.current = null;
      setBusy(false);
      setStatus("");
      setError(
        e instanceof Error ? e.message : "認証ウィンドウを開けませんでした",
      );
    }
  }
  return (
    <div className="native-login-tabs">
      <div className="signin-tab-list" role="tablist" aria-label="ログイン方法">
        {(["email", "qr"] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            id={`${tabId}-${item}`}
            aria-selected={tab === item}
            aria-controls={`${tabId}-panel-${item}`}
            tabIndex={tab === item ? 0 : -1}
            onClick={() => setTab(item)}
            onKeyDown={(event) => {
              if (
                ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              ) {
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? "email"
                    : event.key === "End"
                      ? "qr"
                      : tab === "qr"
                        ? "email"
                        : "qr";
                setTab(next);
                document.getElementById(`${tabId}-${next}`)?.focus();
              }
            }}
          >
            {item === "email" ? "メールアドレス" : "QRコード"}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${tabId}-panel-email`}
        aria-labelledby={`${tabId}-email`}
        hidden={tab !== "email"}
        className="signin-tab-panel signin-email-panel"
      >
        <h2>ログイン</h2>
        <p className="signin-panel-description">
          登録したメールアドレスでログイン
        </p>
        <fieldset disabled className="signin-email-fields">
          <label htmlFor={`${tabId}-email-input`}>メールアドレス</label>
          <input
            id={`${tabId}-email-input`}
            type="email"
            autoComplete="username"
            placeholder="you@example.co.jp"
          />
          <label htmlFor={`${tabId}-password`}>パスワード</label>
          <input
            id={`${tabId}-password`}
            type="password"
            autoComplete="current-password"
          />
          <button type="button" className={buttonClass}>
            ログイン
          </button>
        </fieldset>
        <p className="signin-email-unavailable" role="note">
          メールログインは準備中です。QRコードまたはPCのパスキーをご利用ください。
        </p>
        <button
          className="signin-passkey-link"
          type="button"
          disabled={busy || preview}
          onClick={() => void pc()}
        >
          <KeyRound size={16} />
          このPCのパスキーで認証
        </button>
      </div>
      <div
        role="tabpanel"
        id={`${tabId}-panel-qr`}
        aria-labelledby={`${tabId}-qr`}
        hidden={tab !== "qr"}
        className="signin-tab-panel signin-qr-panel"
      >
        <div className="signin-qr-frame">
          {qr ? (
            <img
              src={qr.qr}
              alt="スマホで本人確認するログイン用QRコード"
              width={208}
              height={208}
            />
          ) : (
            <div
              className="signin-qr-preview"
              aria-label={preview ? "QRコードのデモ表示" : "QRコードを準備中"}
            >
              <QrCode size={176} strokeWidth={1} />
            </div>
          )}
        </div>
        <h2>スマホでログイン</h2>
        <p className="signin-panel-description">
          QRコードを読み取って本人確認
          <br />
          完了すると、このPCでupmo.が開きます
        </p>
        {qr && (
          <div className="signin-confirmation">
            PCの確認番号{" "}
            <strong aria-label={`確認番号 ${qr.number}`}>{qr.number}</strong>
            <small>残り{remaining}秒</small>
          </div>
        )}
        <button
          type="button"
          className={buttonClass}
          onClick={() => void startQR()}
          disabled={busy || preview}
        >
          {busy
            ? "QRコードを準備中…"
            : qr
              ? "QRコードを表示し直す"
              : "QRコードを表示"}
        </button>
        {preview && (
          <small className="signin-preview-note">
            デモ表示・認証には利用できません
          </small>
        )}
        <p role="status" className="signin-native-status">
          {status}
        </p>
        <button
          type="button"
          className="signin-passkey-link"
          disabled={busy || preview}
          onClick={() => void pc()}
        >
          <KeyRound size={16} />
          このPCのパスキーで認証
        </button>
      </div>
      {error ? (
        <p role="alert" className="signin-error">
          {error}
        </p>
      ) : null}
      <small className="signin-auth-note">本人確認は kagimo. で行います</small>
    </div>
  );
}
