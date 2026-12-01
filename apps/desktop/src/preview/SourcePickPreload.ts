import { ipcRenderer } from "electron";

import { pickElementAtPoint } from "./PickTarget.ts";
import { pageWorld } from "./PageWorldBridge.ts";
import {
  CANCEL_PICK_CHANNEL,
  SOURCE_LOCATED_CHANNEL,
  START_SOURCE_PICK_CHANNEL,
} from "./GuestProtocol.ts";
import { type SourceCandidate } from "./sourceCandidates.ts";

const OVERLAY_ATTRIBUTE = "data-t3code-source-pick";
const MAX_SOURCES = 40;

interface SourcePickSession {
  readonly teardown: (notifyMain: boolean) => void;
}

let activeSourcePick: SourcePickSession | null = null;

function isOverlayNode(node: EventTarget | null): boolean {
  return node instanceof Element && node.closest(`[${OVERLAY_ATTRIBUTE}]`) !== null;
}

function describeElement(element: Element): string {
  const id = element.id ? `#${element.id}` : "";
  return `${element.tagName.toLowerCase()}${id}`;
}

function readCandidate(value: unknown): SourceCandidate | null {
  if (typeof value !== "object" || value === null) return null;
  const fileName = Reflect.get(value, "fileName");
  const lineNumber = Reflect.get(value, "lineNumber");
  const columnNumber = Reflect.get(value, "columnNumber");
  if (typeof fileName !== "string" || fileName.length === 0 || fileName.length > 4096) return null;
  if (typeof lineNumber !== "number" || !Number.isInteger(lineNumber) || lineNumber < 1)
    return null;
  const column =
    typeof columnNumber === "number" && Number.isInteger(columnNumber) && columnNumber > 0
      ? columnNumber
      : null;
  return { fileName, lineNumber, columnNumber: column };
}

async function readSources(element: Element): Promise<SourceCandidate[]> {
  try {
    const value: unknown = await pageWorld.sourceCandidates(element);
    if (!Array.isArray(value)) return [];
    const sources: SourceCandidate[] = [];
    for (const entry of value) {
      const source = readCandidate(entry);
      if (!source) continue;
      sources.push(source);
      if (sources.length >= MAX_SOURCES) break;
    }
    return sources;
  } catch {
    return [];
  }
}

function startSourcePick(): void {
  activeSourcePick?.teardown(false);
  let finished = false;
  let pending = false;
  let hovered: Element | null = null;
  let generation = 0;
  const host = document.createElement("div");
  host.setAttribute(OVERLAY_ATTRIBUTE, "");
  host.style.cssText =
    "position:fixed;inset:0;z-index:2147483646;pointer-events:none;cursor:crosshair";
  const outline = document.createElement("div");
  outline.setAttribute(OVERLAY_ATTRIBUTE, "");
  outline.style.cssText =
    "position:fixed;display:none;box-sizing:border-box;border:2px solid #3b82f6;background:rgba(59,130,246,0.12);pointer-events:none";
  const label = document.createElement("div");
  label.setAttribute(OVERLAY_ATTRIBUTE, "");
  label.style.cssText =
    "position:fixed;display:none;max-width:280px;overflow:hidden;padding:2px 6px;border-radius:6px;background:#3b82f6;color:white;font:600 12px sans-serif;white-space:nowrap;text-overflow:ellipsis;pointer-events:none";
  host.append(outline, label);
  document.documentElement.appendChild(host);
  const previousCursor = document.documentElement.style.cursor;
  document.documentElement.style.cursor = "crosshair";

  const paint = (element: Element | null) => {
    hovered = element;
    if (!element?.isConnected) {
      outline.style.display = "none";
      label.style.display = "none";
      return;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      outline.style.display = "none";
      label.style.display = "none";
      return;
    }
    outline.style.display = "block";
    outline.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
    outline.style.width = `${rect.width}px`;
    outline.style.height = `${rect.height}px`;
    label.style.display = "block";
    label.textContent = describeElement(element);
    label.style.transform = `translate(${Math.max(4, rect.x)}px, ${Math.max(4, rect.y - 22)}px)`;
  };

  const teardown = (notifyMain: boolean) => {
    if (finished) return;
    finished = true;
    generation += 1;
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("keydown", onKeyDown, true);
    ipcRenderer.off(CANCEL_PICK_CHANNEL, onCancel);
    host.remove();
    document.documentElement.style.cursor = previousCursor;
    if (activeSourcePick?.teardown === teardown) activeSourcePick = null;
    if (notifyMain) ipcRenderer.send(SOURCE_LOCATED_CHANNEL, null);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!event.isTrusted || finished) return;
    const target = pickElementAtPoint(document, event.clientX, event.clientY, isOverlayNode);
    paint(target);
  };

  const choose = (event: Event) => {
    if (!event.isTrusted || finished || pending) return;
    event.preventDefault();
    event.stopPropagation();
    const element = hovered;
    if (!element) return;
    pending = true;
    const token = generation;
    paint(null);
    void readSources(element).then((sources) => {
      if (finished || token !== generation) return;
      teardown(false);
      ipcRenderer.send(SOURCE_LOCATED_CHANNEL, { sources });
    });
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    choose(event);
  };
  const onClick = (event: MouseEvent) => {
    if (!event.isTrusted || finished) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    teardown(true);
  };
  const onCancel = () => teardown(false);

  window.addEventListener("pointermove", onPointerMove, true);
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("click", onClick, true);
  window.addEventListener("keydown", onKeyDown, true);
  ipcRenderer.on(CANCEL_PICK_CHANNEL, onCancel);
  activeSourcePick = { teardown };
}

ipcRenderer.on(START_SOURCE_PICK_CHANNEL, () => {
  startSourcePick();
});
ipcRenderer.on(CANCEL_PICK_CHANNEL, () => {
  activeSourcePick?.teardown(false);
});
