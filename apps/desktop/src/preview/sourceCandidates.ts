export interface SourceCandidate {
  readonly fileName: string;
  readonly lineNumber: number;
  readonly columnNumber: number | null;
}

interface DebugSource {
  readonly fileName?: unknown;
  readonly lineNumber?: unknown;
  readonly columnNumber?: unknown;
}

interface FiberLike {
  readonly _debugSource?: DebugSource | null;
  readonly return?: FiberLike | null;
}

interface StackLike {
  readonly fileName?: unknown;
  readonly lineNumber?: unknown;
  readonly columnNumber?: unknown;
}

interface SourceElement {
  readonly parentElement: SourceElement | null;
  getAttribute(name: string): string | null;
}

const INSPECTOR_ATTRIBUTES = [
  "data-insp-path",
  "data-inspector",
  "data-locator",
  "data-v-inspector",
  "data-source-loc",
] as const;

const MAX_FIBER_WALK = 80;
const MAX_ANCESTORS = 50;

function readField(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  return Reflect.get(value, key);
}

function candidate(
  fileName: unknown,
  lineNumber: unknown,
  columnNumber: unknown,
): SourceCandidate | null {
  if (typeof fileName !== "string") return null;
  const trimmed = fileName.trim();
  if (trimmed.length === 0) return null;
  if (typeof lineNumber !== "number" || !Number.isInteger(lineNumber) || lineNumber < 1)
    return null;
  const column =
    typeof columnNumber === "number" && Number.isInteger(columnNumber) && columnNumber > 0
      ? columnNumber
      : null;
  return { fileName: trimmed, lineNumber, columnNumber: column };
}

/** `src/App.tsx:10:5`, `src/App.tsx:10:5:1`, and `C:\\App.tsx:10:5`. */
export function parseInspectorPath(value: string): SourceCandidate | null {
  const parts = value.trim().split(":");
  const numbers: number[] = [];
  while (parts.length > 1 && numbers.length < 3 && /^\d+$/.test(parts[parts.length - 1] ?? "")) {
    numbers.unshift(Number(parts.pop()));
  }
  const fileName = parts.join(":");
  const lineNumber = numbers[0];
  if (!fileName || lineNumber === undefined || lineNumber < 1) return null;
  const column = numbers[1];
  return {
    fileName,
    lineNumber,
    columnNumber: column !== undefined && column > 0 ? column : null,
  };
}

export function reactFiberSources(fiber: FiberLike | null | undefined): SourceCandidate[] {
  const sources: SourceCandidate[] = [];
  const seen = new Set<FiberLike>();
  let current = fiber ?? null;
  while (current && !seen.has(current) && sources.length < MAX_FIBER_WALK) {
    seen.add(current);
    const source = current._debugSource;
    const next = source ? candidate(source.fileName, source.lineNumber, source.columnNumber) : null;
    if (next) sources.push(next);
    current = current.return ?? null;
  }
  return sources;
}

export function fiberFromElement(element: object): FiberLike | null {
  for (const name of Object.getOwnPropertyNames(element)) {
    if (!name.startsWith("__reactFiber$") && !name.startsWith("__reactInternalInstance$")) continue;
    const value = Reflect.get(element, name);
    if (typeof value === "object" && value !== null) return value as FiberLike;
  }
  return null;
}

function pushUnique(sources: SourceCandidate[], next: SourceCandidate | null): void {
  if (!next) return;
  const duplicate = sources.some(
    (source) =>
      source.fileName === next.fileName &&
      source.lineNumber === next.lineNumber &&
      source.columnNumber === next.columnNumber,
  );
  if (!duplicate) sources.push(next);
}

function inspectorSources(element: SourceElement): SourceCandidate[] {
  const sources: SourceCandidate[] = [];
  let current: SourceElement | null = element;
  for (let depth = 0; current && depth < MAX_ANCESTORS; depth += 1) {
    for (const name of INSPECTOR_ATTRIBUTES) {
      const value = current.getAttribute(name);
      if (value) pushUnique(sources, parseInspectorPath(value));
    }
    const svelte = readField(current, "__svelte_meta");
    const loc = readField(svelte, "loc");
    pushUnique(
      sources,
      candidate(readField(loc, "file"), readField(loc, "line"), readField(loc, "column")),
    );
    current = current.parentElement;
  }
  return sources;
}

function vueSources(element: object): SourceCandidate[] {
  const sources: SourceCandidate[] = [];
  const seen = new Set<object>();
  let current: unknown = readField(element, "__vueParentComponent");
  while (
    typeof current === "object" &&
    current !== null &&
    !seen.has(current) &&
    sources.length < 20
  ) {
    seen.add(current);
    const type = readField(current, "type");
    pushUnique(sources, candidate(readField(type, "__file"), 1, null));
    current = readField(current, "parent");
  }
  return sources;
}

/**
 * Closest source first. A host component's `_debugSource` is the JSX line of that element.
 * Library frames stay in the list so the caller can skip them and keep the nearest project file.
 */
export function collectElementSources(input: {
  readonly element: object & SourceElement;
  readonly fiber: FiberLike | null;
  readonly stack?: readonly StackLike[] | null;
}): SourceCandidate[] {
  const sources: SourceCandidate[] = [];
  for (const source of reactFiberSources(input.fiber)) pushUnique(sources, source);
  for (const frame of input.stack ?? []) {
    pushUnique(sources, candidate(frame.fileName, frame.lineNumber, frame.columnNumber));
  }
  for (const source of inspectorSources(input.element)) pushUnique(sources, source);
  for (const source of vueSources(input.element)) pushUnique(sources, source);
  return sources;
}
