import { describe, expect, it } from "vite-plus/test";

import {
  collectElementSources,
  fiberFromElement,
  parseInspectorPath,
  reactDebugStacks,
  reactFiberSources,
  resolveJsxSites,
} from "./sourceCandidates.ts";
import type { SourcePosition } from "./sourceMaps.ts";

function debugStack(...frames: string[]) {
  return {
    stack: ["Error: react-stack-top-frame", ...frames.map((f) => `    at ${f}`)].join("\n"),
  };
}

const JSX_RUNTIME = "exports.jsxDEV (http://h/node_modules/.vite/deps/react_jsx.js?v=1:250:30)";
const REACT_DOM = "renderWithHooks (http://h/node_modules/.vite/deps/react-dom.js?v=1:9:1)";

describe("reactDebugStacks and resolveJsxSites", () => {
  it("finds the JSX that created the element, then the user JSX around a library element", async () => {
    const app = {
      _debugStack: debugStack(JSX_RUNTIME, "App (http://h/src/App.tsx?t=2:8:5)", REACT_DOM),
      return: null,
    };
    const libraryWrapper = {
      _debugStack: debugStack(JSX_RUNTIME, "Dialog (http://h/node_modules/.vite/deps/ui.js:4:4)"),
      return: app,
    };
    const element = {
      _debugStack: debugStack(JSX_RUNTIME, "Navbar (http://h/src/Navbar.tsx?t=1:42:7)", REACT_DOM),
      return: libraryWrapper,
    };

    const sites = await resolveJsxSites(reactDebugStacks(element), async (position) => position);
    expect(sites).toEqual([
      { fileName: "http://h/src/Navbar.tsx?t=1", lineNumber: 42, columnNumber: 7 },
      { fileName: "http://h/src/App.tsx?t=2", lineNumber: 8, columnNumber: 5 },
    ]);
  });

  it("skips a bundled frame that maps into a dependency", async () => {
    const element = {
      _debugStack: debugStack(
        "jsxDEV (http://h/_next/static/chunks/react_1a.js:3:3)",
        "Card (http://h/_next/static/chunks/src_1b.js:20:4)",
      ),
      return: null,
    };
    const mapped: Record<string, SourcePosition> = {
      "http://h/_next/static/chunks/react_1a.js": {
        fileName: "turbopack:///[project]/node_modules/react/jsx-dev-runtime.js",
        lineNumber: 1,
        columnNumber: 1,
      },
      "http://h/_next/static/chunks/src_1b.js": {
        fileName: "turbopack:///[project]/src/Card.tsx",
        lineNumber: 14,
        columnNumber: 6,
      },
    };

    expect(
      await resolveJsxSites(
        reactDebugStacks(element),
        async (position) => mapped[position.fileName] ?? position,
      ),
    ).toEqual([
      { fileName: "turbopack:///[project]/src/Card.tsx", lineNumber: 14, columnNumber: 6 },
    ]);
  });
});

describe("parseInspectorPath", () => {
  it("reads a file, line, and column", () => {
    expect(parseInspectorPath("src/App.tsx:10:5")).toEqual({
      fileName: "src/App.tsx",
      lineNumber: 10,
      columnNumber: 5,
    });
  });

  it("keeps a Windows drive letter", () => {
    expect(parseInspectorPath("C:\\app\\Button.tsx:4:2")).toEqual({
      fileName: "C:\\app\\Button.tsx",
      lineNumber: 4,
      columnNumber: 2,
    });
  });

  it("drops a trailing inspector index", () => {
    expect(parseInspectorPath("src/App.tsx:10:5:1")?.columnNumber).toBe(5);
  });
});

describe("reactFiberSources", () => {
  it("walks from the element to the component that rendered it", () => {
    const owner = {
      _debugSource: { fileName: "/repo/src/Card.tsx", lineNumber: 12, columnNumber: 4 },
      return: null,
    };
    const library = {
      _debugSource: {
        fileName: "/repo/node_modules/ui/Button.tsx",
        lineNumber: 30,
        columnNumber: 8,
      },
      return: owner,
    };
    const element = {
      _debugSource: {
        fileName: "/repo/node_modules/ui/Button.tsx",
        lineNumber: 40,
        columnNumber: 6,
      },
      return: library,
    };

    expect(reactFiberSources(element).map((source) => source.lineNumber)).toEqual([40, 30, 12]);
  });
});

describe("collectElementSources", () => {
  it("puts exact JSX sites ahead of React Grab's component frames", () => {
    const element = { parentElement: null, getAttribute: () => null };
    expect(
      collectElementSources({
        element,
        fiber: null,
        jsxSites: [{ fileName: "/repo/src/Navbar.tsx", lineNumber: 42, columnNumber: 7 }],
        stack: [{ fileName: "/repo/src/Navbar.tsx", lineNumber: 12, columnNumber: 1 }],
      }).map((source) => source.lineNumber),
    ).toEqual([42, 12]);
  });

  it("prefers the fiber position and then the element's inspector path", () => {
    const element = {
      parentElement: null,
      getAttribute: (name: string) => (name === "data-insp-path" ? "src/App.tsx:3:1" : null),
      __reactFiber$test: {
        _debugSource: { fileName: "/repo/src/App.tsx", lineNumber: 8, columnNumber: 2 },
        return: null,
      },
    };

    expect(fiberFromElement(element)?._debugSource?.lineNumber).toBe(8);
    expect(
      collectElementSources({
        element,
        fiber: fiberFromElement(element),
        stack: [{ fileName: "/repo/src/App.tsx", lineNumber: 8, columnNumber: 2 }],
      }).map((source) => source.fileName),
    ).toEqual(["/repo/src/App.tsx", "src/App.tsx"]);
  });
});
