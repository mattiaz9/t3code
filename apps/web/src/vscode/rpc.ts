import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import {
  request,
  type EnvironmentRpcInput,
  type EnvironmentUnaryRpcTag,
} from "@t3tools/client-runtime/rpc";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ClientGuardedRpcTag } from "@t3tools/contracts/clientRpcPermissions";
import * as Effect from "effect/Effect";

import { connectionAtomRuntime } from "~/connection/runtime";
import { appAtomRegistry } from "~/rpc/atomRegistry";

export function runEnvironmentRpc<
  TTag extends Exclude<EnvironmentUnaryRpcTag, ClientGuardedRpcTag>,
>(environmentId: EnvironmentId, tag: TTag, input: EnvironmentRpcInput<TTag>) {
  return Effect.runPromise(
    EnvironmentRegistry.EnvironmentRegistry.pipe(
      Effect.flatMap((registry) => registry.run(environmentId, request(tag, input))),
      provideAtomRuntime(appAtomRegistry, connectionAtomRuntime),
    ),
  );
}
