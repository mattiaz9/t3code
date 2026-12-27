import type { BrowserContext, Cookie, Page } from "playwright-core";

export interface PreviewEngineStorageSnapshot {
  readonly url: string;
  readonly cookies: ReadonlyArray<Cookie>;
  readonly localStorage: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly sessionStorage: Readonly<Record<string, string>>;
  readonly warnings: ReadonlyArray<string>;
}

const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

export async function exportPreviewEngineStorage(
  page: Page,
): Promise<PreviewEngineStorageSnapshot> {
  const url = page.url();
  const origin = originOf(url);
  const cookies = await page.context().cookies();
  const warnings: string[] = [];
  const localStorage: Record<string, Record<string, string>> = {};
  if (origin && origin !== "null") {
    localStorage[origin] = (await page.evaluate(`(() => {
      const entries = {};
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key !== null) entries[key] = localStorage.getItem(key) ?? "";
      }
      return entries;
    })()`)) as Record<string, string>;
  }
  const sessionStorage =
    origin && origin !== "null"
      ? ((await page.evaluate(`(() => {
          const entries = {};
          for (let index = 0; index < sessionStorage.length; index += 1) {
            const key = sessionStorage.key(index);
            if (key !== null) entries[key] = sessionStorage.getItem(key) ?? "";
          }
          return entries;
        })()`)) as Record<string, string>)
      : {};
  for (const cookie of cookies) {
    if ("partitionKey" in cookie && cookie.partitionKey) {
      warnings.push("A partitioned cookie may not keep its partition on the destination engine.");
      break;
    }
  }
  return { url, cookies, localStorage, sessionStorage, warnings };
}

export async function applyPreviewEngineStorage(
  page: Page,
  snapshot: PreviewEngineStorageSnapshot,
): Promise<ReadonlyArray<string>> {
  const context: BrowserContext = page.context();
  const warnings = [...snapshot.warnings];
  await context.clearCookies();
  if (snapshot.cookies.length > 0) {
    try {
      await context.addCookies([...snapshot.cookies]);
    } catch {
      const unpartitioned = snapshot.cookies.filter(
        (cookie) => !("partitionKey" in cookie && cookie.partitionKey),
      );
      if (unpartitioned.length !== snapshot.cookies.length) {
        warnings.push(
          "A partitioned cookie was not copied because the destination cannot keep it.",
        );
      }
      if (unpartitioned.length > 0) await context.addCookies(unpartitioned);
    }
  }
  const origin = originOf(snapshot.url);
  if (origin && origin !== "null") {
    if (page.url() !== snapshot.url) {
      await page.goto(snapshot.url, { waitUntil: "domcontentloaded" }).catch(() => undefined);
    }
    const local = snapshot.localStorage[origin] ?? {};
    await page.evaluate(
      `(() => {
        const entries = ${JSON.stringify(local)};
        localStorage.clear();
        for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
      })()`,
    );
    await page.evaluate(
      `(() => {
        const entries = ${JSON.stringify(snapshot.sessionStorage)};
        sessionStorage.clear();
        for (const [key, value] of Object.entries(entries)) sessionStorage.setItem(key, value);
      })()`,
    );
  }
  if (snapshot.url && snapshot.url !== "about:blank") {
    await page.goto(snapshot.url, { waitUntil: "domcontentloaded" }).catch(() => undefined);
  }
  return warnings;
}
