import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { disable as disableAutostart, enable as enableAutostart, isEnabled as isAutostartEnabled } from '@tauri-apps/plugin-autostart';
import type { HouseHitbox, SystemActivity, WindowSettings } from '../types/famon';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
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
