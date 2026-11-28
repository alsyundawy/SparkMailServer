import type { MailMessage, OfflineQueuedAction } from "../types";

const IDB_NAME = "webmail_gui_offline_db";
const IDB_VERSION = 1;
const IDB_STORE = "mailbox_cache";
const SNAPSHOT_KEY = "primary_snapshot_v2";

export function enqueueOfflineAction(
  queue: OfflineQueuedAction[],
  action: OfflineQueuedAction,
): OfflineQueuedAction[] {
  if (action.type === "mark_read" || action.type === "move_folder") {
    const filtered = queue.filter(
      (item) =>
        !(item.type === action.type && item.targetId === action.targetId),
    );
    return [...filtered, action];
  }
  return [...queue, action];
}

export function flushOfflineQueue(
  messages: MailMessage[],
  queue: OfflineQueuedAction[],
): {
  messages: MailMessage[];
  syncedCount: number;
  remainingQueue: OfflineQueuedAction[];
} {
  if (queue.length === 0) {
    return { messages, syncedCount: 0, remainingQueue: [] };
  }

  const syncedMessages = messages.map((msg) => {
    const needsMsgSync = msg.syncStatus === "pending_offline";
    const hasPendingReplies = Boolean(
      msg.replies?.some((r) => r.syncStatus === "pending_offline"),
    );
    if (!needsMsgSync && !hasPendingReplies) {
      return msg;
    }
    return {
      ...msg,
      syncStatus: "synced" as const,
      replies: msg.replies?.map((r) =>
        r.syncStatus === "pending_offline"
          ? { ...r, syncStatus: "synced" as const }
          : r,
      ),
    };
  });

  return {
    messages: syncedMessages,
    syncedCount: queue.length,
    remainingQueue: [],
  };
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveMailboxSnapshotToIdb<T>(
  snapshot: T,
): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(snapshot, SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadMailboxSnapshotFromIdb<T>(): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(SNAPSHOT_KEY);
      req.onsuccess = () => {
        const val = (req.result as T | undefined) ?? null;
        db.close();
        resolve(val);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearMailboxSnapshotFromIdb(): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
