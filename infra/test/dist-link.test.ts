import { existsSync, lstatSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { removeDistLink } from "../remove-dist-link.mjs";

/** web フォルダの代わり(.output/public と、それを指す dist の近道) */
function webDir() {
  const web = mkdtempSync(join(tmpdir(), "tritri-web-"));
  const target = join(web, ".output", "public");
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "index.html"), "<html></html>");
  return { web, target };
}

describe("本番用ビルドが作る web/dist の近道を片付ける", () => {
  it("近道なら消す。指している先(.output/public)は残す", () => {
    const { web, target } = webDir();
    // Windows ではジャンクション(Nuxt が作るのと同じ種類)、ほかは普通の近道
    symlinkSync(target, join(web, "dist"), "junction");
    expect(removeDistLink(web)).toBe("removed");
    expect(existsSync(join(web, "dist"))).toBe(false);
    expect(existsSync(join(target, "index.html"))).toBe(true);
  });

  it("本物のフォルダなら消さない(中身を巻き込まないように)", () => {
    const { web } = webDir();
    mkdirSync(join(web, "dist"));
    writeFileSync(join(web, "dist", "keep.txt"), "残す");
    expect(removeDistLink(web)).toBe("not-a-link");
    expect(existsSync(join(web, "dist", "keep.txt"))).toBe(true);
  });

  it("無ければ何もしない", () => {
    const { web } = webDir();
    expect(removeDistLink(web)).toBe("absent");
  });

  it("指している先が消えた近道(壊れた近道)も消す", () => {
    const web = mkdtempSync(join(tmpdir(), "tritri-web-"));
    symlinkSync(join(web, "no-such-dir"), join(web, "dist"), "junction");
    expect(lstatSync(join(web, "dist")).isSymbolicLink()).toBe(true);
    expect(removeDistLink(web)).toBe("removed");
  });
});
