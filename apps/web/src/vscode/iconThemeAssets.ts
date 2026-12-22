const OPEN_VSX_UNPKG_URL = /url\(["']?(https:\/\/open-vsx\.org\/vscode\/unpkg\/[^"')]+)["']?\)/;

let observer: MutationObserver | null = null;
let iconThemeProxyBase = "";

// Open VSX serves extension SVGs as octet-stream attachments, so CSS backgrounds cannot paint them.
export function startIconThemeAssetRewrite(proxyBase: string): void {
  iconThemeProxyBase = proxyBase.replace(/\/$/, "");
  if (typeof document === "undefined") return;
  rewriteExistingIconThemeStyles();
  if (observer) return;
  observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.target instanceof HTMLStyleElement) rewriteIconThemeStyle(record.target);
      if (record.target.parentElement instanceof HTMLStyleElement) {
        rewriteIconThemeStyle(record.target.parentElement);
      }
      for (const node of record.addedNodes) {
        if (node instanceof HTMLStyleElement) rewriteIconThemeStyle(node);
        if (node instanceof HTMLElement) {
          for (const style of node.querySelectorAll("style")) rewriteIconThemeStyle(style);
        }
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

function rewriteExistingIconThemeStyles(): void {
  for (const style of document.querySelectorAll("style")) rewriteIconThemeStyle(style);
}

function rewriteIconThemeStyle(style: HTMLStyleElement): void {
  const sheet = style.sheet;
  if (!sheet || iconThemeProxyBase.length === 0) return;
  for (const rule of sheet.cssRules) {
    if (!(rule instanceof CSSStyleRule)) continue;
    const match = rule.style.backgroundImage.match(OPEN_VSX_UNPKG_URL);
    const source = match?.[1];
    if (!source) continue;
    rule.style.backgroundImage = `url("${source.replace(
      "https://open-vsx.org/vscode/unpkg/",
      `${iconThemeProxyBase}/`,
    )}")`;
  }
}
