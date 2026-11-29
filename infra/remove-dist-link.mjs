// Nuxt の本番用ビルド(nuxt generate)は、web/dist に .output/public を指す近道を作る。
// 残しておくと、.output を消したときに壊れた近道になって書き方の検査が警告を出し、
// 開発用サーバーがつまずくこともあるので、画面を上げた後に片付ける。
import { lstatSync, unlinkSync } from "node:fs";
import { join } from "node:path";

/**
 * web/dist が近道(Windows ではジャンクション)なら消す。指している先は消さない。
 * 本物のフォルダなら、中身を巻き込まないよう消さない。
 * @param {string} webDir web フォルダの場所
 * @returns {"removed" | "not-a-link" | "absent"}
 */
export function removeDistLink(webDir) {
  const dist = join(webDir, "dist");
  let stat;
  try {
    stat = lstatSync(dist);
  } catch {
    return "absent";
  }
  if (!stat.isSymbolicLink()) return "not-a-link";
  unlinkSync(dist);
  return "removed";
}
