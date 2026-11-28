import { useEffect, useState } from "react";
import { isLiveBackendExpected } from "../lib/api";
import type { PresencePeer } from "../types";

export function useWebSocketPresence(
  sharedInboxId: string | undefined,
  threadId: string | undefined,
  currentActivity: "viewing" | "typing" = "viewing",
  enabled = true,
): { peers: PresencePeer[]; connected: boolean } {
  const [peers, setPeers] = useState<PresencePeer[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (
      !enabled ||
      !isLiveBackendExpected() ||
      !sharedInboxId ||
      !threadId ||
      typeof window === "undefined" ||
      typeof WebSocket === "undefined"
    ) {
      return undefined;
    }

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}/ws/presence?inbox=${encodeURIComponent(sharedInboxId)}&thread=${encodeURIComponent(threadId)}`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(url);
    } catch {
      return undefined;
    }

    const sendHeartbeat = () => {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "presence",
            inbox_id: sharedInboxId,
            thread_id: threadId,
            activity: currentActivity,
          }),
        );
      }
    };

    ws.onopen = () => {
      setConnected(true);
      sendHeartbeat();
    };
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as {
          peers?: PresencePeer[];
        };
        if (Array.isArray(msg.peers)) {
          setPeers(msg.peers);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const timer = window.setInterval(sendHeartbeat, 10_000);
    return () => {
      window.clearInterval(timer);
      ws?.close();
    };
  }, [enabled, sharedInboxId, threadId, currentActivity]);

  return { peers, connected };
}
