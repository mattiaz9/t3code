import { requestCheckoutGitFetch } from "@t3tools/client-runtime/state/vcs";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { appAtomRegistry } from "./registry.ts";
import { vcsEnvironment } from "./vcs.ts";

export function requestProjectGitFetch(
  environmentId: EnvironmentId,
  cwd: string | null | undefined,
): void {
  requestCheckoutGitFetch(appAtomRegistry, vcsEnvironment.refreshStatus, environmentId, cwd);
}
