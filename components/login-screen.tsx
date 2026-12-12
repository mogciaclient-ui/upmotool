"use client";
import { NativeKagimoLogin } from "./native-kagimo-login";

function Robot({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 80 80"
      fill="none"
      aria-hidden="true"
    >
      <path d="M40 12v12" stroke="currentColor" strokeWidth="4" />
      <rect
        x="15"
        y="25"
        width="50"
        height="36"
        rx="12"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path d="M29 41h4v4h-4zM47 41h4v4h-4z" fill="currentColor" />
    </svg>
  );
}
export function LoginScreen({
  error,
  onLogin,
  onAuthenticated,
  preview = false,
}: {
  busy: boolean;
  error: string;
  onLogin: () => void;
  onAuthenticated?: () => Promise<void>;
  preview?: boolean;
}) {
  return (
    <main className="signin-page signin-tabs-page">
      <section className="signin-hero" aria-label="upmoについて">
        <a className="signin-brand" href="/" aria-label="upmo ホーム">
          <Robot />
          <span>
            upmo<span className="signin-brand-dot">.</span>
          </span>
        </a>
        <div className="signin-hero-content">
          <div className="signin-robot-art" aria-hidden="true">
            <div className="signin-robot-disc">
              <Robot />
            </div>
            <span className="robot-spark robot-spark-one">✦</span>
            <span className="robot-spark robot-spark-two">✦</span>
            <span className="robot-spark robot-spark-three">✦</span>
          </div>
          <h1>
            社内の情報を、
            <br />
            AIで一元化<span>。</span>
          </h1>
        </div>
        <small className="signin-copyright">© MOGCIA Inc.</small>
      </section>
      <section className="signin-panel" aria-label="ログイン方法">
        <div className="signin-card">
          <NativeKagimoLogin
            endpoint="/api/auth/native"
            onSuccess={onAuthenticated}
            buttonClass="signin-submit"
            preview={preview}
          />
          {error && (
            <p className="signin-error" role="alert">
              {error}
            </p>
          )}
          {preview && (
            <button className="signin-demo-return" onClick={onLogin}>
              デモ画面に戻る →
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
