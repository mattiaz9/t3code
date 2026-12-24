import { getElementContext } from "react-grab/primitives";

import { installPasskeyBridge } from "./PasskeyBridge.ts";
import {
  collectElementSources,
  fiberFromElement,
  reactDebugStacks,
  resolveJsxSites,
} from "./sourceCandidates.ts";
import { createSourceMapResolver } from "./sourceMaps.ts";

export interface PageWorldHost {
  /** Absent when this guest has no passkey bridge. */
  readonly invokePasskey?: Parameters<typeof installPasskeyBridge>[0];
}

/**
 * Runs in the page's own JavaScript world: React's fibers and `navigator.credentials` cannot be
 * reached from the isolated preload. The preload serializes this function into the page, so the
 * bundler inlines its imports (see `pageWorldFunction` in vite.config.ts), and everything it
 * returns is page-controlled data.
 */
export function installPageWorld(host: PageWorldHost) {
  if (host.invokePasskey) installPasskeyBridge(host.invokePasskey);
  // Browsers ignore close() in a tab no script opened; Electron would destroy the guest and its tab.
  window.close = () => {};
  return {
    elementContext: async (element: Element) => {
      const context = await getElementContext(element);
      return {
        selector: context.selector,
        htmlPreview: context.htmlPreview,
        componentName: context.componentName,
        styles: context.styles,
        // Fibers and elements cannot cross back to the preload, so only plain fields are passed.
        stack: context.stack?.map((frame) => ({
          functionName: frame.functionName,
          fileName: frame.fileName,
          lineNumber: frame.lineNumber,
          columnNumber: frame.columnNumber,
        })),
      };
    },
    sourceCandidates: async (element: Element) => {
      // The element's own fiber holds its JSX position; React Grab's is its component.
      let fiber = fiberFromElement(element);
      let stack: Awaited<ReturnType<typeof getElementContext>>["stack"] | null = null;
      try {
        const context = await getElementContext(element);
        fiber ??= context.fiber;
        stack = context.stack;
      } catch {
        // The element's own fiber is still usable when React Grab cannot read it.
      }
      const resolve = createSourceMapResolver();
      const jsxSites = await resolveJsxSites(reactDebugStacks(fiber), resolve);
      const mappedStack = await Promise.all(
        (stack ?? []).map(async (frame) => {
          if (frame.isSymbolicated || !frame.fileName || !frame.lineNumber) return frame;
          const original = await resolve({
            fileName: frame.fileName,
            lineNumber: frame.lineNumber,
            columnNumber: frame.columnNumber ?? null,
          });
          return { ...frame, ...original };
        }),
      );
      return collectElementSources({ element, fiber, jsxSites, stack: mappedStack });
    },
  };
}
