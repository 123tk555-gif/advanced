import { test as base, type Locator } from "@playwright/test";

export { expect } from "@playwright/test";

const PATCHED = Symbol.for("tritri.commitJapaneseOnFill");

/**
 * テストはすべて、ここの test を使う。
 * - ブラウザ(browser)は同じワーカーのテストで使い回すので、テストの中で
 *   browser.newContext() や openAs() で開いた画面は、テストの後に閉じる
 *   (閉じないと、画面とリアルタイム更新の接続が溜まり、後のテストほど遅くなる)。
 * - Playwright の Firefox は日本語を「変換の確定」として入れ、その直後のボタンの押下が
 *   まれに取り込まれない(CI で、押した位置にボタンがあるのに押下が効かなかった)。
 *   Firefox では、日本語を fill したら欄からいったん出て確定を済ませ、欄に戻す。
 *   人が日本語を入れるときと同じく「確定してから押す」順番にする(やり直しで通すのではない)。
 */
export const test = base.extend<
  { closeOpenedContexts: undefined },
  { commitJapaneseOnFill: undefined }
>({
  commitJapaneseOnFill: [
    async ({ browser, browserName }, use) => {
      if (browserName === "firefox") {
        // Locator の型(クラス)は公開されていないので、1 つ作って取り出す
        const context = await browser.newContext();
        const proto = Object.getPrototypeOf((await context.newPage()).locator("body")) as {
          fill: Locator["fill"];
          [PATCHED]?: true;
        };
        await context.close();
        if (!proto[PATCHED]) {
          const fill = proto.fill;
          proto.fill = async function (this: Locator, value, options) {
            await fill.call(this, value, options);
            // ASCII だけなら変換は起きないので、何もしない
            if (/[^\x20-\x7e]/.test(value)) {
              await this.evaluate((el) => {
                (el as HTMLElement).blur();
                (el as HTMLElement).focus();
              });
            }
          };
          proto[PATCHED] = true;
        }
      }
      await use(undefined);
    },
    { scope: "worker", auto: true },
  ],
  closeOpenedContexts: [
    async ({ browser }, use) => {
      const before = new Set(browser.contexts());
      await use(undefined);
      await Promise.all(
        browser
          .contexts()
          .filter((context) => !before.has(context))
          .map((context) => context.close().catch(() => {})),
      );
    },
    { auto: true },
  ],
});
