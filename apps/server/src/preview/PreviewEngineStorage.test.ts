import { describe, expect, it, vi } from "vite-plus/test";
import type { Cookie, Page } from "playwright-core";

import { applyPreviewEngineStorage, exportPreviewEngineStorage } from "./PreviewEngineStorage.ts";

const cookie = (overrides: Partial<Cookie> = {}): Cookie => ({
  name: "sid",
  value: "abc",
  domain: "example.test",
  path: "/",
  expires: -1,
  httpOnly: true,
  secure: true,
  sameSite: "Lax",
  ...overrides,
});

describe("PreviewEngineStorage", () => {
  it("exports cookies, localStorage, and sessionStorage without IndexedDB", async () => {
    const page = {
      url: () => "https://example.test/app",
      context: () => ({
        cookies: async () => [cookie()],
      }),
      evaluate: vi
        .fn()
        .mockResolvedValueOnce({ theme: "dark" })
        .mockResolvedValueOnce({ draft: "1" }),
    } as unknown as Page;

    const snapshot = await exportPreviewEngineStorage(page);
    expect(snapshot.cookies).toEqual([cookie()]);
    expect(snapshot.localStorage["https://example.test"]).toEqual({ theme: "dark" });
    expect(snapshot.sessionStorage).toEqual({ draft: "1" });
    expect(snapshot).not.toHaveProperty("indexedDB");
  });

  it("drops a partitioned cookie the destination cannot keep", async () => {
    const addCookies = vi.fn(async (cookies: Cookie[]) => {
      if (cookies.some((cookie) => "partitionKey" in cookie && cookie.partitionKey)) {
        throw new Error("partition unsupported");
      }
    });
    const page = {
      url: () => "https://example.test/app",
      goto: vi.fn(async () => undefined),
      evaluate: vi.fn(async () => undefined),
      context: () => ({
        clearCookies: vi.fn(async () => undefined),
        addCookies,
      }),
    } as unknown as Page;

    const warnings = await applyPreviewEngineStorage(page, {
      url: "https://example.test/app",
      cookies: [cookie({ partitionKey: "https://example.test" } as Cookie)],
      localStorage: { "https://example.test": { theme: "dark" } },
      sessionStorage: { draft: "1" },
      warnings: [],
    });

    expect(addCookies).toHaveBeenCalled();
    expect(warnings.some((warning) => warning.includes("partitioned cookie"))).toBe(true);
  });
});
