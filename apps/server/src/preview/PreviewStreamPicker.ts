import type {
  ElementSourcePickResult,
  PreviewAnnotationSubmissionResult,
} from "@t3tools/contracts/ipc";
import type { Page } from "playwright-core";

const PICK_BINDING = "__t3PreviewPick";

const pickerScript = (mode: "annotate" | "locate") => `(() => {
  const mode = ${JSON.stringify(mode)};
  const existing = window.__t3PreviewPickCancel;
  if (typeof existing === "function") existing();
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.setAttribute("data-t3code-stream-pick", "");
    overlay.style.cssText = "position:fixed;inset:0;z-index:2147483646;cursor:crosshair";
    const outline = document.createElement("div");
    outline.style.cssText = "position:fixed;display:none;box-sizing:border-box;border:2px solid #3b82f6;background:rgba(59,130,246,.12);pointer-events:none";
    overlay.append(outline);
    document.documentElement.append(overlay);
    let hovered = null;
    const paint = (element) => {
      hovered = element;
      if (!element) { outline.style.display = "none"; return; }
      const rect = element.getBoundingClientRect();
      outline.style.display = "block";
      outline.style.transform = "translate(" + rect.x + "px," + rect.y + "px)";
      outline.style.width = rect.width + "px";
      outline.style.height = rect.height + "px";
    };
    const finish = (value) => {
      overlay.remove();
      window.removeEventListener("keydown", onKey, true);
      window.__t3PreviewPickCancel = undefined;
      resolve(value);
    };
    window.__t3PreviewPickCancel = () => finish(null);
    const onKey = (event) => {
      if (event.key === "Escape") { event.preventDefault(); finish(null); }
    };
    overlay.addEventListener("pointermove", (event) => {
      overlay.style.pointerEvents = "none";
      const element = document.elementFromPoint(event.clientX, event.clientY);
      overlay.style.pointerEvents = "auto";
      paint(element && element !== overlay && !overlay.contains(element) ? element : null);
    });
    overlay.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const element = hovered;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const sources = [];
      const fiberKey = Object.keys(element).find((key) => key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$"));
      let fiber = fiberKey ? element[fiberKey] : null;
      while (fiber && sources.length < 40) {
        const source = fiber._debugSource;
        if (source && source.fileName) {
          sources.push({
            fileName: String(source.fileName),
            lineNumber: Number(source.lineNumber) || 1,
            columnNumber: source.columnNumber ? Number(source.columnNumber) : null,
          });
        }
        fiber = fiber.return;
      }
      if (mode === "locate") {
        finish({ sources });
        return;
      }
      overlay.remove();
      const editor = document.createElement("form");
      editor.setAttribute("data-t3code-stream-pick", "");
      editor.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483646;display:flex;gap:8px;padding:8px;background:#111;color:#fff;border-radius:8px";
      const comment = document.createElement("textarea");
      comment.rows = 2;
      const attach = document.createElement("button");
      attach.type = "submit";
      attach.textContent = "Attach";
      editor.append(comment, attach);
      document.documentElement.append(editor);
      comment.focus();
      editor.addEventListener("submit", (submitEvent) => {
        submitEvent.preventDefault();
        editor.remove();
        finish({
          annotation: {
            id: "annotation-" + Date.now(),
            pageUrl: location.href,
            pageTitle: document.title || null,
            comment: comment.value.trim(),
            elements: [{
              id: "element-1",
              rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
              element: {
                pageUrl: location.href,
                pageTitle: document.title || null,
                tagName: element.tagName.toLowerCase(),
                selector: element.id ? "#" + element.id : element.tagName.toLowerCase(),
                htmlPreview: element.outerHTML.slice(0, 2000),
                componentName: null,
                source: sources[0] ? { functionName: null, fileName: sources[0].fileName, lineNumber: sources[0].lineNumber, columnNumber: sources[0].columnNumber } : null,
                stack: sources.map((source) => ({ functionName: null, fileName: source.fileName, lineNumber: source.lineNumber, columnNumber: source.columnNumber })),
                styles: "",
                pickedAt: new Date().toISOString(),
              },
            }],
            regions: [],
            strokes: [],
            styleChanges: [],
            screenshot: null,
            createdAt: new Date().toISOString(),
          },
          submission: "attach",
        });
      });
      return;
    });
    window.addEventListener("keydown", onKey, true);
  });
})()`;

export async function pickStreamedElement(
  page: Page,
): Promise<PreviewAnnotationSubmissionResult | null> {
  const result = await page.evaluate(pickerScript("annotate"));
  if (result === null || typeof result !== "object") return null;
  return result as PreviewAnnotationSubmissionResult;
}

export async function locateStreamedElement(page: Page): Promise<ElementSourcePickResult | null> {
  const result = await page.evaluate(pickerScript("locate"));
  if (result === null || typeof result !== "object") return null;
  return result as ElementSourcePickResult;
}

export async function cancelStreamedPick(page: Page): Promise<void> {
  await page
    .evaluate(
      "typeof window.__t3PreviewPickCancel === 'function' && window.__t3PreviewPickCancel()",
    )
    .catch(() => undefined);
}

export const previewStreamPickBinding = PICK_BINDING;
