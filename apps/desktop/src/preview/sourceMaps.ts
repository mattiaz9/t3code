/** A position in a served module or, once resolved, in its original source. Lines and columns are 1-based. */
export interface SourcePosition {
  readonly fileName: string;
  readonly lineNumber: number;
  readonly columnNumber: number | null;
}

/** `[generatedColumn]` or `[generatedColumn, source, sourceLine, sourceColumn]`, all 0-based. */
type Segment = readonly number[];

interface FlatSourceMap {
  readonly sources: readonly string[];
  readonly lines: readonly (readonly Segment[])[];
}

interface SectionedSourceMap {
  readonly sections: readonly {
    readonly line: number;
    readonly column: number;
    readonly map: SourceMap;
  }[];
}

type SourceMap = FlatSourceMap | SectionedSourceMap;

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const SCHEME = /^[A-Za-z][A-Za-z\d+.-]*:/;
const SOURCE_MAPPING_URL = /\/[*/][#@]\s*sourceMappingURL=([^\s'"*]+)/g;
const CALL_FRAME = / \((\S+):(\d+):(\d+)\)$/;
const BARE_FRAME = /^at (\S+):(\d+):(\d+)$/;
const FETCH_TIMEOUT_MS = 4_000;

/** V8 frames (`at Name (url:1:2)` and `at url:1:2`), in stack order. */
export function parseStackPositions(stack: string): SourcePosition[] {
  const positions: SourcePosition[] = [];
  for (const raw of stack.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("at ")) continue;
    const match = CALL_FRAME.exec(line) ?? BARE_FRAME.exec(line);
    if (!match) continue;
    const [, fileName, lineNumber, columnNumber] = match;
    if (!fileName) continue;
    positions.push({
      fileName,
      lineNumber: Number(lineNumber),
      columnNumber: Number(columnNumber),
    });
  }
  return positions;
}

function decodeVlq(text: string): number[] {
  const values: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of text) {
    const digit = BASE64.indexOf(char);
    if (digit === -1) return [];
    value += (digit & 31) * 2 ** shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    values.push(value % 2 === 1 ? -Math.floor(value / 2) : value / 2);
    value = 0;
    shift = 0;
  }
  return values;
}

function decodeMappings(mappings: string): Segment[][] {
  let source = 0;
  let sourceLine = 0;
  let sourceColumn = 0;
  return mappings.split(";").map((line) => {
    let column = 0;
    const segments: Segment[] = [];
    for (const text of line.split(",")) {
      const values = decodeVlq(text);
      if (values.length === 0) continue;
      column += values[0] ?? 0;
      if (values.length < 4) {
        segments.push([column]);
        continue;
      }
      source += values[1] ?? 0;
      sourceLine += values[2] ?? 0;
      sourceColumn += values[3] ?? 0;
      segments.push([column, source, sourceLine, sourceColumn]);
    }
    return segments.sort((left, right) => (left[0] ?? 0) - (right[0] ?? 0));
  });
}

function resolveUrl(value: string, base: string): string {
  if (SCHEME.test(value)) return value;
  try {
    return new URL(value, base).href;
  } catch {
    return value;
  }
}

function readSourceMap(value: unknown, base: string): SourceMap | null {
  if (typeof value !== "object" || value === null) return null;
  const sections: unknown = Reflect.get(value, "sections");
  if (Array.isArray(sections)) {
    return {
      sections: sections.flatMap((section: unknown) => {
        if (typeof section !== "object" || section === null) return [];
        const offset: unknown = Reflect.get(section, "offset");
        const line: unknown = offset && Reflect.get(offset, "line");
        const column: unknown = offset && Reflect.get(offset, "column");
        const map = readSourceMap(Reflect.get(section, "map"), base);
        if (typeof line !== "number" || typeof column !== "number" || !map) return [];
        return [{ line, column, map }];
      }),
    };
  }
  const mappings: unknown = Reflect.get(value, "mappings");
  const sources: unknown = Reflect.get(value, "sources");
  if (typeof mappings !== "string" || !Array.isArray(sources)) return null;
  const sourceRoot: unknown = Reflect.get(value, "sourceRoot");
  const root =
    typeof sourceRoot === "string" && sourceRoot.length > 0
      ? resolveUrl(sourceRoot.endsWith("/") ? sourceRoot : `${sourceRoot}/`, base)
      : base;
  return {
    sources: sources.map((source: unknown) =>
      typeof source === "string" ? resolveUrl(source, root) : "",
    ),
    lines: decodeMappings(mappings),
  };
}

/** Parses a source map; relative sources resolve against the map's own URL, or the module's for an inline map. */
function parseSourceMap(value: unknown, mapUrl: string, moduleUrl: string): SourceMap | null {
  return readSourceMap(value, mapUrl.startsWith("data:") ? moduleUrl : mapUrl);
}

/** The original position of a 1-based generated position, or null when it is unmapped. */
function originalPosition(
  map: SourceMap,
  lineNumber: number,
  columnNumber: number,
): SourcePosition | null {
  const line = lineNumber - 1;
  const column = Math.max(0, columnNumber - 1);
  if ("sections" in map) {
    let section: SectionedSourceMap["sections"][number] | null = null;
    for (const candidate of map.sections) {
      if (candidate.line < line || (candidate.line === line && candidate.column <= column)) {
        section = candidate;
      } else break;
    }
    if (!section) return null;
    const sectionColumn = section.line === line ? column - section.column : column;
    return originalPosition(section.map, line - section.line + 1, sectionColumn + 1);
  }
  let found: Segment | null = null;
  for (const segment of map.lines[line] ?? []) {
    if ((segment[0] ?? 0) > column) break;
    found = segment;
  }
  if (!found || found.length < 4) return null;
  const fileName = map.sources[found[1] ?? -1];
  if (!fileName) return null;
  return {
    fileName,
    lineNumber: (found[2] ?? 0) + 1,
    columnNumber: (found[3] ?? 0) + 1,
  };
}

function sourceMappingUrl(code: string, moduleUrl: string): string | null {
  let reference: string | null = null;
  for (const match of code.matchAll(SOURCE_MAPPING_URL)) reference = match[1] ?? reference;
  if (!reference) return null;
  try {
    return new URL(reference, moduleUrl).href;
  } catch {
    return null;
  }
}

function decodeDataUrl(url: string): string | null {
  const comma = url.indexOf(",");
  if (comma === -1) return null;
  const payload = url.slice(comma + 1);
  try {
    if (!/;base64$/i.test(url.slice(0, comma))) return decodeURIComponent(payload);
    const binary = atob(payload);
    return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

async function fetchText(url: string): Promise<string | null> {
  try {
    // oxlint-disable-next-line effecttsgo/global-fetch -- runs in the previewed page, outside Effect.
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

/**
 * Maps a served position back to its original file. Dev servers inline maps as `data:` URLs,
 * which React Grab does not read, so its frames keep the compiled module's line numbers.
 */
export function createSourceMapResolver(read: (url: string) => Promise<string | null> = fetchText) {
  const maps = new Map<string, Promise<SourceMap | null>>();
  const load = async (moduleUrl: string): Promise<SourceMap | null> => {
    const code = await read(moduleUrl);
    const mapUrl = code ? sourceMappingUrl(code, moduleUrl) : null;
    if (!mapUrl) return null;
    const text = mapUrl.startsWith("data:") ? decodeDataUrl(mapUrl) : await read(mapUrl);
    if (!text) return null;
    try {
      return parseSourceMap(JSON.parse(text), mapUrl, moduleUrl);
    } catch {
      return null;
    }
  };
  return async (position: SourcePosition): Promise<SourcePosition> => {
    if (!/^https?:/i.test(position.fileName)) return position;
    let map = maps.get(position.fileName);
    if (!map) {
      map = load(position.fileName).catch(() => null);
      maps.set(position.fileName, map);
    }
    const loaded = await map;
    const original = loaded
      ? originalPosition(loaded, position.lineNumber, position.columnNumber ?? 1)
      : null;
    return original ?? position;
  };
}
