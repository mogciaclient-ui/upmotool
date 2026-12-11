"use client";
import { ArrowUpRight, KeyRound, LoaderCircle, QrCode } from "lucide-react";

function KnowledgeArt() {
  return (
    <svg
      className="signin-illustration"
      viewBox="0 0 340 260"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M25 109a23 23 0 0 1 23-23h60l19 21h119a23 23 0 0 1 23 23v97a23 23 0 0 1-23 23H48a23 23 0 0 1-23-23Z"
        fill="white"
        fillOpacity=".14"
      />
      <path
        d="M25 128a21 21 0 0 1 21-21h202a21 21 0 0 1 21 21v8H25Z"
        fill="white"
        fillOpacity=".18"
      />
      <g transform="rotate(-7 133 122)">
        <rect x="75" y="35" width="126" height="155" rx="13" fill="white" />
        <path
          d="M99 73h73M99 97h59M99 121h73M99 145h45"
          stroke="#91B5EA"
          strokeWidth="8"
          strokeLinecap="round"
        />
      </g>
      <circle
        cx="249"
        cy="153"
        r="43"
        fill="#004AAD"
        stroke="white"
        strokeWidth="13"
      />
      <circle cx="249" cy="153" r="27" fill="white" />
      <path d="m277 185 24 25" stroke="#004AAD" strokeWidth="18" />
      <path d="m276 184 24 25" stroke="white" strokeWidth="11" />
      <path d="m317 47 6 16 16 6-16 6-6 16-6-16-16-6 16-6Z" fill="#FFCA45" />
      <path d="m20 31 5 14 14 5-14 5-5 14-5-14-14-5 14-5Z" fill="#91B5EA" />
      <circle cx="13" cy="62" r="7" fill="#FFCA45" />
    </svg>
  );
}

export function LoginScreen({
  busy,
  error,
  onLogin,
}: {
  busy: boolean;
  error: string;
  onLogin: () => void;
}) {
  return (
    <main className="signin-page">
      <section className="signin-hero" aria-label="upmoについて">
        <a className="signin-brand" href="/" aria-label="upmo ホーム">
          <svg viewBox="0 0 50 60" fill="none" aria-hidden="true">
            <path
              d="m16 16-4-10M34 16l4-10"
              stroke="currentColor"
              strokeWidth="3"
            />
            <circle cx="12" cy="5" r="3.5" fill="currentColor" />
            <circle cx="38" cy="5" r="3.5" fill="currentColor" />
            <rect
              x="2"
              y="16"
              width="46"
              height="31"
              rx="9"
              fill="currentColor"
            />
            <rect x="10" y="24" width="30" height="15" rx="3" fill="#004AAD" />
            <circle cx="19" cy="31" r="2.5" fill="white" />
            <circle cx="32" cy="31" r="2.5" fill="white" />
            <path
              d="M18 49h14M22 55h6"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
          <span>upmo</span>
        </a>
        <span className="signin-spark signin-spark-one" aria-hidden="true" />
        <span className="signin-spark signin-spark-two" aria-hidden="true" />
        <div className="signin-hero-content">
          <KnowledgeArt />
          <h1>
            社内の情報を、
            <br />
            AIで一元化。
          </h1>
          <p>
            PDFやマニュアルなど社内の資料をAIが理解し、
            <br className="signin-desktop-break" />
            チャットで必要な答えをすぐ引き出せます。
          </p>
        </div>
        <ul className="signin-benefits" aria-label="upmoの特徴">
          <li>社内資料を一元管理</li>
          <li>権限に応じて共有</li>
          <li>参照元がわかる回答</li>
        </ul>
      </section>
      <section className="signin-panel" aria-labelledby="signin-title">
        <div className="signin-card">
          <div className="signin-heading">
            <h2 id="signin-title">ログイン</h2>
            <p>kagimo. で本人確認してログインしてください</p>
          </div>
          <div className="signin-action-area">
            <span className="signin-action-spark" aria-hidden="true" />
            <div className="signin-qr-symbol" aria-hidden="true">
              <QrCode size={66} strokeWidth={1.6} />
              <span>
                <KeyRound size={18} />
              </span>
            </div>
            <p className="signin-action-caption">
              スマホのパスキーで、安全に。
            </p>
            <button className="signin-submit" disabled={busy} onClick={onLogin}>
              {busy ? (
                <>
                  <LoaderCircle size={18} className="signin-spinner" />
                  認証画面を開いています
                </>
              ) : (
                <>
                  kagimo.でログイン
                  <ArrowUpRight size={19} />
                </>
              )}
            </button>
            <p className="signin-action-note">kagimo. の認証画面に移動します</p>
          </div>
          {error && (
            <p className="signin-error" role="alert">
              {error}
            </p>
          )}
          <ol className="signin-steps">
            <li>
              <span>1</span>
              <div>
                <strong>kagimo. の認証画面を開く</strong>
                <p>上の「kagimo.でログイン」を選びます</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>QRコード、またはパスキーで本人確認</strong>
                <p>画面の案内に沿って認証してください</p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>承認すると、upmo にログイン</strong>
                <p>本人確認が完了すると、この画面に戻ります</p>
              </div>
            </li>
          </ol>
          <p className="signin-invitation">
            kagimo. ID をお持ちでない方は、
            <br />
            社内の管理者に招待を依頼してください。
          </p>
          <footer>
            <KeyRound size={19} />
            <span>
              Secured by <b>kagimo.</b>
            </span>
          </footer>
        </div>
      </section>
    </main>
  );
}
