// oxlint-disable effecttsgo/node-builtin-import -- Stdio formatter process speaks LSP without the server runtime.
import * as NodeChildProcess from "node:child_process";
import * as NodeURL from "node:url";

type FormatterTool = "prettier" | "black" | "csharpier" | "dotnet";

interface OpenDocument {
  readonly uri: string;
  text: string;
}

const documents = new Map<string, OpenDocument>();
let buffer = Buffer.alloc(0);

export async function runFormatterLanguageServer(argv: ReadonlyArray<string>): Promise<void> {
  const tool = argv[0];
  const binary = argv[1];
  if (!isFormatterTool(tool) || binary === undefined || binary.length === 0) {
    process.stderr.write("Formatter language server needs a tool and binary.\n");
    process.exitCode = 1;
    return;
  }

  process.stdin.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    drain(tool, binary);
  });
}

function drain(tool: FormatterTool, binary: string): void {
  for (;;) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd < 0) return;
    const header = buffer.subarray(0, headerEnd).toString("utf8");
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (match === null) {
      buffer = buffer.subarray(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + length) return;
    const body = buffer.subarray(start, start + length).toString("utf8");
    buffer = buffer.subarray(start + length);
    void handleMessage(tool, binary, body);
  }
}

async function handleMessage(tool: FormatterTool, binary: string, body: string): Promise<void> {
  const message = JSON.parse(body) as {
    id?: string | number;
    method?: string;
    params?: Record<string, unknown>;
  };
  if (message.method === "initialize") {
    respond(message.id, {
      capabilities: {
        textDocumentSync: 1,
        documentFormattingProvider: true,
        documentRangeFormattingProvider: true,
      },
    });
    return;
  }
  if (message.method === "shutdown") {
    respond(message.id, null);
    return;
  }
  if (message.method === "exit") {
    process.exit(0);
  }
  if (message.method === "textDocument/didOpen") {
    const document = message.params?.textDocument as { uri: string; text: string } | undefined;
    if (document !== undefined)
      documents.set(document.uri, { uri: document.uri, text: document.text });
    return;
  }
  if (message.method === "textDocument/didChange") {
    const document = message.params?.textDocument as { uri: string } | undefined;
    const changes = message.params?.contentChanges as Array<{ text: string }> | undefined;
    const current = document === undefined ? undefined : documents.get(document.uri);
    const next = changes?.[0]?.text;
    if (current !== undefined && next !== undefined) current.text = next;
    return;
  }
  if (message.method === "textDocument/didClose") {
    const document = message.params?.textDocument as { uri: string } | undefined;
    if (document !== undefined) documents.delete(document.uri);
    return;
  }
  if (
    message.method === "textDocument/formatting" ||
    message.method === "textDocument/rangeFormatting"
  ) {
    const document = message.params?.textDocument as { uri: string } | undefined;
    const current = document === undefined ? undefined : documents.get(document.uri);
    if (current === undefined) {
      respond(message.id, []);
      return;
    }
    const formatted = formatDocument(tool, binary, current);
    if (formatted === null || formatted === current.text) {
      respond(message.id, []);
      return;
    }
    respond(message.id, [
      {
        range: {
          start: { line: 0, character: 0 },
          end: endPosition(current.text),
        },
        newText: formatted,
      },
    ]);
  }
}

function formatDocument(
  tool: FormatterTool,
  binary: string,
  document: OpenDocument,
): string | null {
  const filePath = uriToPath(document.uri);
  const command = formatterCommand(tool, binary, filePath);
  const result = NodeChildProcess.spawnSync(command.command, command.args, {
    input: document.text,
    encoding: "utf8",
    cwd: filePath === null ? undefined : NodeURL.fileURLToPath(new URL(".", document.uri)),
  });
  if (result.status !== 0 || result.stdout.length === 0) return null;
  return result.stdout;
}

function formatterCommand(
  tool: FormatterTool,
  binary: string,
  filePath: string | null,
): { command: string; args: string[] } {
  if (tool === "prettier") {
    return {
      command: binary,
      args: filePath === null ? ["--stdin"] : ["--stdin-filepath", filePath],
    };
  }
  if (tool === "black") {
    return {
      command: binary,
      args: filePath === null ? ["-q", "-"] : ["-q", "--stdin-filename", filePath, "-"],
    };
  }
  if (tool === "dotnet") {
    return {
      command: binary,
      args:
        filePath === null
          ? ["csharpier", "format"]
          : ["csharpier", "format", "--stdin-path", filePath],
    };
  }
  return {
    command: binary,
    args: filePath === null ? ["format"] : ["format", "--stdin-path", filePath],
  };
}

function uriToPath(uri: string): string | null {
  try {
    return NodeURL.fileURLToPath(uri);
  } catch {
    return null;
  }
}

function endPosition(text: string): { line: number; character: number } {
  const lines = text.split("\n");
  const last = lines[lines.length - 1] ?? "";
  return { line: Math.max(lines.length - 1, 0), character: last.length };
}

function respond(id: string | number | undefined, result: unknown): void {
  if (id === undefined) return;
  const payload = JSON.stringify({ jsonrpc: "2.0", id, result });
  process.stdout.write(`Content-Length: ${Buffer.byteLength(payload, "utf8")}\r\n\r\n${payload}`);
}

function isFormatterTool(value: string | undefined): value is FormatterTool {
  return value === "prettier" || value === "black" || value === "csharpier" || value === "dotnet";
}
