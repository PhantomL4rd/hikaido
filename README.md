# ひかいど / HIKAIDO

FF14プレイヤー向けの無料・ログイン不要の2択理解度チェック。自分の答えを正解にした10問または25問のクイズを作り、URLを友達へ共有します。回答後に一致率・問題別統計・出題者のヒカセン8タイプを表示します。

URL: https://hikaido.pl4rd.com · GitHub: [PhantomL4rd/hikaido](https://github.com/PhantomL4rd/hikaido)（public）

## 技術スタック

Svelte 5 Runes / SvelteKit 3 / TypeScript strict / Cloudflare Workers / D1 / Drizzle ORM / Valibot / Biome / Vitest / Playwright / pnpm / Wrangler。UIライブラリ不使用。配色はCatppuccin Latte/Macchiato。ヘッダー・右側メニューはcolorant-picker・4seasonsに合わせています。ヘッダーはLucide Heartと「ひかいど」を表示します。提供ブランド素材はfaviconとOGPに使用します。

SvelteKit 3の設定は `vite.config.ts`、Bindingsは現行の `cloudflare:workers` から取得します。TypeScript 7 で Svelte ファイルを型検査するため、tsconfig.json で @sveltejs/ts-content-mapper を読み込みます。Biome 2.6の `html.experimentalFullSupportEnabled` と `html.formatter.enabled` を有効化してSvelte全体を扱い、Svelte固有の検証はsvelte-checkでも行います。

## ディレクトリ

```text
src/lib/templates.ts          運営テンプレート（好みの比較・無得点の質問・固定診断4問）
src/lib/domain.ts             診断・下書き・統計・リアクション
src/lib/validation.ts         共通Valibotスキーマ
src/lib/components/          ロゴ差し替え箇所、共有、Turnstile
src/lib/server/               Drizzleスキーマ、業務処理、権限、Outbox
src/routes/                  SSR画面、Form Actions、API Routes
scripts/admin.ts             運営CLI（公開管理者APIなし）
drizzle/                     D1マイグレーション
tests/                       単体・独立D1統合テスト
tests/e2e/                   ブラウザでの主要導線
docs/spec.md                 保存・公開境界と設計判断
```

## ローカルセットアップ

Vite は `cloudflare.config.ts` を通じて `wrangler.jsonc` の D1 設定と公開変数を読み込みます。`pnpm dev` では `.dev.vars` の同名変数を優先します。本番ビルドは `wrangler.jsonc` の値を使います。`pnpm build` は Workers Builds の配信コマンド `npx wrangler deploy` に合わせ、Worker 名、D1、公開変数を照合してから `.svelte-kit/wrangler/` にバンドルとアセットを配置します。ビルド後に `pnpm exec wrangler deploy --dry-run` で Worker と静的ファイルを確認できます。

Node.js 22.12以上（推奨24 LTS）とpnpm 12.16.1が必要です。Workers Buildsでも `package.json` の `packageManager` で同じ版を使用します。Cloudflare認証なしでローカルD1を利用できます。

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

http://127.0.0.1:5173/ を開きます。`.dev.vars` の `LOCAL_TEST_MODE=true` はlocalhost/127.0.0.1のときだけTurnstileを省略します。Slack未設定でも通報・お問い合わせはDBとOutboxに保存されます。`.dev.vars` はGit対象外です。リクエスト本文は64KiBまで。

ローカルデータは `.wrangler/state` に保存されます。クイズ削除と回答者削除は取り消せません。下書き、作ったクイズと削除権限、回答済み記録・結果閲覧権限はブラウザのlocalStorageに保存され、他端末への復旧機能はありません。

## D1とマイグレーション

`wrangler.jsonc` のD1 IDは本番のhikaidoを指します。ローカル開発では同じバインディング名のローカルD1を使用します。

```sh
pnpm exec wrangler whoami
pnpm exec wrangler d1 create hikaido
# 返されたdatabase_idをwrangler.jsoncに設定
pnpm types
pnpm db:migrate:local
# 本番DBへの適用は承認・バックアップ確認後
pnpm db:migrate:remote
```

スキーマを変える際は、先に仕様とテストを更新してから `pnpm db:generate`。生成SQLを確認して適用します。`0001_response_guard.sql` は公開状態をDBでも保証する手書きトリガーです。Drizzle batchはトランザクションとして実行され、25問の保存ではD1の変数上限を超えないよう各INSERTを分けています。外部キーCASCADEで回答明細を削除し、通報履歴は独立したスナップショットとして保持します。

## Secrets / Turnstile

Cloudflare DashboardでTurnstileウィジェットを作成し、本番のホストを `hikaido.pl4rd.com` にします。公開sitekeyを `PUBLIC_TURNSTILE_SITE_KEY` に設定し、`TURNSTILE_HOSTNAME=hikaido.pl4rd.com`、`LOCAL_TEST_MODE=false` を維持します。サーバー側でsuccess・action・hostnameを照合します。トークンは1回ごとに更新します。

```sh
# 本番へのSecret設定も所有者の承認後。値は対話入力し履歴やGitに残さない
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY
pnpm exec wrangler secret put SLACK_WEBHOOK_URL
```

開発で実際のTurnstileを試す場合は別のローカル用ウィジェットを作り `.dev.vars` にsitekey・secret・正しいホストを設定し `LOCAL_TEST_MODE=false` にします。未設定の本番では受付を拒否します。

## Slack Incoming Webhook

SlackアプリのIncoming Webhookを有効にし、通知先チャンネルへ追加して発行されたURLをSecretに保存します。URLをソース、引数、ログへ出さないでください。通報・お問い合わせと通知イベントをD1 batchで保存した後に `waitUntil` で送信します。Slack障害時も受付は成功し、未送信イベントを保持します。

```sh
# Webhookを安全に環境へ読み込んだ運営端末で実行
pnpm admin notifications retry          # ローカル
pnpm admin notifications retry --remote # 本番・承認後
```

再送CLIでは `SLACK_WEBHOOK_URL` を運営端末の環境変数に設定してください。20件ずつ処理し、60秒のリース中は再送しません。失敗後は60秒以上待って再実行します。Webhook未設定ならイベントは保持されます。Slack側受理直後のプロセス停止では重複の可能性があります。レート制限はD1で原子的にカウントし、同一IPからの作成は8回/時、回答は60回/時、通報は5回/時、お問い合わせは3回/時、同一対象への通報は1回/時です。リアクションは300回/分。

## テストと品質確認

```sh
pnpm check                 # 必須svelte-check
pnpm lint
pnpm format
pnpm test                  # Vitest・一時的な独立D1を含む（ローカルポートが必要）
pnpm exec playwright install chromium
pnpm db:migrate:local
pnpm test:e2e:worker       # ビルド済みWorkerで共有画像の生成・削除を検証
pnpm test:e2e              # 一時D1を毎回用意。 .dev.varsは上記ローカルテスト設定
pnpm build
```

PRではGitHub Actionsが固定ロックから依存をインストールし、`pnpm build`を実行します。Cloudflare Workers Buildsは本番ブランチ `main` のデプロイに使います。

単体テストは固定4問の意味に沿った配点・8タイプ到達・追加11問の配点と配分、通常問題を含む診断集計、10/25問、重複防止、差し替え・回答リセット、統計・リアクション境界、入力検証、ハッシュ・Slackエスケープを検証します。D1統合では採点・冪等性・32件カーソル・削除権限・CASCADE・正解秘匿・多数派と正解の分離・削除後統計・通報スナップショット・Outbox失敗と再送を確認します。Playwrightは作成・復元・回答・結果・削除とAPI制御を確認します。本物のSlack・Turnstileの疎通は本番Secret設定後に別途実施してください。

## 運営CLI

既定はローカルD1です。本番操作では末尾に `--remote` を付け、Wranglerが認証した運営者のCloudflare権限を使います。クイズの管理秘密をCLIや一覧へ出力しません。削除・非表示には `yes` の確認が必要です。

```sh
pnpm admin reports list
pnpm admin reports resolve <id>
pnpm admin quiz inspect <id>
pnpm admin quiz hide <id>
pnpm admin quiz delete <id>
pnpm admin response delete <id>
pnpm admin contacts list
pnpm admin contacts inspect <id>
pnpm admin notifications retry
```

リストは最新100件です。非表示のクイズは公開ページ・結果・新規回答からアクセスできません。クイズ全体削除では設問・回答・回答明細も削除されます。通報名の履歴は残ります。お問い合わせの保存目的は返信と対応です。不要となった連絡先・本文は運営がD1で削除してください。

## 本番デプロイ

### Sentry

mogtteと同じSentry組織に、独立した`hikaido`プロジェクトを用意します。ブラウザとWorkersの予期しない例外、APIの通信障害と5xxを収集し、想定内の4xxは通知しません。Tracing・Replay・Logsは無効です。送信前に入力内容・認証情報・パンくず・任意の追加データを除去し、例外メッセージを固定文言へ置換します。例外型とソース位置を中心に調査します。

接続先は組織`pl4rd`のプロジェクト`hikaido`です。`PUBLIC_SENTRY_DSN`は`wrangler.jsonc`の公開varsに設定し、SvelteKitからブラウザへ渡します。空なら送信しません。ローカルの`.dev.vars`では`PUBLIC_SENTRY_DSN=`で上書きし、送信を試すときだけDSNを設定します。ソースマップのアップロードには`.env.local`またはビルド環境へ`SENTRY_AUTH_TOKEN`・`SENTRY_ORG=pl4rd`・`SENTRY_PROJECT=hikaido`を設定します。認証トークンはGitやクライアント、Workersのvarsへ含めません。3項目が揃ったときだけアップロードし、Sentryプラグインがアップロード後のソースマップを削除します。

```sh
SENTRY_ORG=pl4rd SENTRY_PROJECT=hikaido pnpm build
```

本番公開後はブラウザとWorkerの無害なテスト例外を各1件送信し、hikaidoプロジェクトへの到着・TypeScript/Svelteのソース位置・秘密や入力内容が含まれないことを確認します。テスト用の公開エンドポイントは追加しません。通報通知のOutbox滞留は別途確認が必要です。

本番リソース作成とデプロイには事前確認が必要です。GitHubへのpushは利用者から明示的な指示を受けた場合に行います。

承認後、Cloudflare `PhantomL4rd` アカウントを確認し、D1作成・ID差し替え・Secret設定・Turnstile設定・リモートマイグレーションを終えてから実行します。

```sh
pnpm check
pnpm lint
pnpm test
pnpm build
pnpm exec wrangler deploy --dry-run
# 内容と対象アカウントを確認した後
pnpm exec wrangler deploy
```

`hikaido.pl4rd.com` をWorkersのCustom Domainとして配信します。対象ゾーンは `pl4rd.com`、SvelteKitのbase pathは空文字です。旧URL向けの互換ルートは追加しません。Cloudflare Observability（Workers Logs/Traces）は無効です。トークン・ユーザー入力・Webhook URLをアプリのログへ出力しません。

クイズページはnoindex、秘密付き結果とAPIはno-store。OGPは提供ブランド素材をもとに、クイズ名・問題数や結果の得点を反映した1200×630 PNGをWorkersで動的生成します。共通画像は `static/og-default.png` です。Web Share非対応ブラウザではURLコピーを使います。URLを知る全員が遊べる仕様で、完全なネタバレ防止・別端末での重複回答防止は行いません。

## 参照した公式資料

- https://svelte.dev/docs/kit/adapter-cloudflare
- https://svelte.dev/docs/kit/migrating-to-sveltekit-3
- https://biomejs.dev/introduction/language-support/
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

ゲームの公式画像・ロゴは使用していません。診断・一致率は娯楽目的です。

## OGPと結果共有

トップのキャッチコピーは「あのヒカセンのこと、どのくらいしってる？」。操作・診断アイコンはLucideに統一しています。

- 共通画像: `/og-default.png`
- クイズ画像: `/og/quiz/<quizId>`（出題者名と問題数だけ）
- 結果共有ページ: `/share/<shareId>`
- 結果画像: `/og/result/<shareId>`（出題者名・得点・問題数だけ）

結果画面で「結果を共有」を押すと、結果閲覧の秘密を検証した後、独立した公開用IDを発行します。共有ページに回答者名・タイプ・各問題の回答・正解を含めません。回答やクイズの削除で共有IDもCASCADE削除し、非表示時も404になります。OG画像は存在確認後に内部キャッシュを参照し、クライアントにはno-storeを返します。SNS側で取得済みの画像キャッシュは本サービスから消去できません。

動的な共有画像はTakumiのWASMで描画し、ViteではNodeでWASMモジュールを読み込み、ビルド後はWranglerが事前コンパイルしたWASMを使います。日本語キャラクター名の漢字欠けを防ぐため、Zen Maru Gothic Bold全文字フォントは静的アセットから読み込みます。OFLライセンスを同梱しています。画像生成のライブラリ・フォントはクライアントJSに含めません。

```sh
pnpm brand:generate -- --previews # 共通画像・favicon・埋め込みフォント・確認画像を再生成
pnpm db:migrate:local            # result_sharesを追加
pnpm build
pnpm dev:worker                  # http://127.0.0.1:8788/ で実Worker確認
```

詳しい素材構成は `docs/brand.md` を参照してください。

着想元：[リカイド](https://rikaido.me/)（体験の構造を参考にしています）。

一般のお問い合わせは `https://contact.pl4rd.com/?service=hikaido` の共通窓口へ誘導します。`/contact` は同じURLへ303で誘導します。ひかいどのSlack設定は通報・旧APIの通知に引き続き使用します。共通窓口は隣の `../contact`（Hono）で独立して管理します。
