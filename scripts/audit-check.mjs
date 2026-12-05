// 依存部品の脆弱性の検査(CI で使う)。high・critical があれば止める。
// ただし scripts/audit-exceptions.json に書いた例外は、期限の日まで通す(期限を過ぎたら止める)。
//   node scripts/audit-check.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SERIOUS = new Set(["high", "critical"]);

/**
 * @param {{ github_advisory_id: string, severity: string, module_name: string, title: string }[]} advisories
 * @param {{ id: string, until: string, reason: string }[]} exceptions
 * @param {Date} today
 */
export function evaluateAudit(advisories, exceptions, today) {
  const day = today.toISOString().slice(0, 10);
  // 期限は YYYY-MM-DD。書き方が正しくなければ、例外として扱わない
  const valid = exceptions.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.until));
  const active = new Map(valid.filter((e) => e.until >= day).map((e) => [e.id, e]));
  const serious = advisories.filter((a) => SERIOUS.has(a.severity));
  const failures = serious.filter((a) => !active.has(a.github_advisory_id));
  const excepted = serious.filter((a) => active.has(a.github_advisory_id));
  const found = new Set(serious.map((a) => a.github_advisory_id));
  const expired = valid.filter((e) => e.until < day && found.has(e.id));
  const unused = exceptions.filter((e) => !found.has(e.id));
  return { ok: failures.length === 0, failures, excepted, expired, unused };
}

// コマンドとして動かしたとき
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = dirname(fileURLToPath(import.meta.url));
  const exceptions = JSON.parse(readFileSync(join(here, "audit-exceptions.json"), "utf8"));
  let raw;
  try {
    // CI では pnpm がそのまま使える。手元(Windows)は corepack から呼ぶ
    const [cmd, ...pre] = process.env.CI ? ["pnpm"] : ["corepack", "pnpm"];
    raw = execFileSync(cmd, [...pre, "audit", "--json"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      shell: process.platform === "win32",
    });
  } catch (error) {
    // 脆弱性があると pnpm audit は 0 以外で終わる。出力は使う
    raw = error.stdout;
  }
  const advisories = Object.values(JSON.parse(raw).advisories ?? {});
  const r = evaluateAudit(advisories, exceptions, new Date());
  for (const a of r.excepted) {
    const e = exceptions.find((x) => x.id === a.github_advisory_id);
    console.log(
      `例外(${e.until} まで) ${a.severity} ${a.module_name} ${a.github_advisory_id}: ${e.reason}`,
    );
  }
  for (const e of r.unused) console.log(`もう出ていない例外(消してよい): ${e.id}`);
  for (const e of r.expired)
    console.error(`期限切れの例外: ${e.id}(${e.until})。部品を上げるか、例外を見直す`);
  for (const a of r.failures) {
    console.error(`${a.severity} ${a.module_name} ${a.github_advisory_id}: ${a.title}`);
  }
  console.log(
    r.ok
      ? `合格(high・critical は例外 ${r.excepted.length} 件だけ)`
      : `不合格: high・critical ${r.failures.length} 件`,
  );
  process.exit(r.ok ? 0 : 1);
}
