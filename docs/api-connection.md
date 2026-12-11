# Supabase HTTPS APIへの変更（2026-12-10 JST）

## 現在の接続

対象はupmo専用組織 lpraybntsuumeysiuntm、プロジェクト gbbybciyupgadxfndwyy（東京、Free）。HTTPSの `/rest/v1/rpc/upmo_rpc` を使い、DBパスワード接続を廃止しました。既存kagimo/他ツール/GCP/請求設定は変更していません。

UPMO_SUPABASE_URL、UPMO_SUPABASE_PUBLISHABLE_KEY、UPMO_SESSION_KEYを.env.localに設定済み。公開用APIキーはupmo接続から取得。旧UPMO_DATABASE_URLを削除し、pg依存・DB用CA処理も削除しています。

既存セッション鍵からHMAC-SHA256(context=`upmo.supabase.rpc.v1`)で別用途のRPC署名鍵を導出。操作・JSON本文・時刻・nonceに署名し、DBのprivate.rpc_configで検証します。生のセッション鍵はDBへ保存しません。署名鍵とproviderトークンはブラウザへ渡しません。

## 適用した変更

ユーザーが追加ロール・非公開テーブル・匿名呼出し可能な署名検証RPC・同等なフォルダRLS修正を明示承認後、upmo専用接続を指定し `upmo_password_free_signed_rpc` マイグレーションを適用しました。初回の自動承認レビュー拒否は、この具体的な権限変更への承認後に解消しています。

- public13テーブルは維持。privateにrpc_config/rpc_noncesの2テーブルを追加しRLSを有効化。
- upmo_apiはNOLOGIN、NOBYPASSRLS、非スーパーユーザー。authenticated/upmo_runtimeの権限を継承し、アプリデータにRLSを通してアクセス。
- RPCはSECURITY DEFINERですが、テーブル所有者/サービスロールとして実行しません。サーバー署名と60秒以内の時刻、成功済みnonceの重複を検証後、不透明セッションと最新ID対応表から本人を決定します。呼出し元のJWT/会社ID/実行者IDは使いません。
- anonはRPC実行だけを許可し、public/privateテーブルへの権限は0件。署名の検証前にアプリデータやセッションを返しません。
- page.save/restoreは監査・版履歴・チャンクの作り直しを単一トランザクションで確定。監査INSERT失敗は保存全体をロールバック。
- 質問の取得と保存の間に権限/版が変わっても、保存時に参照元IDを再検証します。保存する答えはDBが現在の本文から作るため、クライアントが任意の回答を記録できません。
- folders_readは同じ会社/役割条件を行の列で評価するよう変更。新規行をSTABLE関数で再読取するINSERT RETURNING時の可視性問題を解消し、権限範囲は維持。

## 検証結果

`npm run check:connection` の実HTTPS結果：

```json
{"role":"upmo_api","status":"connected","project":"gbbybciyupgadxfndwyy","rlsTables":13,"transport":"supabase-https-rpc","publicTables":13}
```

`npm run verify:api` は署名付きhealth成功・成功済みリクエスト再送拒否・署名改ざん拒否・匿名テーブル閲覧拒否・無効セッション拒否が全てtrueのPASS。PostgRESTは匿名呼出しの42501を401として返す場合があるため、HTTP401/403とエラーコード・理由を合わせて確認します。テストは利用者や資料を実DBへ新規作成しません。

ローカルPostgreSQLのtests/rest-api.test.mjsは実pgcryptoと実RLSで以下を検証：会社/個人/社長フォルダ分離、署名/期限/再送、保存/版/監査の原子性、更新競合、参照元の再検証、偽回答の無視、自己昇格拒否、役割変更の即時反映、ログアウト/利用停止の拒否、監査失敗時のロールバック。

最終チェック：`npm run typecheck`、`npm run build` 成功。`npm test` はDB/署名/認証12件と画面9件、計21件成功。画面テストは `UPMO_CHROMIUM_PATH` にインストール済みChromiumを指定して実行しました。画面の保存/競合テストはAPI応答モックであり、実kagimoログインを伴う受入テストではありません。

## Advisorの意図した警告

公開RPCの `anon_security_definer_function_executable` が1件出ます。これは署名付きAPI入口として意図した公開関数です。HMACなし/改ざん/期限切れ/再送を拒否し、実行ロールはRLS回避不可、匿名テーブル権限0件を実DBで確認済みです。警告を消すために認証/署名検証を外す変更はしません。

[Supabaseの当該Advisor説明](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)

## 運用

- DBパスワードの入力やリセットは不要です。
- UPMO_SESSION_KEYを変更するとRPC署名鍵と暗号化トークンも変わります。別環境へ配置する際は、その環境専用の署名鍵をprivate.rpc_configへ合わせ、旧セッションを失効させてください。現在はローカル環境用の1鍵構成です。
- RPCキーの読取りはupmo_apiとDB運用者だけに限定します。鍵の設定時に秘密を画面/ログへ出しません。
- nonceの掃除はRPC内で2分を超えたものだけに行います。失敗した操作はDBトランザクション自体が戻るため、nonce消費も取り消されます。成功済み操作の再送は拒否します。
- SQLエディタで適用した初期DDLの履歴は既存の構築記録を参照し、再実行しないでください。

## 未完了の認証連携

kagimo consumer、PKCE/state/nonce/署名検証、upmo独立セッションは実装済み。続く作業でkagimo側にもupmo専用クライアント・QR/product分岐をローカル実装済みです。本番公開URLは2026-12-11に `https://www.upmotool.me/` へ確定しました。本番クライアント登録・配備・実利用者のID紐付けはまだ行っていません。既存Signal/milqaの鍵やクライアントを流用せず、別途回帰確認後に有効化します。UPMO_KAGIMO_ENABLED=0を維持しています。

ファイル取込、LLM生成、招待メール、GCP定期処理も未接続。API接続成功と、実kagimoログインから画面保存までの受入完了を混同しないでください。
