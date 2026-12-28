mod activity;

use activity::{ActivityTracker, SystemActivity};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewWindow, WindowEvent,
};

const COMPACT_WIDTH: f64 = 440.0;
const COMPACT_HEIGHT: f64 = 340.0;
const LOGIN_WIDTH: f64 = 420.0;
const LOGIN_HEIGHT: f64 = 500.0;
const EXPANDED_WIDTH: f64 = 1020.0;
const EXPANDED_HEIGHT: f64 = 660.0;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HouseHitbox {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Default for HouseHitbox {
    fn default() -> Self {
        Self {
            x: 24.0,
            y: 20.0,
            width: COMPACT_WIDTH - 48.0,
            height: COMPACT_HEIGHT - 44.0,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowSettings {
    pub expanded: bool,
    pub always_on_top: bool,
    pub privacy_paused: bool,
    pub click_through_enabled: bool,
}

#[derive(Debug, Clone, Copy)]
struct CachedWinGeometry {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    scale: f64,
}

struct SharedState {
    expanded: bool,
    login_mode: bool,
    always_on_top: bool,
    privacy_paused: bool,
    click_through_enabled: bool,
    is_ignoring_cursor: bool,
    hitbox: HouseHitbox,
    cached_geom: Option<CachedWinGeometry>,
    cached_activity: Option<SystemActivity>,
}

impl Default for SharedState {
    fn default() -> Self {
        Self {
            expanded: false,
            login_mode: true,
            always_on_top: true,
            privacy_paused: false,
            click_through_enabled: true,
            is_ignoring_cursor: false,
            hitbox: HouseHitbox::default(),
            cached_geom: None,
            cached_activity: None,
        }
    }
}

type AppState = Arc<Mutex<SharedState>>;

/// Check if point (x, y) in logical window coordinates is inside the
/// top-down 3/4 rectangular room silhouette (with small margin for border).
fn point_in_house(x: f64, y: f64, hb: HouseHitbox) -> bool {
    let margin = 10.0;
    x >= hb.x - margin
        && x <= hb.x + hb.width + margin
        && y >= hb.y - margin
        && y <= hb.y + hb.height + margin
}

fn refresh_cached_geom(window: &WebviewWindow, state: &AppState) {
    if let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) {
        let scale = window.scale_factor().unwrap_or(1.0);
        state.lock().unwrap().cached_geom = Some(CachedWinGeometry {
            x: pos.x as f64,
            y: pos.y as f64,
            w: size.width as f64,
            h: size.height as f64,
            scale,
        });
    }
}

fn apply_window_mode(
    window: &WebviewWindow,
    state: &AppState,
    expanded: bool,
    login_mode: bool,
    always_on_top: bool,
) {
    let prev_pos = window.outer_position().ok();
    let prev_size = window.outer_size().ok();
    let scale = window.scale_factor().unwrap_or(1.0);

    let (target_w, target_h) = if login_mode {
        (LOGIN_WIDTH, LOGIN_HEIGHT)
    } else if expanded {
        (EXPANDED_WIDTH, EXPANDED_HEIGHT)
    } else {
        (COMPACT_WIDTH, COMPACT_HEIGHT)
    };

    if let (Some(pos), Some(size)) = (prev_pos, prev_size) {
        let cx = (pos.x as f64) / scale + (size.width as f64) / (2.0 * scale);
        let cy = (pos.y as f64) / scale + (size.height as f64) / (2.0 * scale);
        let mut new_x = cx - target_w / 2.0;
        let mut new_y = cy - target_h / 2.0;

        if let Ok(Some(monitor)) = window.current_monitor() {
            let m_pos = monitor.position();
            let m_size = monitor.size();
            let m_scale = monitor.scale_factor();
            let min_x = (m_pos.x as f64) / m_scale + 8.0;
            let min_y = (m_pos.y as f64) / m_scale + 28.0;
            let max_x = min_x + (m_size.width as f64) / m_scale - target_w - 16.0;
            let max_y = min_y + (m_size.height as f64) / m_scale - target_h - 48.0;
            new_x = new_x.clamp(min_x, max_x.max(min_x));
            new_y = new_y.clamp(min_y, max_y.max(min_y));
        }

        let _ = window.set_size(LogicalSize::new(target_w, target_h));
        let _ = window.set_position(LogicalPosition::new(new_x, new_y));
    } else {
        let _ = window.set_size(LogicalSize::new(target_w, target_h));
    }

    if login_mode || expanded {
        let _ = window.set_ignore_cursor_events(false);
        let _ = window.set_always_on_top(always_on_top);
        let _ = window.set_always_on_bottom(false);
        let _ = window.show();
        let _ = window.set_focus();
    } else {
        let _ = window.set_always_on_top(always_on_top);
        let _ = window.set_always_on_bottom(!always_on_top);
    }

    refresh_cached_geom(window, state);
}

/// Polls system activity strictly on a dedicated background thread (never on the UI thread!),
/// caches the result, and emits an event to the frontend only when something actually changes.
fn spawn_activity_poller(app: AppHandle, state: AppState) {
    thread::spawn(move || {
        // Brief delay on boot so window renders smoothly first
        thread::sleep(Duration::from_secs(2));
        let mut tracker = ActivityTracker::new();
        loop {
            let paused = state.lock().unwrap().privacy_paused;
            if paused {
                tracker.reset();
            } else {
                let detected = tracker.poll();
                let changed = {
                    let mut s = state.lock().unwrap();
                    let is_diff = s
                        .cached_activity
                        .as_ref()
                        .is_none_or(|prev| !prev.same_display_state(&detected));
                    if is_diff {
                        s.cached_activity = Some(detected.clone());
                    }
                    is_diff
                };
                if changed {
                    let _ = app.emit("famon://activity-changed", &detected);
                }
            }
            thread::sleep(Duration::from_secs(8));
        }
    });
}

/// Lightweight cursor hit-tester using cached window geometry (updated via WindowEvent)
/// so we avoid spamming synchronous AppKit geometry queries onto the macOS main thread.
/// Also emits `famon://widget-hover` on hover state transitions so compact-widget translucency
/// works reliably even while the window is unfocused or click-through is enabled.
fn spawn_cursor_hit_tester(app: AppHandle, state: AppState) {
    thread::spawn(move || {
        let mut last_hovered = false;
        loop {
            thread::sleep(Duration::from_millis(90));

            let (expanded, login_mode, click_through, currently_ignoring, hitbox, cached_geom) = {
                let s = state.lock().unwrap();
                (
                    s.expanded,
                    s.login_mode,
                    s.click_through_enabled,
                    s.is_ignoring_cursor,
                    s.hitbox,
                    s.cached_geom,
                )
            };

            let Some(window) = app.get_webview_window("main") else {
                continue;
            };

            if login_mode || expanded {
                if currently_ignoring {
                    let _ = window.set_ignore_cursor_events(false);
                    state.lock().unwrap().is_ignoring_cursor = false;
                }
                if last_hovered {
                    last_hovered = false;
                    let _ = app.emit("famon://widget-hover", false);
                }
                continue;
            }

            if !click_through && currently_ignoring {
                let _ = window.set_ignore_cursor_events(false);
                state.lock().unwrap().is_ignoring_cursor = false;
            }

            let geom = match cached_geom {
                Some(g) => g,
                None => {
                    refresh_cached_geom(&window, &state);
                    continue;
                }
            };

            let Ok(cursor) = window.cursor_position() else {
                continue;
            };

            let local_x = (cursor.x - geom.x) / geom.scale;
            let local_y = (cursor.y - geom.y) / geom.scale;
            let w = geom.w / geom.scale;
            let h = geom.h / geom.scale;

            let in_window = local_x >= 0.0 && local_y >= 0.0 && local_x <= w && local_y <= h;
            let in_house = in_window && point_in_house(local_x, local_y, hitbox);

            if in_house != last_hovered {
                last_hovered = in_house;
                let _ = app.emit("famon://widget-hover", in_house);
            }

            if click_through {
                let should_ignore = in_window && !in_house;
                if should_ignore != currently_ignoring {
                    let _ = window.set_ignore_cursor_events(should_ignore);
                    state.lock().unwrap().is_ignoring_cursor = should_ignore;
                }
            }
        }
    });
}

#[tauri::command]
fn set_login_mode(app: AppHandle, state: tauri::State<'_, AppState>, login_mode: bool) -> WindowSettings {
    let (settings, is_login) = {
        let mut s = state.lock().unwrap();
        s.login_mode = login_mode;
        s.expanded = false;
        if login_mode {
            s.is_ignoring_cursor = false;
        }
        (
            WindowSettings {
                expanded: s.expanded,
                always_on_top: s.always_on_top,
                privacy_paused: s.privacy_paused,
                click_through_enabled: s.click_through_enabled,
            },
            s.login_mode,
        )
    };

    if let Some(window) = app.get_webview_window("main") {
        apply_window_mode(&window, state.inner(), settings.expanded, is_login, settings.always_on_top);
    }
    let _ = app.emit("famon://settings-changed", &settings);
    settings
}

#[tauri::command]
fn set_expanded(app: AppHandle, state: tauri::State<'_, AppState>, expanded: bool) -> WindowSettings {
    let (settings, login_mode) = {
        let mut s = state.lock().unwrap();
        s.expanded = expanded;
        if expanded {
            s.is_ignoring_cursor = false;
        }
        (
            WindowSettings {
                expanded: s.expanded,
                always_on_top: s.always_on_top,
                privacy_paused: s.privacy_paused,
                click_through_enabled: s.click_through_enabled,
            },
            s.login_mode,
        )
    };

    if let Some(window) = app.get_webview_window("main") {
        apply_window_mode(&window, state.inner(), settings.expanded, login_mode, settings.always_on_top);
    }
    let _ = app.emit("famon://settings-changed", &settings);
    settings
}

#[tauri::command]
fn set_always_on_top(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
    on_top: bool,
) -> WindowSettings {
    let (settings, login_mode) = {
        let mut s = state.lock().unwrap();
        s.always_on_top = on_top;
        (
            WindowSettings {
                expanded: s.expanded,
                always_on_top: s.always_on_top,
                privacy_paused: s.privacy_paused,
                click_through_enabled: s.click_through_enabled,
            },
            s.login_mode,
        )
    };

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_always_on_top(on_top);
        let _ = window.set_always_on_bottom(!on_top && !settings.expanded && !login_mode);
    }
    let _ = app.emit("famon://settings-changed", &settings);
    settings
}

#[tauri::command]
fn set_privacy_paused(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
    paused: bool,
) -> WindowSettings {
    let settings = {
        let mut s = state.lock().unwrap();
        s.privacy_paused = paused;
        WindowSettings {
            expanded: s.expanded,
            always_on_top: s.always_on_top,
            privacy_paused: s.privacy_paused,
            click_through_enabled: s.click_through_enabled,
        }
    };
    let _ = app.emit("famon://settings-changed", &settings);
    settings
}

#[tauri::command]
fn set_click_through(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> WindowSettings {
    let settings = {
        let mut s = state.lock().unwrap();
        s.click_through_enabled = enabled;
        if !enabled {
            s.is_ignoring_cursor = false;
        }
        WindowSettings {
            expanded: s.expanded,
            always_on_top: s.always_on_top,
            privacy_paused: s.privacy_paused,
            click_through_enabled: s.click_through_enabled,
        }
    };
    if !enabled {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_ignore_cursor_events(false);
        }
    }
    let _ = app.emit("famon://settings-changed", &settings);
    settings
}

#[tauri::command]
fn set_house_hitbox(state: tauri::State<'_, AppState>, hitbox: HouseHitbox) {
    state.lock().unwrap().hitbox = hitbox;
}

#[tauri::command]
fn get_window_settings(state: tauri::State<'_, AppState>) -> WindowSettings {
    let s = state.lock().unwrap();
    WindowSettings {
        expanded: s.expanded,
        always_on_top: s.always_on_top,
        privacy_paused: s.privacy_paused,
        click_through_enabled: s.click_through_enabled,
    }
}

/// Instant non-blocking read of the latest cached activity from the background poller thread.
#[tauri::command]
fn get_system_activity(state: tauri::State<'_, AppState>) -> Option<SystemActivity> {
    let s = state.lock().unwrap();
    if s.privacy_paused {
        return None;
    }
    s.cached_activity.clone()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state: AppState = Arc::new(Mutex::new(SharedState::default()));
    let win_event_state = state.clone();

    tauri::Builder::default()
        .manage(state.clone())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .on_window_event(move |window, event| {
            match event {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                    if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                        refresh_cached_geom(&wv, &win_event_state);
                    }
                }
                _ => {}
            }
        })
        .setup(move |app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            if let Some(win) = app.get_webview_window("main") {
                refresh_cached_geom(&win, &state);
            }

            let toggle_expand =
                MenuItemBuilder::with_id("toggle_expand", "Expandir / Minimizar sala").build(app)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let always_top = CheckMenuItemBuilder::with_id("always_on_top", "Siempre visible arriba")
                .checked(true)
                .build(app)?;
            let privacy = CheckMenuItemBuilder::with_id("privacy_pause", "Pausar detección (privacidad)")
                .checked(false)
                .build(app)?;
            let check_updates =
                MenuItemBuilder::with_id("check_updates", "Buscar actualizaciones").build(app)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Salir de famon").build(app)?;

            let menu = MenuBuilder::new(app)
                .items(&[&toggle_expand, &sep1, &always_top, &privacy, &check_updates, &sep2, &quit])
                .build()?;

            let tray_state = state.clone();
            let always_top_item = always_top.clone();
            let privacy_item = privacy.clone();

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("famon — Tu sala virtual")
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    "toggle_expand" => {
                        let (expanded, login_mode, on_top) = {
                            let mut s = tray_state.lock().unwrap();
                            if !s.login_mode {
                                s.expanded = !s.expanded;
                                if s.expanded {
                                    s.is_ignoring_cursor = false;
                                }
                            }
                            (s.expanded, s.login_mode, s.always_on_top)
                        };
                        if let Some(win) = app.get_webview_window("main") {
                            apply_window_mode(&win, &tray_state, expanded, login_mode, on_top);
                        }
                        let s = tray_state.lock().unwrap();
                        let _ = app.emit(
                            "famon://settings-changed",
                            WindowSettings {
                                expanded: s.expanded,
                                always_on_top: s.always_on_top,
                                privacy_paused: s.privacy_paused,
                                click_through_enabled: s.click_through_enabled,
                            },
                        );
                    }
                    "always_on_top" => {
                        let (on_top, expanded, login_mode) = {
                            let mut s = tray_state.lock().unwrap();
                            s.always_on_top = !s.always_on_top;
                            (s.always_on_top, s.expanded, s.login_mode)
                        };
                        let _ = always_top_item.set_checked(on_top);
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.set_always_on_top(on_top);
                            let _ = win.set_always_on_bottom(!on_top && !expanded && !login_mode);
                        }
                        let s = tray_state.lock().unwrap();
                        let _ = app.emit(
                            "famon://settings-changed",
                            WindowSettings {
                                expanded: s.expanded,
                                always_on_top: s.always_on_top,
                                privacy_paused: s.privacy_paused,
                                click_through_enabled: s.click_through_enabled,
                            },
                        );
                    }
                    "privacy_pause" => {
                        let paused = {
                            let mut s = tray_state.lock().unwrap();
                            s.privacy_paused = !s.privacy_paused;
                            s.privacy_paused
                        };
                        let _ = privacy_item.set_checked(paused);
                        let s = tray_state.lock().unwrap();
                        let _ = app.emit(
                            "famon://settings-changed",
                            WindowSettings {
                                expanded: s.expanded,
                                always_on_top: s.always_on_top,
                                privacy_paused: s.privacy_paused,
                                click_through_enabled: s.click_through_enabled,
                            },
                        );
                    }
                    "check_updates" => {
                        let _ = app.emit("famon://check-updates", ());
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            spawn_activity_poller(app.handle().clone(), state.clone());
            spawn_cursor_hit_tester(app.handle().clone(), state.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_login_mode,
            set_expanded,
            set_always_on_top,
            set_privacy_paused,
            set_click_through,
            set_house_hitbox,
            get_window_settings,
            get_system_activity,
        ])
        .run(tauri::generate_context!())
        .expect("error while running famon application");
}
