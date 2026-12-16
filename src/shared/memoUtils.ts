import type { AppSettings, Memo, MemoColorId, WindowGeometry } from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  defaultFontSize: 15,
  defaultColor: 'butter',
  magneticSnap: true,
  launchAtLogin: false,
  autoSyncEnabled: true,
  syncIntervalSec: 120,
  googleDesktopClientId: '',
  googleWebClientId: '',
};

export function createUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 0.96;
  return Math.min(1, Math.max(0.35, Math.round(value * 100) / 100));
}

export const ALLOWED_FONT_SIZES = [13, 15, 17, 20] as const;

export function normalizeFontSize(value: number): number {
  if (!Number.isFinite(value)) return 15;
  let closest: number = ALLOWED_FONT_SIZES[1];
  let bestDist = Infinity;
  for (const s of ALLOWED_FONT_SIZES) {
    const dist = Math.abs(s - value);
    if (dist < bestDist) {
      bestDist = dist;
      closest = s;
    }
  }
  return closest;
}

export function createNewMemo(
  overrides: Partial<Memo> & { color?: MemoColorId; geometry?: Partial<WindowGeometry> } = {},
): Memo {
  const now = new Date().toISOString();
  const baseGeometry: WindowGeometry = {
    x: 120,
    y: 120,
    width: 300,
    height: 320,
    ...overrides.geometry,
  };
  const contentHtml = overrides.contentHtml ?? '<p></p>';
  const plainText = overrides.plainText ?? extractPlainText(contentHtml);

  return {
    id: overrides.id ?? createUuid(),
    title: overrides.title ?? '',
    contentHtml,
    plainText,
    color: overrides.color ?? 'butter',
    opacity: clampOpacity(overrides.opacity ?? 0.96),
    fontSize: normalizeFontSize(overrides.fontSize ?? 15),
    alwaysOnTop: overrides.alwaysOnTop ?? false,
    isOpenOnDesktop: overrides.isOpenOnDesktop ?? true,
    isPinned: overrides.isPinned ?? false,
    geometry: baseGeometry,
    isLocked: overrides.isLocked ?? false,
    encryptedPayload: overrides.encryptedPayload ?? null,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    contentUpdatedAt: overrides.contentUpdatedAt ?? now,
    geometryUpdatedAt: overrides.geometryUpdatedAt ?? now,
    deletedAt: overrides.deletedAt ?? null,
    revision: overrides.revision ?? 1,
  };
}

export function extractPlainText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h1|h2|h3|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getChecklistStats(html: string): { total: number; done: number } {
  if (!html) return { total: 0, done: 0 };
  const taskMatches = html.match(/<li\b[^>]*data-type=["']taskItem["'][^>]*>/gi) ?? [];
  if (taskMatches.length === 0) return { total: 0, done: 0 };
  let done = 0;
  for (const tag of taskMatches) {
    if (/data-checked=["']true["']/i.test(tag)) {
      done++;
    }
  }
  return { total: taskMatches.length, done };
}

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'u',
  's',
  'em',
  'i',
  'ul',
  'ol',
  'li',
  'label',
  'input',
  'div',
  'span',
  'code',
]);

export function sanitizeMemoHtml(html: string): string {
  if (!html) return '<p></p>';
  // Remove script/style/iframe blocks completely
  const stripped = html
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*\/?>/gi, '');

  return stripped.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, (full, rawTag, rawAttrs = '') => {
    const tag = String(rawTag).toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return '';
    }
    if (full.startsWith('</')) {
      return `</${tag}>`;
    }
    const keptAttrs: string[] = [];
    if (tag === 'ul') {
      const dataType = rawAttrs.match(/data-type\s*=\s*["']taskList["']/i);
      if (dataType) keptAttrs.push('data-type="taskList"');
    } else if (tag === 'li') {
      const dataType = rawAttrs.match(/data-type\s*=\s*["']taskItem["']/i);
      const dataChecked = rawAttrs.match(/data-checked\s*=\s*["'](true|false)["']/i);
      if (dataType) keptAttrs.push('data-type="taskItem"');
      if (dataChecked) keptAttrs.push(`data-checked="${dataChecked[1].toLowerCase()}"`);
    } else if (tag === 'input') {
      keptAttrs.push('type="checkbox"');
      if (/\bchecked\b/i.test(rawAttrs)) keptAttrs.push('checked="checked"');
    } else if (tag === 'span') {
      const fontSize = rawAttrs.match(/font-size\s*:\s*(\d{1,2}px)/i);
      if (fontSize) keptAttrs.push(`style="font-size: ${fontSize[1]}"`);
    }
    const selfClose = tag === 'br' || tag === 'input' ? ' /' : '';
    const attrStr = keptAttrs.length > 0 ? ` ${keptAttrs.join(' ')}` : '';
    return `<${tag}${attrStr}${selfClose}>`;
  });
}

export function formatRelativeTimeKo(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffMs = Date.now() - ts;
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 45) return '방금 전';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  const d = new Date(ts);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay && diffHour < 24) {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `오늘 ${hh}:${mm}`;
  }
  if (d.getFullYear() === now.getFullYear()) {
    return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  }
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}
