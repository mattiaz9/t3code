import { requestCheckoutGitFetch } from "@t3tools/client-runtime/state/vcs";
import type { EnvironmentId } from "@t3tools/contracts";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { vcsEnvironment } from "../state/vcs";

export function requestProjectGitFetch(
  environmentId: EnvironmentId,
  cwd: string | null | undefined,
): void {
  requestCheckoutGitFetch(appAtomRegistry, vcsEnvironment.refreshStatus, environmentId, cwd);
}
