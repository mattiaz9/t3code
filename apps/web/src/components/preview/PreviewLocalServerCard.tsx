import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { msg, useMessages } from "gt-react";

import { discoveredServerLabel } from "../../discoveredServerAddress";
import type { MessageResolver } from "../../i18n/messages";
import { DiscoveryListRow } from "../ui/discovery-list";

import { PreviewFaviconIcon } from "./PreviewFaviconIcon";
import type { PreviewableServer } from "./useDiscoveredLocalServers";

interface Props {
  threadRef: ScopedThreadRef;
  server: PreviewableServer;
  disabled: boolean;
  onOpen: () => void;
}

export function PreviewLocalServerCard({ threadRef, server, disabled, onOpen }: Props) {
  const m = useMessages();
  const subtitle = describeServer(server, m);
  return (
    <DiscoveryListRow
      onClick={onOpen}
      disabled={disabled}
      icon={<PreviewFaviconIcon threadRef={threadRef} url={server.requestedUrl} />}
      title={subtitle}
      description={discoveredServerLabel({ url: server.requestedUrl, port: server.port })}
    />
  );
}

function describeServer(server: PreviewableServer, resolve: MessageResolver): string {
  if (server.processName) return server.processName;
  return resolve(msg({ context: "a local server is listening on a port" })`Listening`);
}
