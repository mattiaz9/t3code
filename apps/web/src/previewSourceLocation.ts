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

// A dev server records `http://host/src/File.tsx`. One slash survives path joining, so the
// workspace folder and the origin get concatenated.
function devServerPathname(fileName: string): string | null {
  const normalized = fileName.trim().replace(/^https?:\/(?!\/)/i, (prefix) => `${prefix}/`);
  if (!/^https?:\/\//i.test(normalized)) return null;
  try {
    const pathname = decodeURIComponent(new URL(normalized).pathname);
    return pathname.length > 0 ? pathname : null;
  } catch {
    return null;
  }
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
  value = value.replace(/^webpack:\/\/[^/]*\/(?:\.\/)?/, "");
  value = value.replace(/^turbopack:\/\/\/\[project\]\//, "");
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

const FILESYSTEM_ABSOLUTE =
  /^(?:[A-Za-z]:[\\/]|\/(?:Users|home|private|var|tmp|opt|Volumes|mnt|usr|etc|Applications|System)(?:\/|$))/;

function toWorkspaceRelative(fileName: string, workspaceRoot: string): string | null {
  const served = devServerPathname(fileName);
  const normalized = normalizeSourceFileName(served ?? fileName);
  if (normalized.length === 0 || isLibrarySourcePath(normalized)) return null;
  const direct = workspaceRelativeFilePath(normalized, workspaceRoot);
  if (direct && direct !== ".") return direct;
  // `/src/File.tsx` on a dev server is the project path. A filesystem path that missed the
  // workspace stays closed.
  if (served && !served.startsWith("/@fs/") && !FILESYSTEM_ABSOLUTE.test(served)) {
    return relativeProjectPath(served.replace(/^\/+/, ""));
  }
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
