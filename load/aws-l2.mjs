// AWS 上の負荷試験用の一式(スタック TriTriLoad)に向けて、L2(通常の利用)を流す。
//   node load/aws-l2.mjs --profile <プロファイル> [--users 100] [--seconds 300]
// 先に `cdk deploy TriTriLoad -c load=1` で一式を作り、測り終えたら `cdk destroy TriTriLoad -c load=1` で消す。
// 試験用の利用者は Cognito に作る(メールは送らない)。トークンとパスワードは load/.work にだけ置き、終わったら消す。
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { call, fillTypical, inBatches, seedTrip, useRemote } from "./checks/common.mjs";

const run = promisify(execFile);
const loadDir = fileURLToPath(new URL(".", import.meta.url));
const work = join(loadDir, ".work");
const outDir = join(loadDir, "results", "aws");
const K6_IMAGE = "grafana/k6:2.3.0";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const profile = arg("profile");
const USERS = Number(arg("users", "100"));
const SECONDS = Number(arg("seconds", "300"));
// 結果のファイル名(load/results/aws/<label>.json)。測り直しで前の結果を上書きしないように
const LABEL = arg("label", "L2");
if (!/^[A-Za-z0-9_-]+$/.test(LABEL)) {
  console.error("--label は英数字・-・_ だけにしてください");
  process.exit(2);
}
if (!profile) {
  console.error(
    "使い方: node load/aws-l2.mjs --profile <プロファイル> [--users 100] [--seconds 300] [--label L2]",
  );
  process.exit(2);
}
const aws = (cmd) => [
  "--profile",
  profile,
  "--region",
  "ap-northeast-1",
  "--output",
  "json",
  ...cmd,
];
const awsJson = async (cmd) => JSON.parse((await run("aws", aws(cmd))).stdout || "null");

mkdirSync(work, { recursive: true });
mkdirSync(outDir, { recursive: true });
const tokensFile = join(work, "aws-tokens.json");

// 1. 一式の出力
const stack = await awsJson(["cloudformation", "describe-stacks", "--stack-name", "TriTriLoad"]);
const out = Object.fromEntries(stack.Stacks[0].Outputs.map((o) => [o.OutputKey, o.OutputValue]));
for (const name of ["ApiUrl", "UserPoolId", "LoadClientId"]) {
  if (!out[name]) throw new Error(`TriTriLoad の出力 ${name} がありません`);
}
// そのときの上限(結果と一緒に残す)
const account = await awsJson(["lambda", "get-account-settings"]);
const apiId = new URL(out.ApiUrl).hostname.split(".")[0];
const stages = await awsJson(["apigatewayv2", "get-stages", "--api-id", apiId]);
const route = stages.Items.find((st) => st.StageName === "$default")?.DefaultRouteSettings ?? {};
const limits = {
  apiThrottle: `毎秒 ${route.ThrottlingRateLimit}(瞬間 ${route.ThrottlingBurstLimit})`,
  lambdaAccountConcurrency: account.AccountLimit.ConcurrentExecutions,
};
console.log(
  `上限: API ${limits.apiThrottle}、Lambda の同時に動ける数 ${limits.lambdaAccountConcurrency}`,
);
const resources = await awsJson([
  "cloudformation",
  "describe-stack-resources",
  "--stack-name",
  "TriTriLoad",
]);
const apiFn = resources.StackResources.find(
  (r) => r.LogicalResourceId.startsWith("ApiFn") && r.ResourceType === "AWS::Lambda::Function",
)?.PhysicalResourceId;
console.log(`API: ${out.ApiUrl}`);

try {
  // 2. 試験用の利用者(メールは送らない)とトークン
  const password = `${randomBytes(18).toString("base64url")}-Load`;
  const tokens = new Map();
  const started = Date.now();
  await inBatches(
    Array.from({ length: USERS }, (_, i) => i),
    10,
    async (i) => {
      const email = `load-${i}@example.invalid`;
      const pool = ["--user-pool-id", out.UserPoolId, "--username", email];
      try {
        await run(
          "aws",
          aws([
            "cognito-idp",
            "admin-create-user",
            ...pool,
            "--message-action",
            "SUPPRESS",
            "--user-attributes",
            `Name=email,Value=${email}`,
            "Name=email_verified,Value=true",
          ]),
        );
      } catch (error) {
        // 2 回目以降の実行では、もういる
        if (!String(error.stderr).includes("UsernameExistsException")) throw error;
      }
      await run(
        "aws",
        aws([
          "cognito-idp",
          "admin-set-user-password",
          ...pool,
          "--password",
          password,
          "--permanent",
        ]),
      );
      const auth = await awsJson([
        "cognito-idp",
        "admin-initiate-auth",
        "--user-pool-id",
        out.UserPoolId,
        "--client-id",
        out.LoadClientId,
        "--auth-flow",
        "ADMIN_USER_PASSWORD_AUTH",
        "--auth-parameters",
        `USERNAME=${email},PASSWORD=${password}`,
      ]);
      const token = auth.AuthenticationResult.AccessToken;
      const sub = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub;
      tokens.set(sub, token);
    },
  );
  console.log(`試験用の利用者 ${tokens.size} 人(${Math.round((Date.now() - started) / 1000)} 秒)`);
  useRemote({ api: out.ApiUrl, tokens });

  // 3. 手元の L2 と同じ旅とデータ(5 人ずつの旅に、予定 30・候補 20・支出 50・コメント 100)
  const ids = [...tokens.keys()];
  const groups = [];
  for (let i = 0; i < ids.length; i += 5) groups.push(ids.slice(i, i + 5));
  const seededAt = Date.now();
  const seedUsers =
    // Lambda の同時に動ける数(アカウントで 10)を超えないよう、旅は 1 件ずつ準備する
    (
      await inBatches(groups, 1, async (group) => {
        const trip = await seedTrip(group.length, group);
        const { items, ideas } = await fillTypical(trip);
        return trip.ids.map((userId, i) => ({
          userId,
          tripId: trip.tripId,
          itemId: items[i % items.length].itemId,
          version: 1,
          ideaId: ideas[i % ideas.length].ideaId,
        }));
      })
    ).flat();
  console.log(`旅 ${groups.length} 件を準備(${Math.round((Date.now() - seededAt) / 1000)} 秒)`);
  const check = await call(seedUsers[0].userId, "GET", `/trips/${seedUsers[0].tripId}`);
  if (check.status !== 200) throw new Error(`準備した旅を読めない: ${check.status}`);

  writeFileSync(join(work, "aws-seed.json"), JSON.stringify({ users: seedUsers }));
  writeFileSync(tokensFile, JSON.stringify(Object.fromEntries(tokens)));

  // 4. k6(手元の L2 と同じ normal.js。100 人が 1 秒に 1 操作、読み 9:書き 1)
  const from = new Date();
  const env = {
    BASE_URL: out.ApiUrl,
    SEED: "/work/aws-seed.json",
    TOKENS: "/work/aws-tokens.json",
    OUT: "/work/aws-summary.json",
    VUS: String(USERS),
    SECONDS: String(SECONDS),
    K6_NO_USAGE_REPORT: "true",
  };
  rmSync(join(work, "aws-summary.json"), { force: true });
  console.log(`k6: ${USERS} 人で ${SECONDS} 秒(と立ち上がり 15 秒)`);
  await new Promise((resolve, reject) => {
    const child = spawn(
      "docker",
      [
        "run",
        "--rm",
        "--user",
        "0",
        "-v",
        `${join(loadDir, "k6")}:/scripts:ro`,
        "-v",
        `${work}:/work`,
        ...Object.entries(env).flatMap(([k, v]) => ["-e", `${k}=${v}`]),
        K6_IMAGE,
        "run",
        "--quiet",
        "/scripts/normal.js",
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let errors = "";
    child.stderr.on("data", (chunk) => {
      errors = (errors + chunk).slice(-2000);
    });
    // しきい値を超えると k6 は 99 で終わる(結果は出る)
    child.on("close", (code) =>
      code === 0 || code === 99 ? resolve() : reject(new Error(errors)),
    );
  });
  const to = new Date();

  // 5. 結果と、Lambda の同時に動いた数・断られた数
  const summary = JSON.parse(readFileSync(join(work, "aws-summary.json"), "utf8"));
  const m = (name) => summary.metrics[name]?.values ?? {};
  const metric = async (name, stat) => {
    const r = await awsJson([
      "cloudwatch",
      "get-metric-statistics",
      "--namespace",
      "AWS/Lambda",
      "--metric-name",
      name,
      "--dimensions",
      `Name=FunctionName,Value=${apiFn}`,
      "--start-time",
      from.toISOString(),
      "--end-time",
      to.toISOString(),
      "--period",
      "60",
      "--statistics",
      stat,
    ]);
    return r.Datapoints.map((d) => d[stat]);
  };
  const concurrency = await metric("ConcurrentExecutions", "Maximum");
  const throttles = await metric("Throttles", "Sum");
  const result = {
    measuredAt: from.toISOString(),
    settings: {
      users: USERS,
      seconds: SECONDS,
      ...limits,
    },
    requests: { count: m("http_reqs").count, perSecond: m("http_reqs").rate },
    read: m("app_read_ms"),
    write: m("app_write_ms"),
    errorRate: m("app_errors").rate,
    status429: m("app_429").count ?? 0,
    status5xx: m("app_5xx").count ?? 0,
    lambda: {
      maxConcurrent: concurrency.length ? Math.max(...concurrency) : null,
      throttles: throttles.reduce((a, b) => a + b, 0),
    },
    pass: {
      errorsUnder1Percent: (m("app_errors").rate ?? 1) < 0.01,
      readP95Under500ms: (m("app_read_ms")["p(95)"] ?? Infinity) < 500,
      writeP95Under1s: (m("app_write_ms")["p(95)"] ?? Infinity) < 1000,
    },
  };
  writeFileSync(join(outDir, `${LABEL}.json`), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
} finally {
  // トークンは残さない
  rmSync(tokensFile, { force: true });
}

// 試験用の利用者とデータを消すのは、cdk destroy TriTriLoad(ユーザープール・テーブルごと消える)
