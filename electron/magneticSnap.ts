import type { WindowGeometry } from '../src/shared/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MagneticSnapResult {
  x: number;
  y: number;
  snappedX: boolean;
  snappedY: boolean;
}

export function computeMagneticSnap(
  target: Rect,
  workArea: Rect,
  others: Rect[],
  options: { threshold?: number; bypassSnap?: boolean } = {},
): MagneticSnapResult {
  if (options.bypassSnap) {
    return {
      x: Math.round(target.x),
      y: Math.round(target.y),
      snappedX: false,
      snappedY: false,
    };
  }

  const threshold = options.threshold ?? 14;
  const xCandidates: number[] = [
    workArea.x,
    workArea.x + workArea.width - target.width,
  ];
  const yCandidates: number[] = [
    workArea.y,
    workArea.y + workArea.height - target.height,
  ];

  for (const other of others) {
    const verticalOverlap =
      target.y < other.y + other.height + threshold &&
      target.y + target.height > other.y - threshold;
    const horizontalOverlap =
      target.x < other.x + other.width + threshold &&
      target.x + target.width > other.x - threshold;

    if (verticalOverlap) {
      xCandidates.push(
        other.x - target.width, // dock target right to other left
        other.x + other.width, // dock target left to other right
        other.x, // align left edges
        other.x + other.width - target.width, // align right edges
      );
    }

    if (horizontalOverlap) {
      yCandidates.push(
        other.y - target.height, // dock target bottom to other top
        other.y + other.height, // dock target top to other bottom
        other.y, // align top edges
        other.y + other.height - target.height, // align bottom edges
      );
    }
  }

  let bestX = target.x;
  let bestDistX = threshold + 1;
  let snappedX = false;
  for (const cand of xCandidates) {
    const dist = Math.abs(target.x - cand);
    if (dist <= threshold && dist < bestDistX) {
      bestDistX = dist;
      bestX = cand;
      snappedX = true;
    }
  }

  let bestY = target.y;
  let bestDistY = threshold + 1;
  let snappedY = false;
  for (const cand of yCandidates) {
    const dist = Math.abs(target.y - cand);
    if (dist <= threshold && dist < bestDistY) {
      bestDistY = dist;
      bestY = cand;
      snappedY = true;
    }
  }

  return {
    x: Math.round(bestX),
    y: Math.round(bestY),
    snappedX,
    snappedY,
  };
}

export function clampRectToDisplays(rect: Rect, workAreas: Rect[]): Rect {
  if (workAreas.length === 0) return rect;

  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;

  let chosen = workAreas[0];
  let minDist = Infinity;
  for (const area of workAreas) {
    const cx = area.x + area.width / 2;
    const cy = area.y + area.height / 2;
    const inside =
      centerX >= area.x &&
      centerX <= area.x + area.width &&
      centerY >= area.y &&
      centerY <= area.y + area.height;
    if (inside) {
      chosen = area;
      break;
    }
    const dist = Math.hypot(centerX - cx, centerY - cy);
    if (dist < minDist) {
      minDist = dist;
      chosen = area;
    }
  }

  const width = Math.min(Math.max(220, Math.round(rect.width)), chosen.width);
  const height = Math.min(Math.max(180, Math.round(rect.height)), chosen.height);
  const maxX = chosen.x + chosen.width - width;
  const maxY = chosen.y + chosen.height - height;
  const x = Math.min(Math.max(chosen.x, Math.round(rect.x)), maxX);
  const y = Math.min(Math.max(chosen.y, Math.round(rect.y)), maxY);

  return { x, y, width, height };
}

export function computeAutoArrangeLayout(
  items: Array<{
    id: string;
    width: number;
    height: number;
    isPinned: boolean;
    updatedAt: string;
  }>,
  workArea: Rect,
  side: 'right' | 'left' = 'right',
): Array<{ id: string; geometry: WindowGeometry }> {
  if (items.length === 0) return [];

  const margin = 16;
  const gap = 12;

  const sorted = [...items].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });

  const results: Array<{ id: string; geometry: WindowGeometry }> = [];
  let colIndex = 0;
  let cursorY = workArea.y + margin;
  let currentColWidth = 0;
  let colAnchorX =
    side === 'right' ? workArea.x + workArea.width - margin : workArea.x + margin;

  for (const item of sorted) {
    const w = Math.min(Math.max(220, Math.round(item.width)), workArea.width - margin * 2);
    const h = Math.min(Math.max(180, Math.round(item.height)), workArea.height - margin * 2);

    if (cursorY + h > workArea.y + workArea.height - margin && cursorY > workArea.y + margin) {
      colIndex++;
      cursorY = workArea.y + margin;
      if (side === 'right') {
        colAnchorX -= currentColWidth + gap;
      } else {
        colAnchorX += currentColWidth + gap;
      }
      currentColWidth = 0;
    }

    let x = side === 'right' ? colAnchorX - w : colAnchorX;
    // Wrap if columns exceed screen width
    if (x < workArea.x + margin) {
      x = workArea.x + margin + ((colIndex * 24) % Math.max(40, workArea.width - w - margin * 2));
    } else if (x + w > workArea.x + workArea.width - margin) {
      x = workArea.x + workArea.width - margin - w - ((colIndex * 24) % 80);
    }

    const y = Math.min(cursorY, workArea.y + workArea.height - margin - h);

    results.push({
      id: item.id,
      geometry: {
        x: Math.round(x),
        y: Math.round(y),
        width: w,
        height: h,
      },
    });

    currentColWidth = Math.max(currentColWidth, w);
    cursorY = y + h + gap;
  }

  return results;
}
