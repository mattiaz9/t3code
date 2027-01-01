import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { retryClerkLoad } from "~/components/clerk/clerkLoadFailure";
import { Button } from "~/components/ui/button";
import { environmentCatalog } from "~/connection/catalog";
import { useFileContextMenu } from "~/fileContextMenu";
import { useTheme } from "~/hooks/useTheme";
import { readEnvironment, useEnvironmentHttpBaseUrl } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";
import { loadCodeWorkbenchBoot } from "~/vscode/loadBoot";

interface VsCodeCodeSurfaceProps {
  readonly threadKey: string;
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly visible: boolean;
  readonly absolutePath: string | null;
  readonly revealLine: number | null;
  readonly revealColumn: number | null;
  readonly revealRequestId: number;
}

interface AttachFailure {
  readonly message: string;
  readonly threadKey: string;
  /** The connection the failed attempt started on. */
  readonly sessionGeneration: number;
}

export function VsCodeCodeSurface(props: VsCodeCodeSurfaceProps) {
  const gt = useGT();
  const { environmentId, threadKey, visible } = props;
  const sessionGeneration = useAtomValue(environmentCatalog.sessionGenerationAtom(environmentId));
  const retryNow = useAtomCommand(environmentCatalog.retryNow);
  const setEnabled = useAtomCommand(environmentCatalog.setEnabled);
  const [failure, setFailure] = useState<AttachFailure | null>(null);
  const [wasVisible, setWasVisible] = useState(visible);

  if (visible !== wasVisible) setWasVisible(visible);
  // Clearing the failure mounts the editor again, which is a new attempt.
  if (
    failure !== null &&
    ((visible && !wasVisible) ||
      failure.threadKey !== threadKey ||
      failure.sessionGeneration !== sessionGeneration)
  ) {
    setFailure(null);
  }

  const reconnectOnOpen = useEffectEvent(() => {
    const phase = readEnvironment(environmentId)?.connection.phase;
    if (phase !== "connected" && phase !== "connecting") void retryNow(environmentId);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opening the Code view reconnects a dropped environment without waiting out its backoff
  useEffect(() => {
    if (visible) reconnectOnOpen();
  }, [visible]);

  const refresh = () => {
    const environment = readEnvironment(environmentId);
    if (environment?.connection.phase === "connected") {
      setFailure(null);
    } else if (environment?.entry.enabled === false) {
      // A retry does nothing while the environment is switched off.
      void setEnabled({ environmentId, enabled: true });
    } else if (environment?.connection.signInMissing) {
      retryClerkLoad();
    } else {
      void retryNow(environmentId);
    }
  };

  if (failure !== null) {
    return (
      <div
        role="alert"
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-xs text-destructive"
      >
        <p>{failure.message}</p>
        <Button size="xs" variant="outline" onClick={refresh}>
          {gt`Refresh`}
        </Button>
      </div>
    );
  }
  return (
    <WorkbenchHost {...props} sessionGeneration={sessionGeneration} onAttachFailed={setFailure} />
  );
}

function WorkbenchHost(
  props: VsCodeCodeSurfaceProps & {
    readonly sessionGeneration: number;
    readonly onAttachFailed: (failure: AttachFailure) => void;
  },
) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const httpBaseUrl = useEnvironmentHttpBaseUrl(props.environmentId);
  const hostRef = useRef<HTMLDivElement>(null);
  const bootRef = useRef<typeof import("~/vscode/boot") | null>(null);
  const attachGeneration = useRef(0);
  const [ready, setReady] = useState(false);
  const readSessionGeneration = useEffectEvent(() => props.sessionGeneration);
  const attachFailed = useEffectEvent(props.onAttachFailed);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts the VS Code workbench into this host
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const generation = ++attachGeneration.current;
    let cancelled = false;
    const sessionGeneration = readSessionGeneration();
    void loadCodeWorkbenchBoot()
      .then(async (module) => {
        bootRef.current = module;
        if (cancelled || generation !== attachGeneration.current) return;
        await module.attachCodeWorkbench(host, {
          threadKey: props.threadKey,
          environmentId: props.environmentId,
          cwd: props.cwd,
          appearance: resolvedTheme,
          absolutePath: null,
          revealLine: null,
          revealColumn: null,
          revealRequestId: 0,
          httpBaseUrl,
        });
        if (!cancelled && generation === attachGeneration.current) setReady(true);
      })
      .catch((cause: unknown) => {
        if (cancelled || generation !== attachGeneration.current) return;
        attachFailed({
          message:
            cause instanceof Error ? cause.message : gt`The code editor could not be loaded.`,
          threadKey: props.threadKey,
          sessionGeneration,
        });
      });
    return () => {
      cancelled = true;
      if (generation === attachGeneration.current) {
        bootRef.current?.detachCodeWorkbench(host);
      }
    };
  }, [gt, props.threadKey, props.cwd, props.environmentId, resolvedTheme, httpBaseUrl]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the requested file in the already mounted workbench
  useEffect(() => {
    void loadCodeWorkbenchBoot().then((module) =>
      module.openCodeWorkbenchFile({
        threadKey: props.threadKey,
        environmentId: props.environmentId,
        cwd: props.cwd,
        appearance: resolvedTheme,
        absolutePath: props.absolutePath,
        revealLine: props.revealLine,
        revealColumn: props.revealColumn,
        revealRequestId: props.revealRequestId,
        httpBaseUrl,
      }),
    );
  }, [
    props.threadKey,
    props.absolutePath,
    props.revealColumn,
    props.revealLine,
    props.revealRequestId,
    props.cwd,
    props.environmentId,
    resolvedTheme,
    httpBaseUrl,
  ]);

  const fileContextMenu = useFileContextMenu(props.environmentId);
  const { revealLabel } = fileContextMenu.capabilities;
  const revealHostPath = useEffectEvent((absolutePath: string) => {
    void fileContextMenu.revealHostPath(absolutePath);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- adds the reveal item to the workbench's own explorer menu while this host supports it
  useEffect(() => {
    if (!ready || revealLabel === undefined) return;
    return bootRef.current?.registerExplorerReveal(revealLabel, (path) => revealHostPath(path));
  }, [ready, revealLabel]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the workbench sizes itself from the host box after the Code tab is shown again
  useEffect(() => {
    if (!props.visible || !ready) return;
    void loadCodeWorkbenchBoot().then((module) => module.layoutCodeWorkbench());
  }, [props.visible, ready]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 bg-background">
      {!ready ? (
        <div className="absolute inset-0 flex items-center justify-center bg-background text-xs text-muted-foreground">
          {gt`Loading editor`}
        </div>
      ) : null}
      <div
        ref={hostRef}
        data-vscode-host=""
        className="min-h-0 min-w-0 flex-1 bg-background"
        style={{ background: "var(--background)" }}
      />
    </div>
  );
}
