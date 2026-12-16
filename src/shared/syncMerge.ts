import { createUuid } from './memoUtils';
import type { Memo, SyncedSnapshotMap } from './types';

const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export interface MergeMemosResult {
  merged: Memo[];
  newSnapshots: SyncedSnapshotMap;
  conflictsCreated: number;
  changedLocally: boolean;
  needsRemoteUpload: boolean;
}

function contentSignature(m: Memo): string {
  return JSON.stringify({
    title: m.title,
    contentHtml: m.contentHtml,
    color: m.color,
    opacity: m.opacity,
    fontSize: m.fontSize,
    isPinned: m.isPinned,
    isLocked: m.isLocked,
    encryptedPayload: m.encryptedPayload,
    deletedAt: m.deletedAt,
  });
}

function parseMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function isDirtySinceSnapshot(
  memo: Memo,
  snap: { revision: number; contentUpdatedAt: string; deletedAt: string | null } | undefined,
): boolean {
  if (!snap) return true;
  return (
    memo.revision !== snap.revision ||
    memo.contentUpdatedAt !== snap.contentUpdatedAt ||
    memo.deletedAt !== snap.deletedAt
  );
}

function applyLocalGeometryIfNewer(winner: Memo, local: Memo): Memo {
  if (parseMs(local.geometryUpdatedAt) >= parseMs(winner.geometryUpdatedAt)) {
    return {
      ...winner,
      geometry: local.geometry,
      isOpenOnDesktop: local.isOpenOnDesktop,
      alwaysOnTop: local.alwaysOnTop,
      geometryUpdatedAt: local.geometryUpdatedAt,
    };
  }
  return winner;
}

export function mergeMemos(
  localMemos: Memo[],
  remoteMemos: Memo[],
  lastSynced: SyncedSnapshotMap,
  nowIso = new Date().toISOString(),
): MergeMemosResult {
  const localMap = new Map(localMemos.map((m) => [m.id, m]));
  const remoteMap = new Map(remoteMemos.map((m) => [m.id, m]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  const merged: Memo[] = [];
  const newSnapshots: SyncedSnapshotMap = {};
  let conflictsCreated = 0;
  let changedLocally = false;
  let needsRemoteUpload = false;

  const nowMs = parseMs(nowIso);

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);
    const snap = lastSynced[id];

    if (local && !remote) {
      // If previously synced and now gone from remote, keep only if local was modified more recently
      if (snap && !isDirtySinceSnapshot(local, snap)) {
        changedLocally = true;
        continue;
      }
      merged.push(local);
      needsRemoteUpload = true;
      continue;
    }

    if (!local && remote) {
      merged.push(remote);
      changedLocally = true;
      continue;
    }

    if (!local || !remote) continue;

    if (contentSignature(local) === contentSignature(remote)) {
      const winner =
        parseMs(local.updatedAt) >= parseMs(remote.updatedAt)
          ? local
          : applyLocalGeometryIfNewer(remote, local);
      merged.push(winner);
      if (local.revision !== winner.revision) changedLocally = true;
      continue;
    }

    const localDirty = isDirtySinceSnapshot(local, snap);
    const remoteDirty = isDirtySinceSnapshot(remote, snap);

    if (localDirty && !remoteDirty) {
      merged.push(local);
      needsRemoteUpload = true;
      continue;
    }

    if (!localDirty && remoteDirty) {
      const adapted = applyLocalGeometryIfNewer(remote, local);
      merged.push(adapted);
      changedLocally = true;
      continue;
    }

    // Both changed since last sync -> keep newer as primary and fork older as conflict backup
    const localNewer = parseMs(local.contentUpdatedAt) >= parseMs(remote.contentUpdatedAt);
    const primaryRaw = localNewer ? local : applyLocalGeometryIfNewer(remote, local);
    const olderRaw = localNewer ? remote : local;

    const primary: Memo = {
      ...primaryRaw,
      revision: Math.max(local.revision, remote.revision) + 1,
      updatedAt: nowIso,
    };
    merged.push(primary);

    // Only create a backup copy if the older version actually has non-deleted content
    if (!olderRaw.deletedAt) {
      const backup: Memo = {
        ...olderRaw,
        id: createUuid(),
        title: `[충돌 백업] ${olderRaw.title ? olderRaw.title : '제목 없음'}`,
        isOpenOnDesktop: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        contentUpdatedAt: nowIso,
        geometryUpdatedAt: nowIso,
        deletedAt: null,
        revision: 1,
      };
      merged.push(backup);
      conflictsCreated++;
    }

    changedLocally = true;
    needsRemoteUpload = true;
  }

  // Prune expired tombstones (> 30 days)
  const pruned = merged.filter((m) => {
    if (!m.deletedAt) return true;
    const delMs = parseMs(m.deletedAt);
    return nowMs - delMs < TOMBSTONE_RETENTION_MS;
  });

  if (pruned.length !== merged.length) {
    needsRemoteUpload = true;
    changedLocally = true;
  }

  for (const m of pruned) {
    newSnapshots[m.id] = {
      revision: m.revision,
      contentUpdatedAt: m.contentUpdatedAt,
      deletedAt: m.deletedAt,
    };
  }

  // Sort active memos by pinned desc, updatedAt desc
  pruned.sort((a, b) => {
    if (Boolean(a.deletedAt) !== Boolean(b.deletedAt)) {
      return a.deletedAt ? 1 : -1;
    }
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return parseMs(b.updatedAt) - parseMs(a.updatedAt);
  });

  return {
    merged: pruned,
    newSnapshots,
    conflictsCreated,
    changedLocally,
    needsRemoteUpload,
  };
}
