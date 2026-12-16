import { describe, expect, it } from 'vitest';
import {
  clampRectToDisplays,
  computeAutoArrangeLayout,
  computeMagneticSnap,
  type Rect,
} from './magneticSnap';

const workArea: Rect = { x: 0, y: 0, width: 1920, height: 1040 };

describe('magneticSnap', () => {
  it('snaps to workArea edges within threshold', () => {
    const res = computeMagneticSnap(
      { x: 9, y: 12, width: 300, height: 320 },
      workArea,
      [],
      { threshold: 14 },
    );
    expect(res).toEqual({ x: 0, y: 0, snappedX: true, snappedY: true });
  });

  it('snaps to right and bottom edges of workArea', () => {
    const res = computeMagneticSnap(
      { x: 1612, y: 712, width: 300, height: 320 },
      workArea,
      [],
      { threshold: 14 },
    );
    expect(res).toEqual({ x: 1620, y: 720, snappedX: true, snappedY: true });
  });

  it('docks next to an adjacent sticky note and aligns top edge', () => {
    const other: Rect = { x: 500, y: 200, width: 300, height: 320 };
    const res = computeMagneticSnap(
      { x: 808, y: 207, width: 300, height: 320 },
      workArea,
      [other],
      { threshold: 14 },
    );
    expect(res).toEqual({ x: 800, y: 200, snappedX: true, snappedY: true });
  });

  it('bypasses snapping when bypassSnap is true (Shift held)', () => {
    const res = computeMagneticSnap(
      { x: 9, y: 11, width: 300, height: 320 },
      workArea,
      [],
      { threshold: 14, bypassSnap: true },
    );
    expect(res).toEqual({ x: 9, y: 11, snappedX: false, snappedY: false });
  });

  it('clamps off-screen window coordinates back onto available display', () => {
    const clamped = clampRectToDisplays(
      { x: 3200, y: -400, width: 300, height: 320 },
      [workArea],
    );
    expect(clamped).toEqual({ x: 1620, y: 0, width: 300, height: 320 });
  });

  it('auto-arranges multiple notes without overlaps inside workArea', () => {
    const items = Array.from({ length: 5 }, (_, i) => ({
      id: `n${i}`,
      width: 300,
      height: 320,
      isPinned: i === 4,
      updatedAt: `2026-12-16T0${i}:00:00.000Z`,
    }));

    const arranged = computeAutoArrangeLayout(items, workArea, 'right');
    expect(arranged).toHaveLength(5);
    // Pinned item should come first (top-right slot)
    expect(arranged[0].id).toBe('n4');

    for (let i = 0; i < arranged.length; i++) {
      const a = arranged[i].geometry;
      expect(a.x).toBeGreaterThanOrEqual(workArea.x);
      expect(a.y).toBeGreaterThanOrEqual(workArea.y);
      expect(a.x + a.width).toBeLessThanOrEqual(workArea.x + workArea.width);
      expect(a.y + a.height).toBeLessThanOrEqual(workArea.y + workArea.height);
      for (let j = i + 1; j < arranged.length; j++) {
        const b = arranged[j].geometry;
        const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });
});
