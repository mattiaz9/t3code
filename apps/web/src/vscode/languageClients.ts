import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type { VsCodeLanguageServer } from "@t3tools/contracts/vscode";
import { URI } from "@codingame/monaco-vscode-api/vscode/vs/base/common/uri";
import { LanguageClientWrapper, LcWebSocket } from "monaco-languageclient/lcwrapper";

import { languageServerSocketUrl } from "./lspUrl";
import { runEnvironmentRpc } from "./rpc";

interface RunningLanguageClients {
  readonly key: string;
  readonly clients: LanguageClientWrapper[];
}

let running: RunningLanguageClients | null = null;

export async function syncLanguageClients(
  environmentId: EnvironmentId,
  cwd: string,
): Promise<void> {
  const key = `${environmentId}\n${cwd}`;
  if (running?.key === key) return;
  await stopLanguageClients();
  const listed = await runEnvironmentRpc(environmentId, WS_METHODS.vscodeListLanguageServers, {
    cwd,
  });
  const clients: LanguageClientWrapper[] = [];
  for (const server of listed.servers) {
    const client = await startLanguageClient(environmentId, cwd, server);
    if (client !== null) clients.push(client);
  }
  running = { key, clients };
}

async function stopLanguageClients(): Promise<void> {
  const current = running;
  running = null;
  if (current === null) return;
  await Promise.all(current.clients.map((client) => client.dispose()));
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
      documentSelector: [...server.languageIds],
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
        window.setTimeout(() => reject(new Error("Language client start timed out.")), 15_000);
      }),
    ]);
    return client;
  } catch {
    await client.dispose();
    return null;
  }
}
