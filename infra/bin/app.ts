import { App, Tags } from "aws-cdk-lib";
import { TriTriStack } from "../lib/stack.js";

/**
 * Tri-Tri の本番(東京リージョン)。
 *   corepack pnpm --filter @tritri/infra exec cdk diff --profile taskboard
 * 予算の通知を作るときは -c budgetEmail=<通知先> を付ける。
 */
const app = new App();
const budgetEmail = app.node.tryGetContext("budgetEmail") as string | undefined;
new TriTriStack(app, "TriTri", {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: "ap-northeast-1" },
  ...(budgetEmail ? { budgetEmail } : {}),
  description: "Tri-Tri(みんなで作る旅のしおり)",
});
// 負荷試験用の一式(-c load=1 のときだけ。測り終えたら cdk destroy TriTriLoad で丸ごと消す)
if (app.node.tryGetContext("load") === "1") {
  const load = new TriTriStack(app, "TriTriLoad", {
    env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: "ap-northeast-1" },
    variant: "load",
    description: "Tri-Tri の負荷試験用(測り終えたら消す)",
  });
  Tags.of(load).add("purpose", "load-test");
}
// 同じアカウントの別の資源(taskboard)と見分けられるように
Tags.of(app).add("app", "tritri");
