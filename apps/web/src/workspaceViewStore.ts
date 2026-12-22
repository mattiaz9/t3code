import { create } from "zustand";

const WORKSPACE_VIEWS = ["chat", "browser", "code"] as const;
export type WorkspaceView = (typeof WORKSPACE_VIEWS)[number];

/** The next or previous header view. Code is skipped when the thread has no workspace. */
export function nextWorkspaceView(
  current: WorkspaceView,
  direction: 1 | -1,
  codeAvailable: boolean,
): WorkspaceView {
  const views: readonly WorkspaceView[] = codeAvailable ? WORKSPACE_VIEWS : ["chat", "browser"];
  const index = views.indexOf(current);
  if (index === -1) return direction === 1 ? views[0]! : views[views.length - 1]!;
  return views[(index + direction + views.length) % views.length]!;
}

export function isWorkspaceView(value: unknown): value is WorkspaceView {
  return WORKSPACE_VIEWS.includes(value as WorkspaceView);
}

/** The file or folder the code view shows; `null` is the workspace root. */
export interface CodeViewLocation {
  readonly relativePath: string | null;
  readonly folderTrail?: string;
  readonly revealLine?: number | null;
  readonly revealColumn?: number | null;
  readonly revealRequestId?: number;
}

export interface CodeViewPosition {
  readonly line?: number | null;
  readonly column?: number | null;
}

const ROOT_CODE_VIEW_LOCATION: CodeViewLocation = { relativePath: null };

interface WorkspaceViewStoreState {
  readonly viewByThreadKey: Readonly<Record<string, WorkspaceView>>;
  readonly codeOpenedByThreadKey: Readonly<Record<string, true>>;
  readonly codeLocationByThreadKey: Readonly<Record<string, CodeViewLocation>>;
  readonly setView: (threadKey: string, view: WorkspaceView) => void;
  readonly openCodeFile: (
    threadKey: string,
    relativePath: string,
    position?: CodeViewPosition,
  ) => void;
  readonly navigateCodeFolder: (
    threadKey: string,
    relativePath: string,
    folderTrail: string,
  ) => void;
}

export const useWorkspaceViewStore = create<WorkspaceViewStoreState>()((set) => ({
  viewByThreadKey: {},
  codeOpenedByThreadKey: {},
  codeLocationByThreadKey: {},
  setView: (threadKey, view) =>
    set((state) => {
      const sameView = (state.viewByThreadKey[threadKey] ?? "chat") === view;
      const alreadyOpened = view !== "code" || state.codeOpenedByThreadKey[threadKey] === true;
      if (sameView && alreadyOpened) return state;
      return {
        ...(sameView ? {} : { viewByThreadKey: { ...state.viewByThreadKey, [threadKey]: view } }),
        ...(view === "code" && !alreadyOpened
          ? {
              codeOpenedByThreadKey: { ...state.codeOpenedByThreadKey, [threadKey]: true as const },
            }
          : {}),
      };
    }),
  openCodeFile: (threadKey, relativePath, position) =>
    set((state) => {
      const line =
        position?.line != null && Number.isFinite(position.line) && position.line > 0
          ? Math.trunc(position.line)
          : null;
      const column =
        line !== null &&
        position?.column != null &&
        Number.isFinite(position.column) &&
        position.column > 0
          ? Math.trunc(position.column)
          : null;
      const current = state.codeLocationByThreadKey[threadKey];
      return {
        ...(state.viewByThreadKey[threadKey] === "code"
          ? {}
          : { viewByThreadKey: { ...state.viewByThreadKey, [threadKey]: "code" as const } }),
        ...(state.codeOpenedByThreadKey[threadKey] === true
          ? {}
          : {
              codeOpenedByThreadKey: { ...state.codeOpenedByThreadKey, [threadKey]: true as const },
            }),
        codeLocationByThreadKey: {
          ...state.codeLocationByThreadKey,
          [threadKey]: {
            relativePath,
            revealRequestId: (current?.revealRequestId ?? 0) + 1,
            ...(line === null
              ? {}
              : {
                  revealLine: line,
                  revealColumn: column,
                }),
          },
        },
      };
    }),
  navigateCodeFolder: (threadKey, relativePath, folderTrail) =>
    set((state) => ({
      codeLocationByThreadKey: {
        ...state.codeLocationByThreadKey,
        [threadKey]: {
          relativePath: relativePath === "" ? null : relativePath,
          ...(folderTrail === relativePath ? {} : { folderTrail }),
        },
      },
    })),
}));

export function selectWorkspaceView(
  viewByThreadKey: WorkspaceViewStoreState["viewByThreadKey"],
  threadKey: string | null,
): WorkspaceView {
  return threadKey === null ? "chat" : (viewByThreadKey[threadKey] ?? "chat");
}

export function selectCodeViewLocation(
  codeLocationByThreadKey: WorkspaceViewStoreState["codeLocationByThreadKey"],
  threadKey: string | null,
): CodeViewLocation {
  return threadKey === null
    ? ROOT_CODE_VIEW_LOCATION
    : (codeLocationByThreadKey[threadKey] ?? ROOT_CODE_VIEW_LOCATION);
}
