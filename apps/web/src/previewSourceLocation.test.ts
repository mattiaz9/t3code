import { describe, expect, it } from "vite-plus/test";

import { chooseWorkspaceSource } from "./previewSourceLocation";

const ROOT = "/repo/app";

describe("chooseWorkspaceSource", () => {
  it("uses the element's own position when that file is in the workspace", () => {
    expect(
      chooseWorkspaceSource(
        [
          { fileName: "/repo/app/src/Card.tsx", lineNumber: 22, columnNumber: 6 },
          { fileName: "/repo/app/src/App.tsx", lineNumber: 4, columnNumber: 2 },
        ],
        ROOT,
      ),
    ).toEqual({ relativePath: "src/Card.tsx", line: 22, column: 6 });
  });

  it("skips a library element and keeps the component that rendered it", () => {
    expect(
      chooseWorkspaceSource(
        [
          {
            fileName: "/repo/app/node_modules/ui/Button.tsx",
            lineNumber: 40,
            columnNumber: 8,
          },
          { fileName: "/repo/app/src/Card.tsx?t=1", lineNumber: 12, columnNumber: 4 },
        ],
        ROOT,
      ),
    ).toEqual({ relativePath: "src/Card.tsx", line: 12, column: 4 });
  });

  it("accepts a file URL and a project-relative path", () => {
    expect(
      chooseWorkspaceSource(
        [{ fileName: "file:///repo/app/src/App.tsx", lineNumber: 3, columnNumber: null }],
        ROOT,
      )?.relativePath,
    ).toBe("src/App.tsx");
    expect(
      chooseWorkspaceSource([{ fileName: "src/App.tsx", lineNumber: 3, columnNumber: 1 }], ROOT),
    ).toEqual({ relativePath: "src/App.tsx", line: 3, column: 1 });
  });

  it("drops a dev server origin and keeps the project path", () => {
    expect(
      chooseWorkspaceSource(
        [
          {
            fileName: "http://domainbase.localhost/src/components/layout/www-navbar.tsx",
            lineNumber: 10,
            columnNumber: 2,
          },
        ],
        ROOT,
      ),
    ).toEqual({
      relativePath: "src/components/layout/www-navbar.tsx",
      line: 10,
      column: 2,
    });
    expect(
      chooseWorkspaceSource(
        [{ fileName: "https://localhost:5173/src/App.tsx?t=1", lineNumber: 4, columnNumber: null }],
        ROOT,
      )?.relativePath,
    ).toBe("src/App.tsx");
  });

  it("reads Next.js webpack and Turbopack source names", () => {
    for (const fileName of [
      "webpack://_N_E/./src/App.tsx",
      "webpack:///./src/App.tsx",
      "turbopack:///[project]/src/App.tsx",
    ]) {
      expect(
        chooseWorkspaceSource([{ fileName, lineNumber: 5, columnNumber: 3 }], ROOT)?.relativePath,
      ).toBe("src/App.tsx");
    }
  });

  it("returns nothing for a source outside the workspace", () => {
    expect(
      chooseWorkspaceSource(
        [{ fileName: "/other/src/App.tsx", lineNumber: 1, columnNumber: 1 }],
        ROOT,
      ),
    ).toBeNull();
  });
});
