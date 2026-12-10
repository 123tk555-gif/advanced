# Tri-Tri(トリトリ)

友人や家族と、1 つの旅のしおりを全員で同時に作る Web アプリ。旅程・行きたい場所の投票・割り勘・コメントを、メンバー同士がリアルタイムにやり取りする。予定の場所は Google マップで地図と経路を表示する。

講義の課題「複数のユーザーが情報を双方向にやり取りし、共有する Web アプリ」として作った。

**公開先:** <https://d3h65k5d0svqtp.cloudfront.net>(AWS 東京リージョン。会員登録すれば使える)

## 主な機能
| 機能 | 内容 |
|---|---|
| 会員 | メールアドレスとパスワードで登録(確認コードはメール)、パスワードの再設定、表示名の変更、退会 |
| 旅 | 旅を作る・招待リンクで誘う・参加の申請と承認・オーナーの引き継ぎ・抜ける・削除(メンバーは 50 人まで) |
| しおり(旅程) | 日ごとの予定(時刻・タイトル・場所・メモ)、並べ替え、別の日へ移す、予定ごとのコメント |
| 地図・経路 | Google マップに番号つきのピン、徒歩・車の所要時間。公共交通は Google マップで調べるリンク |
| 行きたい場所の投票 | 候補を出す・投票する・旅程に入れる |
| 割り勘 | 支出の記録(払った人・分け合う人)と、誰が誰にいくら払うかの精算(円) |
| リアルタイム | ほかの人の変更が再読み込みなしで届く。今見ている人と、編集中の予定を表示。同時に保存したら、どちらにするかを選ぶ画面 |
| 公開しおり | リンクを知っている人なら、ログインしなくても旅程と地図を見られる(割り勘とコメントは見えない) |

画面の一覧は [画面一覧](docs/画面一覧.md)、決めごとは [要件定義書](docs/要件定義書.md) にある。

## 構成
| 層 | 使うもの | 本番(AWS) | 手元 |
|---|---|---|---|
| 画面 | Nuxt 4(Vue 3、TypeScript)。ブラウザだけで動く画面(SPA) | S3(非公開)+ CloudFront | 開発用サーバー |
| API | Hono(TypeScript) | API Gateway HTTP API + Lambda | 開発用サーバー |
| リアルタイム | WebSocket | API Gateway WebSocket API + Lambda | 開発用サーバー |
| ログイン | Amazon Cognito(パスワードは SRP で確かめ、そのものは送らない) | Cognito | 開発用の仮のログイン |
| データ | DynamoDB(1 つの旅は 1 回の問い合わせで読める設計) | DynamoDB | DynamoDB Local(Docker) |
| 地図 | Google マップ | Google マップ | キーが無ければ仮の地図 |
| AWS の構築 | AWS CDK(TypeScript) | | |
| テスト | Vitest、Playwright、k6 | | |

自分で動かすサーバーは無い(サーバーレス)。利用者が増えると Lambda が自動で増えるので、ロードバランサーも使っていない。

| フォルダ | 中身 |
|---|---|
| `web/` | 画面 |
| `api/` | API(`lambda.ts`・`ws-lambda.ts` が本番の入口、`dev-server.ts` が手元の入口) |
| `shared/` | 画面と API で共通の入力のルール・計算 |
| `e2e/` | ブラウザでの操作テスト |
| `infra/` | AWS の構築(CDK)、画面を上げる手順、公開の後の確かめ |
| `load/` | 負荷試験(手元・AWS) |
| `scripts/` | 依存部品の脆弱性の検査 |
| `docs/` | 要件定義書・データ設計・画面一覧・テスト計画書・テスト結果報告書・デモ手順 |

## 手元で動かす
必要なもの: Node.js 24 以上、Docker Desktop。

```sh
corepack pnpm install
docker compose up -d dynamodb   # 開発用 DB(このパソコンの中からだけつながる)
corepack pnpm dev:api           # API: http://127.0.0.1:8787
corepack pnpm dev:web           # 画面: http://localhost:3000
```

- 手元のログインは開発用の仮のもので、利用者 ID と表示名を入れるだけで入れる(本番は Cognito のメールとパスワード)。タブごとに別の ID を使うと、別の人として試せる
- DB はメモリ上なので、コンテナを止めるとデータは消える
- Google マップを使うときは、[Google マップの設定](docs/Googleマップの設定.md) のとおりにキーを作り、`web/.env` に書く(git には入れない)

## テスト
| コマンド | 内容 | 前提 |
|---|---|---|
| `corepack pnpm test` | 単体・API の結合テスト・作る AWS の資源の形(AWS にはつながない) | 開発用 DB |
| `corepack pnpm lint` / `corepack pnpm typecheck` | 書き方・型の検査 | |
| `corepack pnpm test:e2e` | ブラウザでの操作テスト(Chromium) | 開発用 DB |
| `corepack pnpm --filter @tritri/e2e test:auth` | メールとパスワードのログインの操作テスト(Cognito の代わりに試験用のログインで) | 開発用 DB |
| `corepack pnpm --filter @tritri/e2e test:all` | 操作テストを Chromium・Firefox・WebKit・スマートフォン幅で | 開発用 DB |
| `node load/run.mjs <名前> [L1 ... L8]` | 手元の負荷試験(結果は `load/results/<名前>/`) | Docker |
| `node scripts/audit-check.mjs` | 依存部品の脆弱性の検査 | |

- ブラウザでの操作テストは、開発用サーバー(3000・8787)を動かしたままでも流せる(テスト専用のポートと作業フォルダを使う)
- 手元の負荷試験は専用の DB(127.0.0.1:8001)と API(127.0.0.1:8790)を立てて流し、終わったら片付ける。普段のデータ・Google・AWS には負荷をかけない。全部で約 1.5 時間、その間はパソコンが重くなる
- Windows で Firefox を使うとき、Playwright の部品の確認が `msvcp140_1.dll` で止まることがある。ブラウザ自体は動くので、`PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1` を付けて流す
- 本番用ビルド(`corepack pnpm --filter @tritri/web build`)は、`pnpm dev:web` を止めてから行う(動いている開発用サーバーが落ちることがある)
- 脆弱性の検査は high・critical があれば止まる。直った版がまだ使えないものだけ、`scripts/audit-exceptions.json` に期限つきで例外にする(期限を過ぎると止まる)

GitHub Actions で、押すたびに lint・型・テスト・本番用ビルド・脆弱性の検査と、4 つの環境のブラウザでの操作テストを流す。

### 品質の要点
- 単体・結合テスト 447 件、ブラウザでの操作テスト 86 件 × 4 環境、ログインの操作テスト 12 件
- 負荷試験 8 項目(手元)と、AWS 上での 100 人の通常の利用(失敗 0%、AWS の中の応答 p95 62ms)
- 見つけて直した不具合: 品質チェックで 30 件、公開の作業で 6 件

詳しくは [テスト計画書](docs/テスト計画書.md) と [テスト結果報告書](docs/テスト結果報告書.md)(Word 版もある)。

## AWS に公開する
東京リージョン(ap-northeast-1)に、スタック `TriTri` として作る。資源にはすべてタグ `app=tritri` が付く。

```sh
aws sso login --profile <プロファイル>
corepack pnpm --filter @tritri/infra exec cdk diff --profile <プロファイル>     # 作る・変わる資源を確かめる
corepack pnpm --filter @tritri/infra exec cdk deploy --profile <プロファイル>
node infra/deploy-web.mjs --profile <プロファイル>                               # 画面を作って上げる(--dry-run で試し)
corepack pnpm --filter @tritri/infra smoke --profile <プロファイル>               # 公開の後の確かめ(deploy-web の最後にも流れる)
```

- 初めてのアカウント・リージョンでは、先に `cdk bootstrap` が要る
- 予算の通知(アカウント全体で月 5 ドル)の送り先は、`infra/cdk.context.json` に `{"budgetEmail": "<通知先>"}` と書く(git には入れない。消すと、次の deploy で予算の通知が消える)
- Google マップのキーには、公開した URL(`https://xxxx.cloudfront.net/*`)をリファラーに足す([Google マップの設定](docs/Googleマップの設定.md))
- 画面を上げる前に `pnpm dev:web` を止める(本番用ビルドをするため)
- 公開の後の確かめは、画面・ブラウザの下見(CORS)・ログインが要る道の 401・API と WebSocket の Lambda が動いているか、を読むだけで確かめる(データは作らず、メールも送らない)。`cdk deploy` の後にも流す
- Lambda の同時に動ける数はアカウント全体の上限で決まる。新しいアカウントは 10 に絞られていることがあるので、Service Quotas で確かめる(このアカウントは 1,000 に引き上げ済み)

### AWS 上の負荷試験
本番と同じ構成の試験用の一式(スタック `TriTriLoad`)を作って測り、測り終えたら丸ごと消す。本番のデータには触れない。

```sh
corepack pnpm --filter @tritri/infra exec cdk deploy TriTriLoad -c load=1 --profile <プロファイル>
node load/aws-l2.mjs --profile <プロファイル> --label <名前>    # 100 人・5 分(結果は load/results/aws/<名前>.json)
corepack pnpm --filter @tritri/infra exec cdk destroy TriTriLoad -c load=1 --profile <プロファイル>
```

- 試験用の利用者はメールを送らずに作り、トークンとパスワードは `load/.work`(git に入れない)にだけ置いて、終わったら消す
- 試験の間は Lambda の同時に動ける数を分け合うので、同じアカウントの本番や別のアプリが断られることがある。使わない時間に流す

## 文書
- [要件定義書](docs/要件定義書.md)・[データ設計](docs/データ設計.md)・[画面一覧](docs/画面一覧.md)
- [テスト計画書](docs/テスト計画書.md)・[テスト結果報告書](docs/テスト結果報告書.md)
- [Google マップの設定](docs/Googleマップの設定.md)
- [デモ手順](docs/デモ手順.md)(講師に見せるときの手順)
