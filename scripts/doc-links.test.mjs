import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findBrokenBareUrls } from "./doc-links.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const url = "https://d3h65k5d0svqtp.cloudfront.net";

describe("文書の中の URL のリンク(GitHub は空白の手前までを URL とみなす)", () => {
  it("URL のすぐ後ろに ** や ( や日本語が続くと、壊れたリンクになる", () => {
    expect(findBrokenBareUrls(`**公開先: ${url}**(AWS 東京)`)).toEqual([
      { line: 1, text: `${url}**(AWS` },
    ]);
    expect(findBrokenBareUrls(`公開先: ${url}(AWS 東京)`)).toHaveLength(1);
    expect(findBrokenBareUrls(`${url}で開く`)).toHaveLength(1);
  });

  it("空白・行末・句読点で終わる URL、<…> と […](…) のリンク、コードの中は問題ない", () => {
    const ok = [
      `公開先: ${url}`,
      `公開先: ${url} (AWS)`,
      `詳しくは ${url}.`,
      `**公開先:** <${url}>(AWS 東京)`,
      `[公開先](${url})です`,
      `\`${url}/*\`(例)`,
      "```",
      `${url}**(コードの中)`,
      "```",
    ].join("\n");
    expect(findBrokenBareUrls(ok)).toEqual([]);
  });

  it("README と docs の Markdown に、壊れたリンクが無い", () => {
    const files = [
      join(root, "README.md"),
      ...readdirSync(join(root, "docs"))
        .filter((f) => f.endsWith(".md"))
        .map((f) => join(root, "docs", f)),
    ];
    const broken = files.flatMap((f) =>
      findBrokenBareUrls(readFileSync(f, "utf8")).map((b) => `${f}:${b.line} ${b.text}`),
    );
    expect(broken).toEqual([]);
  });
});
