import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import { remainingPercent, usageGaugeWindows } from "@t3tools/shared/usageLimits";
import { limitsNotice, usageGaugeLabel } from "@t3tools/shared/usageLimitsCopy";
import { useGT, useMessages } from "gt-react";
import { memo, useEffect, useEffectEvent, useRef } from "react";

import { cn } from "~/lib/utils";
import type { SessionPhase } from "../../types";
import { NO_PROVIDER_MODEL_SELECTION } from "../../providerInstances";
import { useAtomCommand } from "../../state/use-atom-command";
import { serverEnvironment } from "../../state/server";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const GAUGE_REFRESH_GAP_MS = 60_000;
const gaugeRefreshAt = new Map<string, number>();

function gaugeRefreshDue(key: string, fresh: boolean): boolean {
  const now = Date.now();
  const last = gaugeRefreshAt.get(key) ?? 0;
  if (!fresh && now - last < GAUGE_REFRESH_GAP_MS) return false;
  gaugeRefreshAt.set(key, now);
  return true;
}

const GAUGE_SIZE = {
  sm: { box: 24, radius: 9, stroke: 2.25, text: "text-3xs" },
  xs: { box: 22, radius: 8, stroke: 2, text: "text-[6px]" },
} as const;

export function useComposerUsageGaugeRefresh(input: {
  readonly environmentId: EnvironmentId;
  readonly instanceId: ProviderInstanceId;
  readonly model: string;
  readonly phase: SessionPhase;
  readonly enabled: boolean;
}) {
  const { environmentId, instanceId, model, phase, enabled } = input;
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const refresh = useEffectEvent((fresh: boolean) => {
    if (instanceId === NO_PROVIDER_MODEL_SELECTION.instanceId) return;
    const key = `${environmentId}:${instanceId}`;
    if (!gaugeRefreshDue(key, fresh)) return;
    void refreshProviders({
      environmentId,
      input: { instanceId, limitsOnly: true, fresh },
    });
  });
  const previous = useRef<{
    phase: SessionPhase;
    environmentId: EnvironmentId;
    instanceId: ProviderInstanceId;
    model: string;
    enabled: boolean;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refetches provider usage limits when the model changes or a turn finishes
  useEffect(() => {
    const prior = previous.current;
    previous.current = { phase, environmentId, instanceId, model, enabled };
    if (!enabled || instanceId === NO_PROVIDER_MODEL_SELECTION.instanceId) return;
    const turnFinished =
      prior?.enabled === true &&
      prior.environmentId === environmentId &&
      (prior.phase === "running" || prior.phase === "connecting") &&
      phase === "ready";
    const selectionChanged =
      prior !== null &&
      (prior.environmentId !== environmentId ||
        prior.instanceId !== instanceId ||
        prior.model !== model);
    const opened = prior === null || !prior.enabled;
    if (!turnFinished && !selectionChanged && !opened) return;
    refresh(turnFinished);
  }, [enabled, environmentId, instanceId, model, phase]);
}

export const ComposerUsageGauges = memo(function ComposerUsageGauges(props: {
  readonly driver: ServerProvider["driver"];
  readonly limits: ServerProvider["usageLimits"];
  readonly model: string;
  readonly models: ServerProvider["models"];
  readonly size: "sm" | "xs";
}) {
  const m = useMessages();
  const gt = useGT();
  const windows =
    !props.limits || limitsNotice(props.limits, m) !== null
      ? []
      : usageGaugeWindows({
          driver: props.driver,
          windows: props.limits.windows,
          model: props.model,
          models: props.models,
        });
  if (windows.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={gt`Usage remaining`}
      data-composer-usage-gauges
      className="me-1 flex shrink-0 items-center gap-1"
    >
      {windows.map((window) => (
        <UsageGauge key={window.id} driver={props.driver} window={window} size={props.size} />
      ))}
    </div>
  );
});

function UsageGauge(props: {
  readonly driver: ServerProvider["driver"];
  readonly window: ServerProviderUsageWindow;
  readonly size: "sm" | "xs";
}) {
  const gt = useGT();
  const m = useMessages();
  const { window } = props;
  const remaining = remainingPercent(window);
  const name = usageGaugeLabel(props.driver, window.id, window.label, m);
  const label = gt`${{ name }} · ${{ remaining }}% left`;
  const gauge = GAUGE_SIZE[props.size];
  const circumference = 2 * Math.PI * gauge.radius;
  const low = remaining <= 15;
  return (
    <SharedTooltipTrigger
      side="top"
      label={label}
      render={
        <span
          role="img"
          aria-label={label}
          data-usage-gauge={window.id}
          className={cn(
            "relative grid place-items-center",
            props.size === "xs" ? "size-[22px]" : "size-6",
          )}
        />
      }
    >
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${gauge.box} ${gauge.box}`}
        className={cn(
          "pointer-events-none absolute inset-0 size-full -rotate-90",
          low ? "text-destructive" : "text-foreground",
        )}
      >
        <circle
          cx={gauge.box / 2}
          cy={gauge.box / 2}
          r={gauge.radius}
          fill="none"
          strokeWidth={gauge.stroke}
          className="stroke-current/25"
        />
        <circle
          cx={gauge.box / 2}
          cy={gauge.box / 2}
          r={gauge.radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={gauge.stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - remaining / 100)}
          className="transition-[stroke-dashoffset] duration-300 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span
        aria-hidden="true"
        className={cn(
          "font-medium tabular-nums leading-none text-foreground",
          gauge.text,
          low && "text-destructive",
        )}
      >
        {remaining}
      </span>
    </SharedTooltipTrigger>
  );
}
