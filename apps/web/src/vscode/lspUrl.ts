import { mintMediaTicket } from "@t3tools/client-runtime/state/deviceHubAccess";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { connectionAtomRuntime } from "~/connection/runtime";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentSession } from "~/state/session";

const languageServerAccessAtom = Atom.family((environmentId: EnvironmentId) =>
  connectionAtomRuntime
    .atom((get) => {
      const prepared = Option.getOrNull(
        get(environmentSession.preparedConnectionValueAtom(environmentId)),
      );
      if (prepared === null) return Effect.never;
      return Effect.gen(function* () {
        const url = new URL("/api/vscode-lsp/ws", prepared.httpBaseUrl);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        if (prepared.httpAuthorization !== null) {
          const ticket = yield* mintMediaTicket(prepared);
          url.searchParams.set("wsTicket", Redacted.value(ticket.ticket));
        }
        return url;
      });
    })
    .pipe(Atom.setIdleTTL(60_000), Atom.withLabel(`vscode-lsp-access:${environmentId}`)),
);

export async function languageServerSocketUrl(
  environmentId: EnvironmentId,
  cwd: string,
  serverId: string,
): Promise<string | null> {
  const access = await Effect.runPromise(
    AtomRegistry.getResult(appAtomRegistry, languageServerAccessAtom(environmentId), {
      suspendOnWaiting: true,
    }).pipe(
      Effect.timeout("10 seconds"),
      Effect.orElseSucceed(() => null),
    ),
  );
  if (access === null) return null;
  const url = new URL(access.toString());
  url.searchParams.set("cwd", cwd);
  url.searchParams.set("server", serverId);
  return url.toString();
}
