import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { disable as disableAutostart, enable as enableAutostart, isEnabled as isAutostartEnabled } from '@tauri-apps/plugin-autostart';
import type { HouseHitbox, SystemActivity, WindowSettings } from '../types/famon';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export type AppStageMode = 'compact' | 'login' | 'expanded';

export const DESIGN_STAGE_SIZES: Record<AppStageMode, { width: number; height: number }> = {
  compact: { width: 440, height: 340 },
  login: { width: 420, height: 500 },
  expanded: { width: 1020, height: 660 },
};

const REF_WORK_WIDTH = 1920;
const REF_WORK_HEIGHT = 1040;
const MIN_UI_SCALE = 0.65;
const MAX_UI_SCALE = 1.25;
const HARD_MIN_UI_SCALE = 0.45;

export interface WebStageLayout {
  width: number;
  height: number;
  uiScale: number;
  fontScale: number;
}

/**
 * Mirrors Rust's monitor work-area normalization for browser (non-Tauri) viewports
 * so the app keeps proportional, readable sizing across 1280x720, 1366x768, 1920x1080, and 2560x1440.
 */
export function computeWebStageLayout(
  viewportW: number,
  viewportH: number,
  mode: AppStageMode,
): WebStageLayout {
  const safeW = Math.max(viewportW || REF_WORK_WIDTH, 320);
  const safeH = Math.max(viewportH || REF_WORK_HEIGHT, 240);
  const base = DESIGN_STAGE_SIZES[mode];

  const rawRatio = Math.max(0.2, Math.min(safeW / REF_WORK_WIDTH, safeH / REF_WORK_HEIGHT));
  let desiredScale = Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, Math.pow(rawRatio, 0.6)));

  if (Math.abs(desiredScale - 1) <= 0.03) {
    desiredScale = 1;
  } else {
    desiredScale = Math.round(desiredScale * 50) / 50;
  }

  const pad = 16;
  const maxW = Math.max(240, Math.min(safeW - pad * 2, safeW * 0.94));
  const maxH = Math.max(200, Math.min(safeH - pad * 2, safeH * 0.92));

  const fitActive = Math.min(maxW / base.width, maxH / base.height);
  const fitExpanded = Math.min(
    maxW / DESIGN_STAGE_SIZES.expanded.width,
    maxH / DESIGN_STAGE_SIZES.expanded.height,
  );
  const unifiedCap = Math.min(fitActive, Math.max(MIN_UI_SCALE, fitExpanded));
  const targetScale = Math.min(
    MAX_UI_SCALE,
    Math.max(HARD_MIN_UI_SCALE, Math.min(desiredScale, unifiedCap, fitActive)),
  );

  const width = Math.max(200, Math.min(safeW - 8, Math.ceil(base.width * targetScale)));
  const height = Math.max(160, Math.min(safeH - 8, Math.ceil(base.height * targetScale)));
  const uiScale = Math.min(targetScale, width / base.width, height / base.height);
  const fontScale = Math.min(1.12, Math.max(0.85, uiScale));

  return { width, height, uiScale, fontScale };
}

export async function setLoginMode(loginMode: boolean): Promise<WindowSettings | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<WindowSettings>('set_login_mode', { loginMode });
  } catch (e) {
    console.warn('set_login_mode failed:', e);
    return null;
  }
}

export async function setWindowExpanded(expanded: boolean): Promise<WindowSettings | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<WindowSettings>('set_expanded', { expanded });
  } catch (e) {
    console.warn('set_expanded failed:', e);
    return null;
  }
}

export async function setAlwaysOnTop(onTop: boolean): Promise<WindowSettings | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<WindowSettings>('set_always_on_top', { onTop });
  } catch (e) {
    console.warn('set_always_on_top failed:', e);
    return null;
  }
}

export async function setPrivacyPaused(paused: boolean): Promise<WindowSettings | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<WindowSettings>('set_privacy_paused', { paused });
  } catch (e) {
    console.warn('set_privacy_paused failed:', e);
    return null;
  }
}

export async function setClickThrough(enabled: boolean): Promise<WindowSettings | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<WindowSettings>('set_click_through', { enabled });
  } catch (e) {
    console.warn('set_click_through failed:', e);
    return null;
  }
}

export async function setHouseHitbox(hitbox: HouseHitbox): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke('set_house_hitbox', { hitbox });
  } catch {
    // ignore
  }
}

export async function getWindowSettings(): Promise<WindowSettings | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<WindowSettings>('get_window_settings');
  } catch {
    return null;
  }
}

export async function getSystemActivity(): Promise<SystemActivity | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<SystemActivity | null>('get_system_activity');
  } catch {
    return null;
  }
}

export async function startWindowDrag(): Promise<void> {
  if (!isTauri()) return;
  try {
    await getCurrentWindow().startDragging();
  } catch (e) {
    console.warn('startDragging failed:', e);
  }
}

export async function listenSettingsChanged(
  cb: (settings: WindowSettings) => void,
): Promise<UnlistenFn | null> {
  if (!isTauri()) return null;
  try {
    return await listen<WindowSettings>('famon://settings-changed', (event) => {
      cb(event.payload);
    });
  } catch {
    return null;
  }
}

export async function listenActivityChanged(
  cb: (activity: SystemActivity) => void,
): Promise<UnlistenFn | null> {
  if (!isTauri()) return null;
  try {
    return await listen<SystemActivity>('famon://activity-changed', (event) => {
      cb(event.payload);
    });
  } catch {
    return null;
  }
}

export async function listenWidgetHover(
  cb: (hovered: boolean) => void,
): Promise<UnlistenFn | null> {
  if (!isTauri()) return null;
  try {
    return await listen<boolean>('famon://widget-hover', (event) => {
      cb(Boolean(event.payload));
    });
  } catch {
    return null;
  }
}

export async function listenCheckUpdates(cb: () => void): Promise<UnlistenFn | null> {
  if (!isTauri()) return null;
  try {
    return await listen('famon://check-updates', () => {
      cb();
    });
  } catch {
    return null;
  }
}

export async function getAppVersion(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await getVersion();
  } catch {
    return null;
  }
}

export async function getAutostart(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    return await isAutostartEnabled();
  } catch {
    return false;
  }
}

export async function toggleAutostart(enable: boolean): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    if (enable) {
      await enableAutostart();
    } else {
      await disableAutostart();
    }
    return await isAutostartEnabled();
  } catch (e) {
    console.warn('autostart toggle failed:', e);
    return false;
  }
}
