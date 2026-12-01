import { describe, expect, it } from "vite-plus/test";

import {
  collectElementSources,
  fiberFromElement,
  parseInspectorPath,
  reactFiberSources,
} from "./sourceCandidates.ts";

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
