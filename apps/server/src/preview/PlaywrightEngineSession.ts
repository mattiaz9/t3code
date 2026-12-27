import * as NodeEvents from "node:events";
import type { CDPSession, Page } from "playwright-core";

type Listener = (...args: Array<unknown>) => void;

interface ScreencastFrame {
  readonly data: string;
  readonly sessionId: number;
  readonly metadata: {
    readonly deviceWidth: number;
    readonly deviceHeight: number;
    readonly pageScaleFactor: number;
    readonly offsetTop: number;
    readonly scrollOffsetX: number;
    readonly scrollOffsetY: number;
    readonly timestamp: number;
  };
}

/**
 * CDP-shaped session for WebKit and Firefox. Playwright owns those engines, so this
 * never opens a Chromium DevTools session.
 */
export function createPlaywrightEngineSession(page: Page): CDPSession {
  const events = new NodeEvents.EventEmitter();
  let screencast: { dispose: () => Promise<void> } | null = null;
  let frameSession = 0;

  const emit = (event: string, payload: unknown) => {
    events.emit(event, payload);
  };

  const send = async (method: string, params: Record<string, unknown> = {}) => {
    switch (method) {
      case "Page.enable":
      case "Page.screencastFrameAck":
      case "Runtime.addBinding":
      case "Emulation.setFocusEmulationEnabled":
        return {};
      case "Page.startScreencast": {
        await screencast?.dispose().catch(() => undefined);
        const quality = typeof params.quality === "number" ? params.quality : 70;
        const width = typeof params.maxWidth === "number" ? params.maxWidth : 1280;
        const height = typeof params.maxHeight === "number" ? params.maxHeight : 800;
        screencast = await page.screencast.start({
          quality,
          size: { width, height },
          onFrame: ({ data, timestamp, viewportWidth, viewportHeight }) => {
            frameSession += 1;
            const frame: ScreencastFrame = {
              data: data.toString("base64"),
              sessionId: frameSession,
              metadata: {
                deviceWidth: viewportWidth,
                deviceHeight: viewportHeight,
                pageScaleFactor: 1,
                offsetTop: 0,
                scrollOffsetX: 0,
                scrollOffsetY: 0,
                timestamp,
              },
            };
            emit("Page.screencastFrame", frame);
          },
        });
        return {};
      }
      case "Page.stopScreencast":
        await screencast?.dispose().catch(() => undefined);
        screencast = null;
        return {};
      case "Page.captureScreenshot": {
        const data = await page.screenshot({ type: "jpeg", quality: 70 });
        return { data: data.toString("base64") };
      }
      case "Page.reload":
        await page.reload({ waitUntil: "domcontentloaded" });
        return {};
      case "Page.stopLoading":
        await page.evaluate("window.stop()").catch(() => undefined);
        return {};
      case "Page.getNavigationHistory": {
        const url = page.url();
        return {
          currentIndex: 0,
          entries: [{ id: 1, url, userTypedURL: url, title: await page.title().catch(() => "") }],
        };
      }
      case "Page.getFrameTree":
        return {
          frameTree: {
            frame: { id: "main", url: page.url(), mimeType: "text/html" },
            childFrames: [],
          },
        };
      case "Page.createIsolatedWorld":
        return { executionContextId: 1 };
      case "Page.getLayoutMetrics": {
        const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
        return {
          cssVisualViewport: {
            clientWidth: viewport.width,
            clientHeight: viewport.height,
            pageX: 0,
            pageY: 0,
            scale: 1,
          },
        };
      }
      case "Runtime.evaluate": {
        const expression = typeof params.expression === "string" ? params.expression : "undefined";
        try {
          const value = await page.evaluate(expression);
          return { result: { type: typeof value, value } };
        } catch (cause) {
          return {
            result: { type: "undefined" },
            exceptionDetails: { text: cause instanceof Error ? cause.message : String(cause) },
          };
        }
      }
      case "Runtime.callFunctionOn": {
        const declaration =
          typeof params.functionDeclaration === "string" ? params.functionDeclaration : "() => {}";
        const value = await page.evaluate(`(${declaration})()`);
        return { result: { type: typeof value, value } };
      }
      case "Runtime.releaseObject":
      case "Runtime.terminateExecution":
        return {};
      case "Input.dispatchMouseEvent": {
        const x = Number(params.x ?? 0);
        const y = Number(params.y ?? 0);
        const type = String(params.type ?? "");
        if (type === "mouseMoved") await page.mouse.move(x, y);
        else if (type === "mousePressed") {
          await page.mouse.move(x, y);
          await page.mouse.down({ button: mouseButton(params.button) });
        } else if (type === "mouseReleased") {
          await page.mouse.move(x, y);
          await page.mouse.up({ button: mouseButton(params.button) });
        } else if (type === "mouseWheel") {
          await page.mouse.move(x, y);
          await page.mouse.wheel(Number(params.deltaX ?? 0), Number(params.deltaY ?? 0));
        }
        return {};
      }
      case "Input.dispatchKeyEvent": {
        const key = String(params.key || params.code || "");
        if (!key) return {};
        if (params.type === "keyUp") await page.keyboard.up(key);
        else await page.keyboard.down(key);
        return {};
      }
      case "Input.insertText":
        if (typeof params.text === "string") await page.keyboard.insertText(params.text);
        return {};
      case "Network.clearBrowserCookies":
        await page.context().clearCookies();
        return {};
      case "Network.clearBrowserCache":
        return {};
      case "Emulation.setDeviceMetricsOverride": {
        const width = Number(params.width ?? 1280);
        const height = Number(params.height ?? 800);
        await page.setViewportSize({ width, height });
        return {};
      }
      default:
        throw new Error(`${method} is not available on a WebKit or Firefox preview tab.`);
    }
  };

  const session = {
    send,
    on(event: string, listener: Listener) {
      events.on(event, listener);
      return session;
    },
    addListener(event: string, listener: Listener) {
      events.on(event, listener);
      return session;
    },
    off(event: string, listener: Listener) {
      events.off(event, listener);
      return session;
    },
    removeListener(event: string, listener: Listener) {
      events.off(event, listener);
      return session;
    },
    once(event: string, listener: Listener) {
      events.once(event, listener);
      return session;
    },
    async detach() {
      await screencast?.dispose().catch(() => undefined);
      screencast = null;
      events.emit("close", session);
    },
  };

  return session as unknown as CDPSession;
}

const mouseButton = (button: unknown): "left" | "right" | "middle" =>
  button === "right" || button === "middle" ? button : "left";
