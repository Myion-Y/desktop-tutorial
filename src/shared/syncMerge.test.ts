import { describe, expect, it } from 'vitest';
import { createNewMemo } from './memoUtils';
import { mergeMemos } from './syncMerge';
import type { SyncedSnapshotMap } from './types';

describe('mergeMemos', () => {
  it('merges disjoint local and remote memos without data loss', () => {
    const local = createNewMemo({ id: 'a', title: '로컬 메모' });
    const remote = createNewMemo({ id: 'b', title: '모바일 메모' });

    const res = mergeMemos([local], [remote], {});
    expect(res.merged.map((m) => m.id).sort()).toEqual(['a', 'b']);
    expect(res.conflictsCreated).toBe(0);
    expect(res.changedLocally).toBe(true);
    expect(res.needsRemoteUpload).toBe(true);
  });

  it('preserves local desktop geometry when remote edits only content', () => {
    const baseTime = '2026-12-16T01:00:00.000Z';
    const localGeoTime = '2026-12-16T01:05:00.000Z';
    const remoteContentTime = '2026-12-16T01:10:00.000Z';

    const local = createNewMemo({
      id: 'm1',
      title: '원본 제목',
      contentHtml: '<p>원본</p>',
      geometry: { x: 800, y: 200, width: 320, height: 340 },
      isOpenOnDesktop: true,
      updatedAt: localGeoTime,
      contentUpdatedAt: baseTime,
      geometryUpdatedAt: localGeoTime,
      revision: 1,
    });

    const remote = createNewMemo({
      id: 'm1',
      title: '모바일 수정 제목',
      contentHtml: '<p>모바일에서 수정</p>',
      geometry: { x: 100, y: 100, width: 300, height: 320 },
      isOpenOnDesktop: false,
      updatedAt: remoteContentTime,
      contentUpdatedAt: remoteContentTime,
      geometryUpdatedAt: baseTime,
      revision: 2,
    });

    const snap: SyncedSnapshotMap = {
      m1: { revision: 1, contentUpdatedAt: baseTime, deletedAt: null },
    };

    const res = mergeMemos([local], [remote], snap);
    expect(res.conflictsCreated).toBe(0);
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].title).toBe('모바일 수정 제목');
    expect(res.merged[0].geometry).toEqual({ x: 800, y: 200, width: 320, height: 340 });
    expect(res.merged[0].isOpenOnDesktop).toBe(true);
  });

  it('creates a conflict backup copy when both sides edit content since last sync', () => {
    const t0 = '2026-12-16T01:00:00.000Z';
    const tLocal = '2026-12-16T01:10:00.000Z';
    const tRemote = '2026-12-16T01:15:00.000Z';

    const local = createNewMemo({
      id: 'c1',
      title: 'PC 수정본',
      contentHtml: '<p>PC 내용</p>',
      updatedAt: tLocal,
      contentUpdatedAt: tLocal,
      revision: 2,
    });
    const remote = createNewMemo({
      id: 'c1',
      title: '모바일 수정본',
      contentHtml: '<p>모바일 내용</p>',
      updatedAt: tRemote,
      contentUpdatedAt: tRemote,
      revision: 2,
    });
    const snap: SyncedSnapshotMap = {
      c1: { revision: 1, contentUpdatedAt: t0, deletedAt: null },
    };

    const res = mergeMemos([local], [remote], snap);
    expect(res.conflictsCreated).toBe(1);
    expect(res.merged).toHaveLength(2);
    const primary = res.merged.find((m) => m.id === 'c1');
    const backup = res.merged.find((m) => m.id !== 'c1');
    expect(primary?.title).toBe('모바일 수정본');
    expect(backup?.title).toBe('[충돌 백업] PC 수정본');
    expect(backup?.contentHtml).toBe('<p>PC 내용</p>');
  });

  it('prunes tombstones older than 30 days', () => {
    const oldDelete = createNewMemo({
      id: 'old-del',
      deletedAt: '2026-10-01T00:00:00.000Z',
    });
    const recentDelete = createNewMemo({
      id: 'recent-del',
      deletedAt: '2026-12-10T00:00:00.000Z',
    });

    const res = mergeMemos([oldDelete, recentDelete], [], {}, '2026-12-16T00:00:00.000Z');
    expect(res.merged.map((m) => m.id)).toEqual(['recent-del']);
  });
});
