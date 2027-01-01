/// <reference lib="dom" />
import { expect } from "e2e";

import { test, WEB } from "./t3.ts";

test(
  "The Code view opened while disconnected loads once the connection returns",
  WEB,
  async ({ t3, app, browser, screen }) => {
    const project = await t3.project("demo");
    const thread = await t3.thread({ project, title: "Project work", messages: ["Start"] });
    await browser.addInitScript(() => {
      const sockets = new Set<WebSocket>();
      let offline = false;
      const NativeWebSocket = window.WebSocket;
      window.WebSocket = class extends NativeWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          // Dropping the dev server's own socket would make it reload the page.
          const devServer = String(protocols).startsWith("vite-");
          super(offline && !devServer ? "ws://127.0.0.1:1" : url, protocols);
          if (!devServer) sockets.add(this);
        }
      };
      document.addEventListener("scenario-offline", () => {
        offline = true;
        for (const socket of sockets) socket.close();
      });
      document.addEventListener("scenario-online", () => (offline = false));
    });
    await browser.setViewport({ width: 1400, height: 900 });
    await t3.open(thread);
    const codeTab = browser.locator('[data-workspace-view-tab="code"]');
    const explorer = browser.locator(".monaco-workbench .explorer-folders-view").first();
    // The dev server bundles the editor on its first load and reloads the page, back to Chat.
    await codeTab.tap();
    await explorer.waitFor({ timeout: 12_000 }).catch(async () => {
      await codeTab.tap();
      await explorer.waitFor();
    });
    await browser.reload();
    await t3.open(thread);
    await codeTab.waitFor();

    await browser.evaluate(() => {
      document.dispatchEvent(new Event("scenario-offline"));
      return null;
    });
    await codeTab.tap();
    await screen.getByText(/is not connected\.$/).waitFor();
    await app.screenshot("code-view-disconnected");

    await browser.evaluate(() => {
      document.dispatchEvent(new Event("scenario-online"));
      return null;
    });
    await screen.getByRole("button", "Refresh", { exact: true }).tap();
    await explorer.waitFor();
    await app.screenshot("code-view-recovered");
    await expect(screen.getByText(/is not connected\.$/)).toBeHidden();
  },
);
