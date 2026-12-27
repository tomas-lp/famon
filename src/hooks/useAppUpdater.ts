import { useCallback, useEffect, useRef, useState } from 'react';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { getAppVersion, isTauri, listenCheckUpdates } from '../lib/tauriBridge';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'up-to-date'
  | 'error';

export interface AppUpdaterState {
  status: UpdateStatus;
  currentVersion: string | null;
  availableVersion: string | null;
  releaseNotes: string | null;
  progress: number | null;
  error: string | null;
  autoUpdatingOnStartup: boolean;
  dismissed: boolean;
  checkForUpdates: (source?: 'manual' | 'background') => Promise<void>;
  installUpdate: () => Promise<void>;
  dismissBanner: () => void;
}

const BACKGROUND_CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const FOCUS_CHECK_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

export function useAppUpdater(): AppUpdaterState {
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [releaseNotes, setReleaseNotes] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoUpdatingOnStartup, setAutoUpdatingOnStartup] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const pendingUpdateRef = useRef<Update | null>(null);
  const busyRef = useRef(false);
  const startupCheckedRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const dismissedVersionRef = useRef<string | null>(null);
  const upToDateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const replacePendingUpdate = useCallback((next: Update | null) => {
    const prev = pendingUpdateRef.current;
    if (prev && prev !== next) {
      void prev.close().catch(() => {});
    }
    pendingUpdateRef.current = next;
  }, []);

  const runDownloadAndInstall = useCallback(
    async (update: Update, isStartupAuto: boolean) => {
      busyRef.current = true;
      setAutoUpdatingOnStartup(isStartupAuto);
      setAvailableVersion(update.version);
      setReleaseNotes(update.body ?? null);
      setDismissed(false);
      setError(null);
      setProgress(0);
      setStatus('downloading');

      let totalBytes: number | null = null;
      let downloadedBytes = 0;

      try {
        await update.downloadAndInstall((event) => {
          if (event.event === 'Started') {
            totalBytes = event.data.contentLength ?? null;
            downloadedBytes = 0;
            setProgress(totalBytes ? 0 : null);
          } else if (event.event === 'Progress') {
            downloadedBytes += event.data.chunkLength;
            if (totalBytes && totalBytes > 0) {
              setProgress(Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
            }
          } else if (event.event === 'Finished') {
            setProgress(100);
            setStatus('installing');
          }
        });

        setStatus('installing');
        replacePendingUpdate(null);
        await relaunch();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'No se pudo descargar la actualización';
        console.warn('Update download/install failed:', err);
        setAutoUpdatingOnStartup(false);
        setError(message);
        replacePendingUpdate(null);
        // Keep the update available so the user can retry cleanly from the banner
        setStatus('available');
      } finally {
        busyRef.current = false;
      }
    },
    [replacePendingUpdate],
  );

  const checkForUpdates = useCallback(
    async (source: 'manual' | 'background' = 'manual') => {
      if (!isTauri() || busyRef.current) return;

      if (upToDateTimerRef.current) {
        clearTimeout(upToDateTimerRef.current);
        upToDateTimerRef.current = null;
      }

      busyRef.current = true;
      lastCheckAtRef.current = Date.now();

      if (source === 'manual') {
        setStatus('checking');
        setError(null);
        setDismissed(false);
      }

      try {
        const update = await check();
        if (update) {
          replacePendingUpdate(update);
          setAvailableVersion(update.version);
          setReleaseNotes(update.body ?? null);
          setAutoUpdatingOnStartup(false);
          setError(null);
          setStatus('available');

          if (source === 'manual' || dismissedVersionRef.current !== update.version) {
            setDismissed(false);
          }
        } else {
          replacePendingUpdate(null);
          setAvailableVersion(null);
          setReleaseNotes(null);
          if (source === 'manual') {
            setStatus('up-to-date');
            upToDateTimerRef.current = setTimeout(() => {
              setStatus((curr) => (curr === 'up-to-date' ? 'idle' : curr));
            }, 5000);
          } else {
            setStatus((curr) => (curr === 'available' ? 'idle' : curr));
          }
        }
      } catch (err) {
        console.warn('Update check failed:', err);
        if (source === 'manual') {
          setError(
            err instanceof Error ? err.message : 'No se pudo comprobar si hay actualizaciones',
          );
          setStatus('error');
        }
      } finally {
        busyRef.current = false;
      }
    },
    [replacePendingUpdate],
  );

  const installUpdate = useCallback(async () => {
    if (!isTauri() || busyRef.current) return;

    let update = pendingUpdateRef.current;
    if (!update) {
      busyRef.current = true;
      setStatus('checking');
      setError(null);
      try {
        update = await check();
        if (update) {
          replacePendingUpdate(update);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error al buscar actualización');
        setStatus('error');
        busyRef.current = false;
        return;
      } finally {
        busyRef.current = false;
      }
    }

    if (!update) {
      setStatus('up-to-date');
      return;
    }

    await runDownloadAndInstall(update, false);
  }, [replacePendingUpdate, runDownloadAndInstall]);

  const dismissBanner = useCallback(() => {
    if (availableVersion) {
      dismissedVersionRef.current = availableVersion;
    }
    setDismissed(true);
  }, [availableVersion]);

  // Read current app version & listen for system tray "Buscar actualizaciones"
  useEffect(() => {
    if (!isTauri()) return;
    void getAppVersion().then(setCurrentVersion);

    let unlistenTray: (() => void) | null = null;
    void listenCheckUpdates(() => {
      void checkForUpdates('manual');
    }).then((fn) => {
      unlistenTray = fn;
    });

    return () => {
      unlistenTray?.();
    };
  }, [checkForUpdates]);

  // Startup auto-download + periodic background checks while app stays open
  useEffect(() => {
    if (!isTauri() || import.meta.env.DEV) return;

    if (!startupCheckedRef.current) {
      startupCheckedRef.current = true;
      void (async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          if (attempt > 0) {
            await new Promise((r) => window.setTimeout(r, 5000));
          }
          if (busyRef.current) return;
          busyRef.current = true;
          lastCheckAtRef.current = Date.now();
          try {
            const update = await check();
            if (update) {
              replacePendingUpdate(update);
              busyRef.current = false;
              await runDownloadAndInstall(update, true);
              return;
            }
            busyRef.current = false;
            return;
          } catch (err) {
            console.warn(`Startup update check attempt ${attempt + 1} failed:`, err);
            busyRef.current = false;
          }
        }
      })();
    }

    const intervalId = window.setInterval(() => {
      void checkForUpdates('background');
    }, BACKGROUND_CHECK_INTERVAL_MS);

    const handleResume = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastCheckAtRef.current >= FOCUS_CHECK_COOLDOWN_MS) {
        void checkForUpdates('background');
      }
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      if (upToDateTimerRef.current) {
        clearTimeout(upToDateTimerRef.current);
      }
    };
  }, [checkForUpdates, replacePendingUpdate, runDownloadAndInstall]);

  // Release Rust update handle on unmount
  useEffect(() => {
    return () => {
      replacePendingUpdate(null);
    };
  }, [replacePendingUpdate]);

  return {
    status,
    currentVersion,
    availableVersion,
    releaseNotes,
    progress,
    error,
    autoUpdatingOnStartup,
    dismissed,
    checkForUpdates,
    installUpdate,
    dismissBanner,
  };
}
