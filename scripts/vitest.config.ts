import { defineConfig } from "vitest/config";

/** リポジトリ全体で使う小さな道具(依存部品の脆弱性の検査など) */
export default defineConfig({
  test: {
    name: "scripts",
    include: ["**/*.test.mjs"],
  },
});
