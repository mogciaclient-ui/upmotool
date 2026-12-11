> 2026-12-11更新：本番URLはユーザー指定の `https://www.upmotool.me/` に確定。kagimo.の専用callbackは `https://www.upmotool.me/api/auth/callback`。本番クライアント登録・配備・有効化はまだ行っていません。以下の「公開URL未確定」は当時の履歴です。

# kagimo. upmo専用ログイン連携

2026-12-10更新：upmo専用のOIDC・QR/パスキー連携を実装し、kagimoローカルソースへ反映済みです。本番公開URLは後で決めるとのユーザー指示により、本番クライアント登録・DB変更・配備・有効化はまだ行っていません。upmo側の `UPMO_KAGIMO_ENABLED=0` と、kagimo側のupmo無効状態を維持しています。

`kagimo-upmo.patch` はコミット3e62358を元にした15ファイルの追加差分。`provider-manifest.json` に適用前後のSHA-256を保存し、ローカル反映後の全ファイル一致を確認済み。秘密値・環境ファイル・依存関係の変更は含みません。`client.ts` は以前の契約説明用サンプルで、実際のprovider実装はkagimoの `src/lib/upmo-identity.ts` です。

## 実装

- 固定client_id `upmo`、完全一致callback、authorization_code + PKCEのみ。refresh tokenなし、最大10分。
- upmo専用の所属/役割/契約を確認。Signalやmilqaの資格・全社管理者権限から自動的に利用を許可しません。
- DB上のOIDC interactionからQRのproduct/callbackを確定。スマホ側の番号照合・WebAuthn本人確認・元PCのredeem・interaction finishを専用proofへ結び付けます。
- UserInfoでも鍵/セッション/利用者/会社/契約/所属の停止を確認。他プロダクトの役割・会社・platform_roleは返しません。
- upmoのAPIはissuer+sub+確認済みemailと招待済みupmo利用者の明示的対応を使います。メール一致だけで会社や社長権限を自動作成しません。
- 専用3テーブルとRLS/FORCE RLSを用意。登録スクリプトはdry-runが既定で、適用は管理者接続での `--apply` が必要。既存登録が違う場合は上書きせず停止します。

## 使用済みQRの報告表示修正（2026-12-10追記）

ユーザー依頼で、ログインQRの報告に会社IDが欠けていた問題を修正し、kagimoローカルソースへ反映済み。管理画面の会社別閲覧条件は維持しています。

- DB内の使用済みlogin requestのproduct/userから、有効な会社・所属・該当productの役割を確認し、会社が一意の場合だけ会社IDを記録。別productの所属は判定に混ぜず、複数社で曖昧なら個人履歴のまま残します。ブラウザー指定の会社IDは使いません。
- 招待QRの報告・通知・既存認証フラグ・鍵・公開URL・本番DBは変更していません。既存の履歴データの書換えも行っていません。
- 単体45成功/1未実施。影響する画面試験5成功：使用済みQR報告表示を含む登録→QR承認→PC引換→管理画面→OIDC/更新トークン、および他社履歴/鍵の分離。
- `qr-reuse-report.patch` は先のupmo追加後のソースへ適用する3ファイル差分です。`qr-reuse-report-manifest.json` に反映後SHA-256を記録。先のprovider-manifestのrouteハッシュはこの追加修正前の記録です。

以下の検証結果は修正前の履歴です。

## 検証結果

隔離コピー（本番のDB・鍵なし）で検証しました。

- 単体：43成功/1未実施、その後追加したprivate schemaのRLS/grant試験1件も成功。
- upmo専用ブラウザー：2成功。実際に表示したQRをデコードし、別ブラウザーで番号照合と仮想パスキーのUV確認、元PCでの引換、callback、token/UserInfoまで通過。直接パスキーログインも通過。実スマホの生体認証は未実施。
- 既存kagimo画面：48成功/2未実施/1失敗。失敗はflows.spec.ts:63の「使用済みQRの報告」管理画面表示で、変更前コミット3e62358の隔離コピーでも同一箇所で再現。今回の差分では変更していません。
- 型チェック・本番ビルド成功。公開URL未確定のため実本番ログイン/実upmo DBへの認証後保存は未実施。

## 公開URLが決まったら

kagimoの `integrations/upmo/README.md` に詳細手順を保存済みです。確定HTTPS originの `/api/auth/callback` を登録し、対象会社/本人のupmo利用資格とupmo DBのID対応を確認後、kagimo・upmoを配備して両側の専用フラグを有効にします。LPのupmotool.comを仮登録していません。

無料プラン・課金設定・既存Signal/milqaの鍵/クライアント/セッションは変更していません。新規有料リソース、メール送信、契約の自動作成も行っていません。
