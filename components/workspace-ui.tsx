import { Cloud, Folder, History, Lock, Shield, Sparkles } from "lucide-react";

export function Brand() {
  return (
    <div className="logo workspace-brand" aria-label="upmo">
      <svg viewBox="0 0 50 60" fill="none" aria-hidden="true">
        <path
          d="m16 16-4-10M34 16l4-10"
          stroke="currentColor"
          strokeWidth="3"
        />
        <circle cx="12" cy="5" r="3.5" fill="currentColor" />
        <circle cx="38" cy="5" r="3.5" fill="currentColor" />
        <rect x="2" y="16" width="46" height="31" rx="9" fill="currentColor" />
        <rect x="10" y="24" width="30" height="15" rx="3" fill="white" />
        <circle cx="19" cy="31" r="2.5" fill="#004aad" />
        <circle cx="32" cy="31" r="2.5" fill="#004aad" />
        <path
          d="M18 49h14M22 55h6"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      <span>upmo</span>
    </div>
  );
}

export function RoleOverview() {
  return (
    <div className="role-grid">
      {["社長（管理者）", "社員"].map((role, index) => (
        <section className="card role-card" key={role}>
          <div className="role-heading">
            <span className={"avatar " + (index ? "role-member" : "")}>社</span>
            <div>
              <h3>{role}</h3>
              <p>
                {index
                  ? "自分の個人フォルダと共有フォルダを使えます"
                  : "すべてのフォルダと管理機能を使えます"}
              </p>
            </div>
          </div>
          {[
            "自分の個人フォルダ",
            "他の社員の個人フォルダ",
            "共有フォルダ・社長フォルダ",
            "バックアップ・脆弱性診断・ログ",
            "メンバーと権限の管理",
          ].map((text, i) => {
            const allowed = !index || i === 0 || i === 2;
            return (
              <p key={text} className={allowed ? "" : "muted"}>
                <span>{allowed ? "○" : "—"}</span>
                {index && i === 2 ? "共有フォルダ" : text}
              </p>
            );
          })}
        </section>
      ))}
    </div>
  );
}

export function ServiceOverview({ kind }: { kind: "backup" | "scan" }) {
  if (kind === "backup")
    return (
      <>
        <div className="stats">
          {[
            ["最終バックアップ", "未接続", "まだ実行されていません"],
            ["次回バックアップ", "未設定", "接続後に設定できます"],
            ["保存期間", "未設定", "保存先の設定が必要です"],
            ["バックアップ容量", "—", "まだ記録はありません"],
          ].map(([label, value, note], i) => (
            <div className={i ? "card" : "blue-card"} key={label}>
              <small>{label}</small>
              <h2>{value}</h2>
              <p>{note}</p>
            </div>
          ))}
        </div>
        <div className="columns management-layout">
          <section className="card table-card">
            <div className="card-top">
              <h3>バックアップ履歴</h3>
              <span className="pill">未接続</span>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {["日時", "対象", "種類", "サイズ", "結果", "復元"].map(
                      (t) => (
                        <th key={t}>{t}</th>
                      ),
                    )}
                  </tr>
                </thead>
              </table>
            </div>
            <div className="empty">
              <Cloud size={42} />
              <h3>まだバックアップはありません</h3>
              <p>接続後、実行したバックアップの記録が表示されます。</p>
            </div>
          </section>
          <aside className="right-column">
            <section className="card">
              <h3>自動バックアップの設定</h3>
              {["ファイル・フォルダ", "アクセスログ・診断ログ"].map((t) => (
                <div className="setting" key={t}>
                  <Folder size={23} />
                  <div>
                    <b>{t}</b>
                    <small>スケジュール未設定</small>
                  </div>
                  <span className="pill">未接続</span>
                </div>
              ))}
            </section>
            <div className="notice">
              <Cloud size={34} />
              <p>
                バックアップの保存先と復元処理を接続すると、過去の状態に戻せるようになります。
              </p>
            </div>
          </aside>
        </div>
      </>
    );
  return (
    <>
      <section className="card scan-summary">
        <div className="scan-title">
          <Shield size={58} />
          <div>
            <small>定期セキュリティチェック</small>
            <h2>診断サービスは未接続です</h2>
            <p>診断結果はまだ記録されていません。</p>
          </div>
        </div>
        <div className="weeks">
          {Array.from({ length: 13 }, (_, i) => (
            <div key={i}>
              <span />
              <small>{i + 1}週</small>
            </div>
          ))}
        </div>
        <small className="muted">
          診断を実施すると、週ごとの結果が表示されます。
        </small>
      </section>
      <div className="columns management-layout">
        <section className="card table-card">
          <div className="card-top">
            <h3>診断履歴（3ヶ月）</h3>
            <span className="pill">未接続</span>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {["いつ", "何時", "どこを", "結果", "詳細"].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
            </table>
          </div>
          <div className="empty">
            <History size={36} />
            <h3>診断履歴はありません</h3>
            <p>実施した診断だけがここに記録されます。</p>
          </div>
        </section>
        <aside className="right-column">
          <section className="card">
            <h3>診断の対象</h3>
            {["ログイン画面", "API", "ファイル保存領域", "管理画面"].map(
              (t) => (
                <div className="setting" key={t}>
                  <span className="status-dot gray" />
                  <b>{t}</b>
                  <small>未診断</small>
                </div>
              ),
            )}
          </section>
          <div className="notice">
            <Shield size={28} />
            <p>サービスの接続前は、診断済み・問題なしの表示を行いません。</p>
          </div>
        </aside>
      </div>
    </>
  );
}

export function AuditGuide() {
  return (
    <aside className="right-column">
      <section className="card">
        <h3>
          <Sparkles size={18} color="#ffca45" />
          ログの見かた
        </h3>
        <div className="audit-tip">
          <b>誰が・いつ・何をしたか</b>
          <p>操作を行ったメンバーと日時、対象を確認できます。</p>
        </div>
        <div className="audit-tip">
          <b>権限の変更も記録</b>
          <p>メンバーの役割変更や資料の更新を履歴で確認できます。</p>
        </div>
      </section>
      <div className="notice">
        <Lock size={25} />
        <p>アクセスログは管理者だけが閲覧できます。</p>
      </div>
    </aside>
  );
}

export function SearchPageTitle({ count }: { count: number }) {
  return (
    <div className="search-page-title">
      <div>
        <div className="search-kicker">KNOWLEDGE · ASK YOUR COMPANY</div>
        <div className="search-title-line">
          <h1 aria-label="ナレッジ検索">
            Search<span>.</span>
          </h1>
          <p>社内の資料に、なんでも聞く</p>
        </div>
      </div>
      <div className="search-document-count">
        検索対象 <strong>{count}</strong> 件の資料
      </div>
    </div>
  );
}
export function SearchNavLabel({ id, label }: { id: string; label: string }) {
  const english: Record<string, string> = {
    search: "Search",
    upload: "Upload",
    pages: "Pages",
    files: "Folders",
    logs: "Logs",
    members: "管理",
    backup: "Backup",
    scan: "Security",
  };
  return (
    <span className="search-nav-label">
      <strong>
        {english[id] ?? label}
        <i>.</i>
      </strong>
      <small>{label}</small>
    </span>
  );
}
