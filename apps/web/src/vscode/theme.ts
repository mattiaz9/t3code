import type { ThemeAppearance } from "~/themePalette";
import { getAppliedThemeSyntax } from "~/themePalette";

const CHROME_COLORS = {
  "editor.background": "--background",
  "editor.foreground": "--code-foreground",
  "editor.lineHighlightBackground": "--vscode-code-line-highlight",
  "editorGutter.background": "--background",
  "editorLineNumber.foreground": "--muted-foreground",
  "editorCursor.foreground": "--code-foreground",
  "editorGroupHeader.tabsBackground": "--background",
  "editorGroupHeader.tabsBorder": "--border",
  "editorGroupHeader.border": "--border",
  "tab.activeBackground": "--input",
  "tab.activeForeground": "--foreground",
  "tab.inactiveBackground": "--background",
  "tab.inactiveForeground": "--muted-foreground",
  "tab.hoverBackground": "--input",
  "tab.border": "--background",
  "tab.activeBorder": "--background",
  "tab.activeBorderTop": "--background",
  "tab.unfocusedActiveBorder": "--background",
  "tab.unfocusedActiveBorderTop": "--background",
  "sideBar.background": "--background",
  "sideBar.foreground": "--sidebar-foreground",
  "sideBar.border": "--sidebar-border",
  "sideBarTitle.foreground": "--sidebar-foreground",
  "sideBarSectionHeader.background": "--background",
  "activityBar.background": "--background",
  "activityBar.foreground": "--sidebar-foreground",
  "activityBar.inactiveForeground": "--sidebar-muted-foreground",
  "activityBar.border": "--sidebar-border",
  "statusBar.background": "--background",
  "statusBar.foreground": "--toolbar-foreground",
  "statusBar.border": "--border",
  "panel.background": "--background",
  "panel.border": "--border",
  "titleBar.activeBackground": "--background",
  "titleBar.activeForeground": "--foreground",
  foreground: "--foreground",
  focusBorder: "--ring",
  "input.background": "--input",
  "input.foreground": "--foreground",
  "input.border": "--border",
  "input.placeholderForeground": "--muted-foreground",
  "dropdown.background": "--popover",
  "dropdown.foreground": "--foreground",
  "dropdown.border": "--border",
  "list.hoverBackground": "--sidebar-row-hover",
  "list.hoverForeground": "--sidebar-foreground",
  "list.activeSelectionBackground": "--sidebar-row-active",
  "list.activeSelectionForeground": "--sidebar-foreground",
  "list.inactiveSelectionBackground": "--sidebar-row-active",
  "list.inactiveSelectionForeground": "--sidebar-foreground",
  "list.focusBackground": "--sidebar-row-active",
  "list.focusForeground": "--sidebar-foreground",
  "editorWidget.background": "--popover",
  "editorWidget.foreground": "--foreground",
  "editorWidget.border": "--border",
  "quickInput.background": "--popover",
  "quickInput.foreground": "--foreground",
  "breadcrumb.background": "--background",
  "breadcrumb.foreground": "--muted-foreground",
} as const;

const TOKEN_SCOPES: Record<string, string> = {
  comment: "comment",
  keyword: "keyword",
  string: "string",
  number: "constant.numeric",
  function: "entity.name.function",
  type: "entity.name.type",
  variable: "variable",
  operator: "keyword.operator",
  punctuation: "punctuation",
  constant: "constant",
  tag: "entity.name.tag",
  attribute: "entity.other.attribute-name",
  property: "variable.other.property",
};

export function readT3ChromeColors(): Record<string, string> {
  const backdrop = cssColorToHex(resolveRawCssColor("--background") || "#000000", "#000000");
  const colors: Record<string, string> = {};
  for (const [token, variable] of Object.entries(CHROME_COLORS)) {
    const value = resolveRawCssColor(variable);
    if (value) colors[token] = cssColorToHex(value, backdrop);
  }
  colors["editor.lineHighlightBorder"] = "#00000000";
  return colors;
}

function readT3TokenColors(appearance: ThemeAppearance): Array<{
  scope: string | string[];
  settings: { foreground?: string; fontStyle?: string };
}> {
  const syntax = getAppliedThemeSyntax(appearance);
  if (!syntax) return [];
  const rules: Array<{
    scope: string | string[];
    settings: { foreground?: string; fontStyle?: string };
  }> = [];
  for (const [name, value] of Object.entries(syntax)) {
    if (!value.color) continue;
    const scope = TOKEN_SCOPES[name] ?? name;
    rules.push({
      scope,
      settings: {
        foreground: cssColorToHex(value.color),
        ...(value.font_style === "italic" ? { fontStyle: "italic" } : {}),
      },
    });
  }
  return rules;
}

export function readCodeEditorTokenColors(appearance: ThemeAppearance): Array<{
  scope: string | string[];
  settings: { foreground?: string; fontStyle?: string };
}> {
  return readT3TokenColors(appearance);
}

function resolveRawCssColor(variable: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${variable})`;
  const host = document.querySelector("[data-vscode-host]") ?? document.documentElement;
  host.appendChild(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  if (!value || value === "rgba(0, 0, 0, 0)") return "";
  return value;
}

function cssColorToHex(color: string, backdrop = "#000000"): string {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return color;
  context.fillStyle = backdrop;
  context.fillRect(0, 0, 1, 1);
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const pixel = context.getImageData(0, 0, 1, 1).data;
  const r = pixel[0] ?? 0;
  const g = pixel[1] ?? 0;
  const b = pixel[2] ?? 0;
  const a = pixel[3] ?? 0;
  if (a === 0) return "";
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
