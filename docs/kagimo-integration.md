> 2026-12-11更新：本番URLはユーザー指定の `https://www.upmotool.me/` に確定。kagimo.の専用callbackは `https://www.upmotool.me/api/auth/callback`。本番クライアント登録・配備・有効化はまだ行っていません。以下の「公開URL未確定」は当時の履歴です。

# kagimo.連携の現在地（2026-12-10）

upmo専用のprovider実装・登録スクリプト・QR/パスキー経路をkagimoローカルソースへ追加済み。本番の公開URLは後で決めるとのユーザー指示により、本番登録/配備/有効化は保留しています。検証結果・既知の既存試験失敗・次の手順は [integrations/kagimo/README.md](../integrations/kagimo/README.md) を参照。upmo専用Free構成と既存ツールの設定は維持しています。

以下は今回の実装前の調査記録です。

# kagimo.接続調査（2026-12-10）

ユーザー指定：kagimo.は既存環境へ接続し、他ツールに影響を出さない。Supabase/GCPはupmo専用新規環境。

## 読取調査の結果

既存ワークスペース `/Users/mogcia-client/Documents/ChatGPT/kagimo` は読み取りだけ行いました。UI/CSS等に他の作業の未コミット変更があるため、この作業から変更・コミット・デプロイしません。

- `src/lib/oidc.ts` のOIDC `clients` はSignalに加え、現在はoptionalMilqaClientによるmilqa専用分岐もあります。upmoの登録はまだありません。
- `src/lib/oidc-handler.ts` の interaction finish もサービス別の利用可否と承認フローを確認する必要があります。
- 汎用QR APIにはproduct別の契約判定がありますが、redeemの戻り先はkagimoセッション/アカウント画面です。upmo専用の安全なサーバー間交換APIと断定して流用できません。
- Signalと同じclient_idやcallbackをupmoに流用するとaudienceや戻り先が混ざるため行いません。Signal管理用署名鍵もupmoへコピーしません。

## 分離した追加連携の方針

1. upmo側に独立したOIDCクライアント、厳密なcallback、PKCE/state/nonce検証とローカルセッションを作る。issuer+subをupmo利用者へ明示的に紐付ける。メール一致だけで既存IDを自動結合しない。
2. kagimo所有側でupmo専用登録とproduct別のアクセス判定を追加する必要がある。共通のSignal判定を単純置換しない。機能フラグ未設定時は既存挙動と同一になる差分を、隔離した作業コピーで作成しレビューする。
3. Signalの既存ログイン、QR承認、更新トークン、停止、顧客/社員の権限を回帰検証する。upmo用登録だけ有効にして、他のclient metadata・署名鍵・Cookie鍵・既存セッションを変更しない。
4. upmo側はupmo用audienceのみ受理し、招待済みの会社・利用者だけ許可。kagimo側での全社管理者権限をupmoの社長権限として自動的に信用しない。
5. 接続が完了するまではupmoは認証未接続を表示し、QRの偽装や認証を飛ばした本番セッション発行はしない。

これは調査と実装方針であり、連携完了・実機QR認証済みという報告ではありません。既存kagimo環境への書込は未実施です。

## 決定済みの分離方針

2026-12-10、ユーザーが新規Supabase組織「upmo」の作成方針を承認。費用は先に確認し、既存kagimoと他ツールに影響を出さない。既存「signal」組織への追加案は採用しない。

新規組織をFree（月額$0）で作成し、ダッシュボードでFree Plan、Spend cap enabled、請求履歴なしを確認。組織IDは `lpraybntsuumeysiuntm`、URLは https://supabase.com/dashboard/org/lpraybntsuumeysiuntm 。プロジェクト作成・有料化・支払手段設定は未実施。新組織のPro最小構成は公式料金表で月額$25から（超過・税等別）。先の$10は既存組織の追加プロジェクト見積りであり、新規組織全体の料金ではない。

現在のSupabaseコネクターで新組織の get_organization/get_cost を呼ぶと permission denied。既存組織の権限を広げる回避は行っていない。接続する際はupmo組織に限定した認可を行う。ブラウザでの組織作成とプラン確認は成功している。

2026-12-10追記：ユーザーは無料プランのまま進めると明示。有料アップグレードは行わない。新組織のアクセス認可を案内し、接続後にupmo組織の範囲だけを検証する。既存Primary接続の削除・既存signal組織のOAuth許可取消は行わない。

upmo側のOIDC/PKCE受け口と独立セッションを実装済み。kagimo側の追加登録・QR/product分岐・実接続は未実施。準備モジュールと契約はintegrations/kagimo/を参照。
