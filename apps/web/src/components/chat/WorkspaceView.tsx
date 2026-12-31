import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { EditorId } from "@t3tools/contracts/editor";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { PreviewAnnotationPayload } from "@t3tools/contracts/ipc";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import type { ProjectScript } from "@t3tools/contracts/project";
import { resolvePathLinkTarget } from "@t3tools/shared/fileLinks";
import { msg, useGT, useMessages } from "gt-react";
import { CodeXmlIcon, GlobeIcon, MessageSquareIcon } from "lucide-react";
import { lazy, memo, Suspense } from "react";

import type { ComposerImageAttachment, DraftId } from "../../composerDraftStore";
import { shortcutLabelForCommand } from "../../keybindings";
import {
  isWorkspaceView,
  selectCodeViewLocation,
  useWorkspaceViewStore,
  type WorkspaceView,
} from "../../workspaceViewStore";
import { getConfiguredPreviewUrls } from "../preview/previewEmptyStateLogic";
import { Kbd } from "../ui/kbd";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

const PreviewPanel = lazy(() =>
  import("../preview/PreviewPanel").then((module) => ({ default: module.PreviewPanel })),
);
const VsCodeCodeSurface = lazy(() =>
  import("../files/VsCodeCodeSurface").then((module) => ({ default: module.VsCodeCodeSurface })),
);

const VIEW_OPTIONS = [
  {
    view: "chat",
    command: "workspaceView.chat",
    label: msg({ context: "workspace view" })`Chat`,
    Icon: MessageSquareIcon,
  },
  {
    view: "browser",
    command: "workspaceView.browser",
    label: msg({ context: "workspace view" })`Browser`,
    Icon: GlobeIcon,
  },
  {
    view: "code",
    command: "workspaceView.code",
    label: msg({ context: "workspace view" })`Code`,
    Icon: CodeXmlIcon,
  },
] as const;

export const WorkspaceViewTabs = memo(function WorkspaceViewTabs(props: {
  readonly view: WorkspaceView;
  readonly codeAvailable: boolean;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly onViewChange: (view: WorkspaceView) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  return (
    <ToggleGroup
      aria-label={gt`Workspace view`}
      variant="segmented"
      value={[props.view]}
      onValueChange={(next) => {
        const view = next[0];
        if (isWorkspaceView(view)) props.onViewChange(view);
      }}
    >
      {VIEW_OPTIONS.map(({ view, command, label, Icon }) => {
        const shortcut = shortcutLabelForCommand(props.keybindings, command);
        return (
          <Toggle
            key={view}
            value={view}
            disabled={view === "code" && !props.codeAvailable}
            data-workspace-view-tab={view}
          >
            <Icon aria-hidden className="size-3.5" />
            <span className="@max-[40rem]/chat-header:sr-only">{m(label)}</span>
            {shortcut ? (
              <span className="@max-[40rem]/chat-header:sr-only">
                <Kbd>{shortcut}</Kbd>
              </span>
            ) : null}
          </Toggle>
        );
      })}
    </ToggleGroup>
  );
});

/** The browser or code view, drawn over the chat body below the header. */
export function WorkspaceViewContent(props: {
  readonly view: WorkspaceView;
  readonly keepCodeMounted?: boolean;
  readonly threadRef: ScopedThreadRef;
  readonly threadKey: string;
  readonly environmentId: EnvironmentId;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly previewScripts: ReadonlyArray<ProjectScript> | undefined;
  readonly onSendAnnotation: (
    annotation: PreviewAnnotationPayload,
    image: ComposerImageAttachment | null,
  ) => void;
  readonly files: {
    readonly projectId: ProjectId | undefined;
    readonly projectName: string | null;
    readonly workspaceRoot: string | undefined;
    readonly availableEditors: ReadonlyArray<EditorId>;
    readonly pendingSurfaceIds: ReadonlySet<string>;
    readonly onPendingChange: (relativePath: string, pending: boolean) => void;
  };
}) {
  const { threadKey, files } = props;
  const codeLocation = useWorkspaceViewStore((state) =>
    selectCodeViewLocation(state.codeLocationByThreadKey, threadKey),
  );
  const showCode = props.view === "code" || props.keepCodeMounted === true;
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" data-workspace-view={props.view}>
      <Suspense fallback={null}>
        {props.view === "browser" ? (
          <PreviewPanel
            mode="embedded"
            threadRef={props.threadRef}
            configuredUrls={getConfiguredPreviewUrls(props.previewScripts)}
            workspaceRoot={files.workspaceRoot}
            visible
            onSendAnnotation={props.onSendAnnotation}
          />
        ) : null}
        {showCode && files.workspaceRoot && files.projectName !== null ? (
          <div
            className={props.view === "code" ? "flex min-h-0 min-w-0 flex-1 flex-col" : "hidden"}
            aria-hidden={props.view !== "code"}
          >
            <VsCodeCodeSurface
              key={`${props.environmentId}:${files.workspaceRoot}`}
              threadKey={threadKey}
              environmentId={props.environmentId}
              cwd={files.workspaceRoot}
              visible={props.view === "code"}
              absolutePath={
                codeLocation.relativePath
                  ? resolvePathLinkTarget(codeLocation.relativePath, files.workspaceRoot)
                  : null
              }
              revealLine={codeLocation.revealLine ?? null}
              revealColumn={codeLocation.revealColumn ?? null}
              revealRequestId={codeLocation.revealRequestId ?? 0}
            />
          </div>
        ) : null}
      </Suspense>
    </div>
  );
}
