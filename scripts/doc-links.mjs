// Markdown の中の、裸の URL の壊れたリンクを探す(scripts/doc-links.test.mjs で使う)。
// GitHub は裸の URL を空白の手前までリンクにするので、すぐ後ろに ** や ( や日本語が続くと、
// 存在しない URL へのリンクになる。URL は <…> で囲むか、後ろに空白を入れる。

/** 文字だけでできた URL。後ろの句読点は GitHub もリンクに含めない */
const CLEAN = /^https?:\/\/[A-Za-z0-9\-._~/?#=&%:+@]+[.,;:!?)、。」]*$/;

/**
 * @param {string} markdown
 * @returns {{ line: number, text: string }[]}
 */
export function findBrokenBareUrls(markdown) {
  const broken = [];
  let inFence = false;
  markdown.split(/\r?\n/).forEach((raw, i) => {
    if (/^\s*```/.test(raw)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    // 行内のコードは除く。<…> と […](…) のリンクは、直前が < か ( なので対象外
    const line = raw.replace(/`[^`]*`/g, " ");
    for (const m of line.matchAll(/(?<![<(])https?:\/\/[^\s<>]+/g)) {
      if (!CLEAN.test(m[0])) broken.push({ line: i + 1, text: m[0] });
    }
  });
  return broken;
}
