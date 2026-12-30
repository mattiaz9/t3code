import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type { VsCodeLanguageServer } from "@t3tools/contracts/vscode";
import { URI } from "@codingame/monaco-vscode-api/vscode/vs/base/common/uri";
import { LanguageClientWrapper, LcWebSocket } from "monaco-languageclient/lcwrapper";

import { documentSelectorFor } from "./formatterIdentity";
import { languageServerSocketUrl } from "./lspUrl";
import { runEnvironmentRpc } from "./rpc";
import { listActiveToolExtensionIds } from "./toolExtensions";

interface RunningLanguageClients {
  readonly key: string;
  readonly clients: LanguageClientWrapper[];
}

interface LanguageClientRuntime {
  running: RunningLanguageClients | null;
  syncTail: Promise<void>;
}

const runtime: LanguageClientRuntime = ((
  window as Window & { __t3LanguageClients?: LanguageClientRuntime }
).__t3LanguageClients ??= {
  running: null,
  syncTail: Promise.resolve(),
});

if (runtime.syncTail === undefined) runtime.syncTail = Promise.resolve();

export function syncLanguageClients(environmentId: EnvironmentId, cwd: string): Promise<void> {
  const next = runtime.syncTail.then(() => syncLanguageClientsNow(environmentId, cwd));
  runtime.syncTail = next.catch(() => undefined);
  return next;
}

async function syncLanguageClientsNow(environmentId: EnvironmentId, cwd: string): Promise<void> {
  const extensionIds = await listActiveToolExtensionIds();
  const key = `${environmentId}\n${cwd}\n${extensionIds.join(",")}`;
  if (runtime.running?.key === key) return;
  await stopLanguageClients();
  const listed = await runEnvironmentRpc(environmentId, WS_METHODS.vscodeListLanguageServers, {
    cwd,
    extensionIds,
  });
  // Started together: one slow server would otherwise hold back formatting on save.
  const started = await Promise.all(
    listed.servers.map((server) => startLanguageClient(environmentId, cwd, server)),
  );
  runtime.running = { key, clients: started.filter((client) => client !== null) };
}

async function stopLanguageClients(): Promise<void> {
  const current = runtime.running;
  runtime.running = null;
  if (current === null) return;
  await Promise.all(current.clients.map((client) => client.dispose().catch(() => undefined)));
}

async function startLanguageClient(
  environmentId: EnvironmentId,
  cwd: string,
  server: VsCodeLanguageServer,
): Promise<LanguageClientWrapper | null> {
  const webSocketUrl = await languageServerSocketUrl(environmentId, cwd, server.id);
  if (webSocketUrl === null) return null;
  const languageId = server.languageIds[0] ?? server.id;
  const client = new LanguageClientWrapper({
    languageId,
    connection: {
      options: {
        $family: "WebSocket",
        realization: () => new LcWebSocket(),
        webSocketUrl,
      },
    },
    clientOptions: {
      documentSelector: documentSelectorFor(server),
      workspaceFolder: {
        index: 0,
        name: "workspace",
        uri: URI.file(cwd),
      },
    },
  });
  try {
    await Promise.race([
      client.start(),
      new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error("Language client start timed out.")), 30_000);
      }),
    ]);
    return client;
  } catch {
    await client.dispose().catch(() => undefined);
    return null;
  }
}
