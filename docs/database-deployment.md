# upmo DB構築記録（2026-12-10 JST）

## 対象と費用

- Supabase組織：upmo / `lpraybntsuumeysiuntm`
- プロジェクト：upmo / `gbbybciyupgadxfndwyy`
- API URL：https://gbbybciyupgadxfndwyy.supabase.co
- リージョン：東京 / ap-northeast-1
- Free Plan / Nano。ダッシュボードでFree PlanとSpend cap enabledを構築後にも確認。有料化・追加課金設定・支払手段の変更はしていない。
- 既存signal組織とkagimo・他ツールのDB、接続設定、権限、鍵、コード、デプロイには変更を加えていない。

## 実行経路

追加されたupmo接続はプラグイン管理で見えるが、このチャットのSupabaseツールはPrimary接続を参照しており、upmoのget_projectはpermission deniedだった。既存接続の解除・権限拡張で回避せず、ログイン済みのupmoダッシュボードのSQLエディタで実行した。

適用前にpublicテーブル0、Storageバケット0、vector未導入を確認。`database/schema.sql`（コメントを除く同一DDL）→ `database/hardening.sql` の順にトランザクションで実行し、いずれもSuccessを確認した。スキーマは再実行用の冪等スクリプトではないため、同じDBへそのまま再適用しない。

SQLエディタ適用のため、Supabase CLIのマイグレーション履歴登録は未実施。今後CLIを接続する際は既存13テーブルを検出してベースラインを取得し、初期DDLを重複実行しないこと。

## 構築内容

companies / users / folders / files / file_chunks / questions / access_logs / backups / scans / settings / file_versions / pages / page_versions の13テーブル。全テーブルRLS有効、会社境界を複合外部キーでも保護。

招待が有効化された本人は自分の個人フォルダと共有フォルダを閲覧、社長は同じ会社の全フォルダを閲覧。バックアップ・診断・設定・アクセスログは社長のみ。質問履歴は本人のみ。検索はRLSを通るSECURITY INVOKER関数で最新版のみを対象にする。

pgvectorはextensionsスキーマ。knowledgeバケットは非公開、25MiB上限、ファイル形式制限、DBのファイル/版と整合するパスだけをRLSで閲覧可能。アクセスログのUPDATE/DELETEは禁止。

初期構築時は書き込みを閉じていたが、後続の明示承認を受けてapi.sqlを適用済み。ページ・フォルダ・質問の書き込みだけをRLSと監査トリガー付きで許可する。anonのアクセスは引き続き拒否。API/UIのコードは実装済みで、実秘密とkagimo専用登録の設定は未完了。詳細はapi-connection.mdを参照。

## 構造の実DB確認結果

```json
{"table_count":13,"rls_count":13,"policies":13,"anon_table_grants":0,"authenticated_write_grants":0,"vector_schema":"extensions","bucket_private":true,"storage_rls":true,"audit_trigger":1,"application_rows":0}
```

## 実DBのRLS・vectorテスト

同一トランザクション内で2社・4利用者・5種類のフォルダとファイル・新旧チャンク・Storageメタデータを作り、authenticated/anonへSET LOCAL ROLEして検証。外部APIやLLMは呼んでいない。最後にROLLBACKしてテストデータが0件であることを確認。ハードニング後にも合格した。

```json
{"status":"PASS","checks":["member_personal_scope","owner_read_scope","cross_company_isolation","latest_vector_search","private_storage_rls","soft_delete_exclusion","self_promotion_denied","anonymous_denied","audit_immutable","cross_company_foreign_keys"],"test_companies_remaining":0,"test_users_remaining":0,"test_storage_remaining":0}
```

Storageの検証は実DBのstorage.objectsポリシー検証であり、ファイル実体のHTTPアップロード/署名ダウンロード試験ではない。kagimo本人認証・Supabase JWT交換も未接続。users/companiesに本番メンバーやサンプル会社を勝手に登録していない。

## Advisor

構築後にupmoのAdvisor Centerを確認。自動RLS設定が作成したpublic.rls_auto_enable()のanon/authenticated実行権限、users/questionsのauth.uid初期化、外部キー索引不足を修正。

修正後のAdvisor表示に残る指摘はUnused Index（情報）だけ。空のDBのため未使用索引を即削除しない。RLS自動有効化用のイベントトリガーは維持し、不要なAPI実行権限だけを取り除いた。

## 残作業

- upmo接続をこのチャットのDBツールに選択し、CLIマイグレーションのベースライン取得と型生成を行う。
- kagimo専用の追加クライアントと本人の明示的紐付け。既存Signal処理を改変せず隔離した変更で回帰確認。
- 監査付き書込RPC/API、セッション、ソフトデリート復元、取込ジョブ、LLMと署名URL、GCPバックアップ/診断実装。
- ログ/版履歴の保持処理。ログ削除禁止トリガーと単純DELETEによる保持ジョブを併用しない。

## 監査APIの追加

後続作業でユーザー承認後にdatabase/api.sqlを適用済み。public13テーブルは維持し、privateに認証用5テーブルを追加。実DBの監査・競合・ロールバック検証とAdvisor確認に合格。詳細は docs/api-connection.md。

## API方式へ変更（最新）

後続の具体的承認を受け、database/rest-api.sqlをupmo専用接続から正式マイグレーション `upmo_password_free_signed_rpc` として適用済み。APIパスワード接続は廃止し、HTTPS RPCの接続・保護検証に成功。public13テーブルと全RLSを維持し、private7テーブル。DBパスワード・DB用CA・pgドライバーは現行コードでは使用しない。詳しくはdocs/api-connection.mdを参照。
