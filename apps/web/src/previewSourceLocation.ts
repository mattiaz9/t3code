import { isAbsolutePath, workspaceRelativeFilePath } from "@t3tools/shared/path";

export interface ElementSourceCandidate {
  readonly fileName: string;
  readonly lineNumber: number;
  readonly columnNumber: number | null;
}

export interface WorkspaceSourceLocation {
  readonly relativePath: string;
  readonly line: number;
  readonly column: number | null;
}

const LIBRARY_SOURCE =
  /(?:^|[/\\])node_modules(?:[/\\]|$)|[/\\]\.vite[/\\]deps|[/\\]\.next[/\\]|webpack-internal:|webpack:\/\/|rsc:\/\/|about:\/\/React\//;

function isLibrarySourcePath(fileName: string): boolean {
  return fileName.includes("\0") || LIBRARY_SOURCE.test(fileName);
}

function normalizeSourceFileName(fileName: string): string {
  let value = fileName.trim();
  const query = value.search(/[?#]/);
  if (query !== -1) value = value.slice(0, query);
  if (value.startsWith("file:")) {
    try {
      const url = new URL(value);
      value = decodeURIComponent(url.pathname);
    } catch {
      // Keep the raw path when the URL cannot be parsed.
    }
  }
  value = value.replace(/^webpack-internal:\/\/\/(?:\.\/)?/, "");
  value = value.replace(/^webpack:\/\/(?:\.\/)?/, "");
  value = value.replace(/^\/@fs\//, "/");
  if (/^\/[A-Za-z]:\//.test(value)) value = value.slice(1);
  return value;
}

function relativeProjectPath(fileName: string): string | null {
  const normalized = fileName.replaceAll("\\", "/").replace(/^\.\//, "");
  if (normalized.length === 0 || isAbsolutePath(normalized)) return null;
  if (normalized.split("/").includes("..")) return null;
  return normalized.replace(/^\/+/, "");
}

function toWorkspaceRelative(fileName: string, workspaceRoot: string): string | null {
  const normalized = normalizeSourceFileName(fileName);
  if (normalized.length === 0 || isLibrarySourcePath(normalized)) return null;
  const direct = workspaceRelativeFilePath(normalized, workspaceRoot);
  if (direct && direct !== ".") return direct;
  return relativeProjectPath(normalized);
}

/** The closest candidate whose file lives in the thread's folder. Library frames are skipped. */
export function chooseWorkspaceSource(
  candidates: readonly ElementSourceCandidate[],
  workspaceRoot: string,
): WorkspaceSourceLocation | null {
  for (const candidate of candidates) {
    if (!Number.isInteger(candidate.lineNumber) || candidate.lineNumber < 1) continue;
    const relativePath = toWorkspaceRelative(candidate.fileName, workspaceRoot);
    if (!relativePath) continue;
    const column =
      candidate.columnNumber != null &&
      Number.isInteger(candidate.columnNumber) &&
      candidate.columnNumber > 0
        ? candidate.columnNumber
        : null;
    return { relativePath, line: candidate.lineNumber, column };
  }
  return null;
}
