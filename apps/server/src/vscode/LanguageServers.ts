import {
  VsCodeEditorError,
  type VsCodeLanguageServerList,
  type VsCodeListLanguageServersInput,
} from "@t3tools/contracts/vscode";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";
import { listAvailableLanguageServers } from "./languageServerCatalog.ts";

export class LanguageServers extends Context.Service<
  LanguageServers,
  {
    readonly list: (
      input: VsCodeListLanguageServersInput,
    ) => Effect.Effect<VsCodeLanguageServerList, VsCodeEditorError>;
  }
>()("t3/vscode/LanguageServers") {}

const make = Effect.gen(function* () {
  const knownWorkspaces = yield* KnownWorkspaces.KnownWorkspaces;

  const list: LanguageServers["Service"]["list"] = Effect.fn("LanguageServers.list")(
    function* (input) {
      yield* knownWorkspaces.assertContains(input.cwd).pipe(
        Effect.mapError(
          (cause) =>
            new VsCodeEditorError({
              message: "The workspace is not available.",
              cwd: input.cwd,
              cause,
            }),
        ),
      );
      return {
        servers: listAvailableLanguageServers({
          cwd: input.cwd,
          ...(input.extensionIds === undefined ? {} : { extensionIds: input.extensionIds }),
        }).map((server) => ({
          id: server.id,
          ...(server.extensionId === undefined ? {} : { extensionId: server.extensionId }),
          languageIds: [...server.languageIds],
        })),
      };
    },
  );

  return { list };
});

export const layer = Layer.effect(LanguageServers, make);
