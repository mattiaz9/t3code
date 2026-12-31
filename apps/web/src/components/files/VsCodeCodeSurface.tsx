import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useFileContextMenu } from "~/fileContextMenu";
import { useTheme } from "~/hooks/useTheme";
import { useEnvironmentHttpBaseUrl } from "~/state/environments";
import { loadCodeWorkbenchBoot } from "~/vscode/loadBoot";

export function VsCodeCodeSurface(props: {
  readonly threadKey: string;
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly visible: boolean;
  readonly absolutePath: string | null;
  readonly revealLine: number | null;
  readonly revealColumn: number | null;
  readonly revealRequestId: number;
}) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const httpBaseUrl = useEnvironmentHttpBaseUrl(props.environmentId);
  const hostRef = useRef<HTMLDivElement>(null);
  const bootRef = useRef<typeof import("~/vscode/boot") | null>(null);
  const attachGeneration = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts the VS Code workbench into this host
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const generation = ++attachGeneration.current;
    let cancelled = false;
    setError(null);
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
        setError(cause instanceof Error ? cause.message : gt`The code editor could not be loaded.`);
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

  if (error) {
    return (
      <div
        role="alert"
        className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-xs text-destructive"
      >
        {error}
      </div>
    );
  }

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
