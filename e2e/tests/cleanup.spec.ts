import { expect, test } from "./fixtures.js";
import { openAs } from "./helpers.js";

// テストが開いた画面(コンテキスト)は、そのテストの後に閉じる。
// 閉じないと、ブラウザを使い回す間に画面とリアルタイム更新の接続が溜まり続け、
// 後のテストほど遅くなる(CI では実行環境ごと止まった)
test.describe
  .serial("テストの後片付け", () => {
    test("画面を開く", async ({ browser }) => {
      await openAs(browser, "片付け");
      await (await browser.newContext()).newPage();
      expect(browser.contexts().length).toBeGreaterThanOrEqual(2);
    });

    test("前のテストで開いた画面が残っていない", async ({ browser }) => {
      expect(browser.contexts()).toHaveLength(0);
    });
  });

// Playwright の Firefox は日本語を「変換の確定」として入れ、その直後のボタンの押下が
// まれに取り込まれない(CI で、押した位置にボタンがあるのに押下が効かなかった)。
// テストでは、日本語を入れたら欄からいったん出て確定を済ませ、欄に戻す(fixtures.ts)
test("Firefox で日本語を入れたら、確定を済ませてから欄に戻っている", async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== "firefox", "Firefox だけの対策");
  const page = await (await browser.newContext()).newPage();
  await page.setContent('<input id="a" aria-label="名前"><button>押す</button>');
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __log: string[] }).__log = log;
    const input = document.getElementById("a") as HTMLInputElement;
    input.addEventListener("focusout", () => log.push("focusout"));
  });
  const field = page.getByLabel("名前");
  await field.fill("たろう");
  const log = await page.evaluate(() => (window as unknown as { __log: string[] }).__log);
  expect(log).toContain("focusout");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("たろう");

  // 英数字だけなら、何もしない
  await page.evaluate(() => {
    (window as unknown as { __log: string[] }).__log.length = 0;
  });
  await field.fill("taro");
  expect(await page.evaluate(() => (window as unknown as { __log: string[] }).__log)).toEqual([]);
});
