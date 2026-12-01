import { describe, expect, it } from "vite-plus/test";

import { createSourceMapResolver, parseStackPositions } from "./sourceMaps.ts";

// Generated line 3: column 4 maps to source line 10, column 2; column 20 to line 10, column 12.
const MAPPINGS = "AAAA;;IASE,gBAAU";

function inlineModule(map: object): string {
  const encoded = btoa(JSON.stringify(map));
  return `import "x";\n\nexport {};\n//# sourceMappingURL=data:application/json;base64,${encoded}\n`;
}

describe("parseStackPositions", () => {
  it("reads named, anonymous, and parenthesized-path frames", () => {
    const stack = [
      "Error: react-stack-top-frame",
      "    at exports.jsxDEV (http://h/node_modules/.vite/deps/react.js?v=1:250:30)",
      "    at http://h/src/App.tsx:4:2",
      "    at Page (webpack-internal:///(app-pages-browser)/./src/Page.tsx:12:9)",
    ].join("\n");
    expect(parseStackPositions(stack)).toEqual([
      {
        fileName: "http://h/node_modules/.vite/deps/react.js?v=1",
        lineNumber: 250,
        columnNumber: 30,
      },
      { fileName: "http://h/src/App.tsx", lineNumber: 4, columnNumber: 2 },
      {
        fileName: "webpack-internal:///(app-pages-browser)/./src/Page.tsx",
        lineNumber: 12,
        columnNumber: 9,
      },
    ]);
  });
});

describe("createSourceMapResolver", () => {
  it("maps a dev server position through an inline map to the original line and column", async () => {
    const moduleUrl = "http://domainbase.localhost/src/components/layout/www-navbar.tsx?t=1";
    const reads: string[] = [];
    const resolve = createSourceMapResolver(async (url) => {
      reads.push(url);
      return inlineModule({ version: 3, sources: ["www-navbar.tsx"], mappings: MAPPINGS });
    });
    const fileName = "http://domainbase.localhost/src/components/layout/www-navbar.tsx";

    expect(await resolve({ fileName: moduleUrl, lineNumber: 3, columnNumber: 7 })).toEqual({
      fileName,
      lineNumber: 10,
      columnNumber: 3,
    });
    expect(await resolve({ fileName: moduleUrl, lineNumber: 3, columnNumber: 21 })).toEqual({
      fileName,
      lineNumber: 10,
      columnNumber: 13,
    });
    expect(reads).toEqual([moduleUrl]);
  });

  it("follows a linked, sectioned map and resolves sources against the map", async () => {
    const files: Record<string, string> = {
      "http://h/assets/app.js": "code\n//# sourceMappingURL=app.js.map",
      "http://h/assets/app.js.map": JSON.stringify({
        version: 3,
        sections: [
          {
            offset: { line: 2, column: 0 },
            map: { version: 3, sources: ["../src/b.tsx"], mappings: MAPPINGS },
          },
        ],
      }),
    };
    const resolve = createSourceMapResolver(async (url) => files[url] ?? null);

    expect(
      await resolve({ fileName: "http://h/assets/app.js", lineNumber: 5, columnNumber: 5 }),
    ).toEqual({ fileName: "http://h/src/b.tsx", lineNumber: 10, columnNumber: 3 });
  });

  it("keeps the served position when the module has no map", async () => {
    const position = { fileName: "http://h/src/App.tsx", lineNumber: 4, columnNumber: 2 };
    const resolve = createSourceMapResolver(async () => "export {};");
    expect(await resolve(position)).toEqual(position);
  });
});
