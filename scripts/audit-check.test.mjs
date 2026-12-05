import { describe, expect, it } from "vitest";
import { evaluateAudit } from "./audit-check.mjs";

const adv = (id, severity, module = "tar") => ({
  github_advisory_id: id,
  severity,
  module_name: module,
  title: `${module} の脆弱性`,
});
const today = new Date("2026-12-05");

describe("依存部品の脆弱性の検査(期限つきの例外)", () => {
  it("high・critical が無ければ合格。moderate・low は止めない", () => {
    const r = evaluateAudit([adv("GHSA-a", "moderate"), adv("GHSA-b", "low")], [], today);
    expect(r.ok).toBe(true);
    expect(r.failures).toEqual([]);
  });

  it("例外に無い high・critical があれば止める", () => {
    const r = evaluateAudit([adv("GHSA-a", "high"), adv("GHSA-b", "critical")], [], today);
    expect(r.ok).toBe(false);
    expect(r.failures.map((a) => a.github_advisory_id)).toEqual(["GHSA-a", "GHSA-b"]);
  });

  it("期限内の例外は通す", () => {
    const exceptions = [{ id: "GHSA-a", until: "2026-12-19", reason: "本番に入らない道具" }];
    const r = evaluateAudit([adv("GHSA-a", "high")], exceptions, today);
    expect(r.ok).toBe(true);
    expect(r.excepted.map((a) => a.github_advisory_id)).toEqual(["GHSA-a"]);
  });

  it("期限の日までは通し、過ぎたら止める(忘れないように)", () => {
    const exceptions = [{ id: "GHSA-a", until: "2026-12-19", reason: "本番に入らない道具" }];
    expect(evaluateAudit([adv("GHSA-a", "high")], exceptions, new Date("2026-12-19")).ok).toBe(
      true,
    );
    const late = evaluateAudit([adv("GHSA-a", "high")], exceptions, new Date("2026-12-20"));
    expect(late.ok).toBe(false);
    expect(late.expired.map((e) => e.id)).toEqual(["GHSA-a"]);
  });

  it("もう出ていない脆弱性の例外は、消してよいと知らせる(止めはしない)", () => {
    const exceptions = [{ id: "GHSA-gone", until: "2026-12-19", reason: "直った" }];
    const r = evaluateAudit([], exceptions, today);
    expect(r.ok).toBe(true);
    expect(r.unused.map((e) => e.id)).toEqual(["GHSA-gone"]);
  });

  it("期限の書き方が正しくない例外は、無いものとして扱う(ずっと通さない)", () => {
    const exceptions = [{ id: "GHSA-a", until: "いつか", reason: "?" }];
    expect(evaluateAudit([adv("GHSA-a", "high")], exceptions, today).ok).toBe(false);
  });
});
