# upmo.

Next.js / TypeScriptの企業向けナレッジツール。SupabaseとはHTTPSのAPI（RPC）で接続します。DBパスワード・PostgreSQLドライバー・DB用CA証明書は不要です。

## 現在の状態

- 専用Supabase組織upmo（lpraybntsuumeysiuntm）、東京プロジェクトupmo（gbbybciyupgadxfndwyy）。Freeプランを確認済み。有料プラン・アドオンは変更していません。
- public13テーブルのRLS、非公開Storage、ページ保存/版履歴/本文分割/監査トリガーを構築済み。
- ユーザーの具体的承認後、database/rest-api.sqlをupmoだけへ適用。実HTTPSの接続確認・署名改ざん拒否・成功済みリクエスト再送拒否・匿名のテーブル閲覧拒否・無効セッション拒否がPASS。
- **kagimo.を使った実ログインは未接続**です。upmo専用クライアントとQR/product連携、実利用者の本人ID対応表が必要です。既存kagimo・他ツールのコード・DB・鍵・設定・デプロイは変更していません。

## 起動と接続確認

```sh
npm ci
npm run check:connection
npm run verify:api
npm run dev -- --hostname 127.0.0.1 --port 3210
```

http://127.0.0.1:3210 を開きます。現在の.env.localにはupmo APIのURL・公開用キーとサーバー秘密鍵を設定済み。旧DBパスワードURLは削除しました。秘密はチャットへ貼らず、.env.localをコミットしないでください。

`UPMO_MODE=live` はAPI接続画面、`demo` はブラウザ内デモ。旧 `npm run setup:db` はパスワード入力を行わず、API方式へ変更済みと案内します。

## APIと権限

ブラウザ → upmoサーバー → Supabase HTTPS RPC → DB内のRLS・トランザクション、という経路です。公開用キーだけでは資料へアクセスできません。upmoサーバーが、操作名・JSON本文・時刻・一意IDすべてをHMACで署名します。署名鍵は既存セッション鍵から用途別に導出し、DBの非公開領域で照合します。

RPCの実行ロールupmo_apiはログイン不能・非スーパーユーザー・RLS回避不可で、テーブル所有者でもありません。利用者は不透明セッションから確定し、API入力の会社ID/実行者IDを信用しません。kagimoの本人状態とDBの最新権限を各操作で確認します。

ページ保存・版履歴・本文チャンク・監査は一つのRPCトランザクションで更新。失敗すると全て取り消します。参照元が閲覧不可/旧版化した回答履歴も除外します。

実装済み：フォルダ作成、ページ作成/編集/復元、版履歴、資料本文の引用検索、質問履歴、アクセスログ、社長による役割変更。

未実装/未接続：LLM生成、ファイル実体アップロード/Office/PDF/OCR取込、招待メール、GCPバックアップ/診断、リッチテキスト/画像編集。検索は本文の抽出・引用です。

## 検証

```sh
npm run typecheck
npm test
npm run build
```

ローカルPostgreSQLで会社/フォルダ間分離、監査と版の原子性、競合、自己昇格拒否、署名/再送/セッション停止を確認します。ブラウザはデモ6・接続画面/API保護3シナリオ。接続画面の保存試験はAPIモックを使用します。これらと実HTTPS APIの保護テストは、実kagimoログイン→画面保存の受入とは区別します。

## 環境と履歴

- 変更はupmoワークスペースと専用Supabaseだけ。GCP upmo-systemは課金未接続で、今回操作していません。
- Supabaseツールはupmo接続IDを明示して利用。既存接続の解除・他組織の権限変更はしていません。
- 初期schema.sql/api.sqlはSQLエディタで適用済み。rest-api.sqlは正式なマイグレーションとして適用済み。初期DDLを重複実行せず、CLI導入時は既存スキーマをベースライン化してください。
- 公開RPCのSECURITY DEFINER実行権限は、署名付きAPI入口のため意図したものです。静的Advisorの警告と対策はdocs/api-connection.mdへ記録しています。

詳細：docs/api-connection.md / docs/database-deployment.md / integrations/kagimo/README.md。
