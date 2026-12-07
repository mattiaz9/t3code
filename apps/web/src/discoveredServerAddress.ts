import type { DiscoveredLocalServer } from "@t3tools/contracts";
import { isLoopbackHost } from "@t3tools/shared/preview";

type ServerAddress = Pick<DiscoveredLocalServer, "url" | "port">;

const urlPort = (url: URL): number =>
  url.port.length > 0 ? Number(url.port) : url.protocol === "https:" ? 443 : 80;

/**
 * A name from the process environment, such as a portless URL. It is not the port the process
 * is listening on, so stop and port forward must keep using that port.
 */
export function isNamedServerUrl(server: ServerAddress): boolean {
  try {
    const url = new URL(server.url);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return !isLoopbackHost(url.hostname) || urlPort(url) !== server.port;
  } catch {
    return false;
  }
}

/** The servers-list label. A portless row shows its hostname; a listener stays `localhost:<port>`. */
export function discoveredServerLabel(server: ServerAddress): string {
  try {
    const url = new URL(server.url);
    if (!isNamedServerUrl(server)) return `localhost:${server.port}`;
    return url.port.length > 0 ? `${url.hostname}:${url.port}` : url.hostname;
  } catch {
    return `localhost:${server.port}`;
  }
}

/** The process's own HTTP address. Forwarding and a remote preview tunnel reach this, not the name. */
export function listenServerUrl(server: ServerAddress): string {
  try {
    const url = new URL(server.url);
    return `http://localhost:${server.port}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return `http://localhost:${server.port}/`;
  }
}

/**
 * The URL to open from this machine. A named URL only works where that name resolves, which is
 * the machine running the server. A remote desktop preview reaches the listen port instead.
 */
export function serverUrlForPreview(server: ServerAddress, reachableHere: boolean): string {
  if (reachableHere || !isNamedServerUrl(server)) return server.url;
  return listenServerUrl(server);
}

/** What a port forward should rewrite. A named https URL would otherwise be opened as https on the app port. */
export function urlForPortForward(server: ServerAddress): string {
  if (!isNamedServerUrl(server)) return server.url;
  return listenServerUrl(server);
}
