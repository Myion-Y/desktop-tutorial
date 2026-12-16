import { useEffect, useState } from 'react';
import { getBridge } from './platform/bridge';
import { DEFAULT_SETTINGS } from './shared/memoUtils';
import type { AppSettings, Memo, SyncStatus } from './shared/types';
import { ManagerView } from './views/ManagerView';
import { StickyNoteView } from './views/StickyNoteView';

function parseHashRoute(hash: string): { view: 'note'; noteId: string } | { view: 'manager' } {
  const clean = hash.replace(/^#\/?/, '');
  if (clean.startsWith('note/')) {
    const noteId = clean.slice(5).trim();
    if (noteId) return { view: 'note', noteId };
  }
  return { view: 'manager' };
}

export function App() {
  const bridge = getBridge();
  const [memos, setMemos] = useState<Memo[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    state: 'idle',
    lastSyncedAt: null,
    userEmail: null,
    isConnected: false,
    errorMessage: null,
    pendingChanges: 0,
  });
  const [hasDesktopClientSecret, setHasDesktopClientSecret] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [route, setRoute] = useState(() => parseHashRoute(window.location.hash));
  const [systemDark, setSystemDark] = useState(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    let active = true;
    void bridge.getInitialState().then((snap) => {
      if (!active) return;
      setMemos(snap.memos);
      setSettings(snap.settings);
      setSyncStatus(snap.syncStatus);
      setHasDesktopClientSecret(Boolean(snap.hasDesktopClientSecret));
      setLoaded(true);
    });

    const unsubState = bridge.onStateChanged((payload) => {
      setMemos(payload.memos);
      setSettings(payload.settings);
    });
    const unsubSync = bridge.onSyncStatusChanged((status) => {
      setSyncStatus(status);
    });

    return () => {
      active = false;
      unsubState();
      unsubSync();
    };
  }, [bridge]);

  const isDark =
    settings.theme === 'dark' || (settings.theme === 'system' && systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  }, [isDark]);

  if (!loaded) {
    return null;
  }

  if (route.view === 'note') {
    const memo = memos.find((m) => m.id === route.noteId && !m.deletedAt);
    return <StickyNoteView memo={memo} isDark={isDark} syncStatus={syncStatus} />;
  }

  return (
    <ManagerView
      memos={memos}
      settings={settings}
      syncStatus={syncStatus}
      hasDesktopClientSecret={hasDesktopClientSecret}
      isDark={isDark}
    />
  );
}
