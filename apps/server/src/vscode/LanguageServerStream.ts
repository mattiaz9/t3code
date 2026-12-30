import { AuthFilesystemReadScope } from "@t3tools/contracts/auth";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Socket from "effect/socket/Socket";

import { authenticateMediaRequest } from "../auth/http.ts";
import * as SessionStore from "../auth/SessionStore.ts";
import { requestUrl } from "../requestUrl.ts";
import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";
import { bundledTsserverPath, languageServerById } from "./languageServerCatalog.ts";

const LANGUAGE_SERVER_ROUTE = "/api/vscode-lsp/ws";
const textDecoder = new TextDecoder();

export const routeLayer = HttpRouter.use((router) =>
  router.add("GET", LANGUAGE_SERVER_ROUTE, makeHandler()),
);

const makeHandler = () =>
  Effect.fnUntraced(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const url = requestUrl(request);
    if (Option.isNone(url) || request.headers.upgrade?.toLowerCase() !== "websocket") {
      return HttpServerResponse.text("Not Found", { status: 404 });
    }
    const session = yield* authenticateMediaRequest(AuthFilesystemReadScope);
    const cwd = url.value.searchParams.get("cwd") ?? "";
    const serverId = url.value.searchParams.get("server") ?? "";
    if (cwd.length === 0 || serverId.length === 0) {
      return HttpServerResponse.text("Bad Request", { status: 400 });
    }
    const knownWorkspaces = yield* KnownWorkspaces.KnownWorkspaces;
    const allowed = yield* knownWorkspaces.assertContains(cwd).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false),
    );
    if (!allowed) {
      return HttpServerResponse.text("Not Found", { status: 404 });
    }
    const launch = languageServerById(serverId, { cwd });
    if (launch === null) {
      return HttpServerResponse.text("Not Found", { status: 404 });
    }

    const sessions = yield* SessionStore.SessionStore;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const stream = Effect.scoped(
      Effect.gen(function* () {
        const socket = yield* request.upgrade;
        const reader = yield* socket.reader;
        const writer = yield* socket.writer;
        const outgoing = yield* Queue.unbounded<string>();
        const incoming = yield* Queue.unbounded<Uint8Array>();
        const tsserverFallbackPath = serverId === "typescript" ? bundledTsserverPath() : null;
        const child = yield* spawner.spawn(
          ChildProcess.make(launch.command, [...launch.args], {
            cwd,
            forceKillAfter: "1 second",
          }),
        );

        yield* Effect.forkScoped(Stream.run(Stream.fromQueue(incoming), child.stdin));
        yield* Effect.forkScoped(
          Stream.runForEach(child.stdout, (chunk) =>
            Effect.sync(() => {
              offerLanguageServerFrames(outgoing, chunk);
            }),
          ),
        );
        yield* Effect.forkScoped(
          child.exitCode.pipe(
            Effect.ignore,
            Effect.andThen(Queue.offer(outgoing, "")),
            Effect.asVoid,
          ),
        );

        const sendOutput = Effect.forever(
          Queue.take(outgoing).pipe(
            Effect.flatMap((payload) =>
              payload.length === 0
                ? writer.write(new Socket.CloseEvent(1011, "language server stopped"))
                : writer.write(payload),
            ),
          ),
        );

        const receiveInput = Effect.forever(
          reader.pull.pipe(
            Effect.flatMap((chunks) =>
              Effect.forEach(
                chunks,
                (chunk) =>
                  Queue.offer(
                    incoming,
                    encodeLanguageServerFrame(withTypescriptFallback(chunk, tsserverFallbackPath)),
                  ).pipe(Effect.asVoid),
                { discard: true },
              ),
            ),
          ),
        );

        return yield* Effect.raceFirst(sendOutput, receiveInput);
      }),
    ).pipe(Effect.orElseSucceed(() => HttpServerResponse.empty()));

    return yield* Effect.raceFirst(
      stream,
      sessions.awaitInvalidation(session.sessionId).pipe(
        Effect.as(HttpServerResponse.empty()),
        Effect.catchTags({
          SessionCredentialVerificationError: () => Effect.succeed(HttpServerResponse.empty()),
        }),
      ),
    );
  });

const stdoutBuffers = new WeakMap<Queue.Queue<string>, Buffer>();

function offerLanguageServerFrames(outgoing: Queue.Queue<string>, chunk: Uint8Array): void {
  let buffer = Buffer.concat([stdoutBuffers.get(outgoing) ?? Buffer.alloc(0), Buffer.from(chunk)]);
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd < 0) break;
    const header = buffer.subarray(0, headerEnd).toString("utf8");
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (match === null) break;
    const length = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + length) break;
    const body = buffer.subarray(start, start + length).toString("utf8");
    buffer = buffer.subarray(start + length);
    Queue.offerUnsafe(outgoing, body);
  }
  stdoutBuffers.set(outgoing, buffer);
}

function encodeLanguageServerFrame(chunk: Uint8Array | string): Uint8Array {
  const text = typeof chunk === "string" ? chunk : textDecoder.decode(chunk);
  const body = Buffer.from(text, "utf8");
  return Buffer.concat([Buffer.from(`Content-Length: ${body.byteLength}\r\n\r\n`, "utf8"), body]);
}

function withTypescriptFallback(
  chunk: Uint8Array | string,
  fallbackPath: string | null,
): Uint8Array | string {
  if (fallbackPath === null) return chunk;
  const text = typeof chunk === "string" ? chunk : textDecoder.decode(chunk);
  try {
    const message = JSON.parse(text) as {
      method?: unknown;
      params?: { initializationOptions?: Record<string, unknown> };
    };
    if (message.method !== "initialize" || message.params === undefined) return chunk;
    const options = message.params.initializationOptions ?? {};
    const tsserver =
      options.tsserver !== null && typeof options.tsserver === "object"
        ? (options.tsserver as Record<string, unknown>)
        : {};
    if (typeof tsserver.path === "string" || typeof tsserver.fallbackPath === "string") {
      return chunk;
    }
    message.params.initializationOptions = {
      ...options,
      tsserver: { ...tsserver, fallbackPath },
    };
    return JSON.stringify(message);
  } catch {
    return chunk;
  }
}
