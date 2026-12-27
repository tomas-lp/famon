mod activity;

use activity::{detect_system_activity, SystemActivity};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewWindow,
};

const COMPACT_WIDTH: f64 = 440.0;
const COMPACT_HEIGHT: f64 = 340.0;
const EXPANDED_WIDTH: f64 = 1020.0;
const EXPANDED_HEIGHT: f64 = 660.0;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HouseHitbox {
    /// Center X of the isometric floor diamond in logical window px
    pub cx: f64,
    /// Center Y of the isometric floor diamond in logical window px
    pub cy: f64,
    /// Half-width of the diamond
    pub rx: f64,
    /// Half-height of the diamond
    pub ry: f64,
    /// Height of the back walls rising above the diamond center
    pub wall_height: f64,
}

impl Default for HouseHitbox {
    fn default() -> Self {
        Self {
            cx: COMPACT_WIDTH / 2.0,
            cy: COMPACT_HEIGHT * 0.62,
            rx: 185.0,
            ry: 96.0,
            wall_height: 118.0,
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

struct SharedState {
    expanded: bool,
    always_on_top: bool,
    privacy_paused: bool,
    click_through_enabled: bool,
    is_ignoring_cursor: bool,
    hitbox: HouseHitbox,
}

impl Default for SharedState {
    fn default() -> Self {
        Self {
            expanded: false,
            always_on_top: true,
            privacy_paused: false,
            click_through_enabled: true,
            is_ignoring_cursor: false,
            hitbox: HouseHitbox::default(),
        }
    }
}

type AppState = Arc<Mutex<SharedState>>;

/// Check if point (x, y) in logical window coordinates is inside the
/// isometric house silhouette (floor diamond + rising walls hexagon).
fn point_in_house(x: f64, y: f64, hb: HouseHitbox) -> bool {
    let margin = 10.0;
    let dx = (x - hb.cx).abs();
    let dy = y - hb.cy;

    // Floor diamond check
    let rx = hb.rx + margin;
    let ry = hb.ry + margin;
    if (dx / rx) + (dy.abs() / ry) <= 1.0 {
        return true;
    }

    // Back wall hexagon rising up from the upper half of the diamond
    let top_y = hb.cy - hb.wall_height - margin;
    if y >= top_y && y <= hb.cy && dx <= rx {
        // Sloped roofline matching isometric back walls
        let max_rise = hb.wall_height + hb.ry * (1.0 - (dx / rx).min(1.0)) + margin;
        if (hb.cy - y) <= max_rise {
            return true;
        }
    }

    false
}

fn apply_window_mode(window: &WebviewWindow, expanded: bool, always_on_top: bool) {
    let prev_pos = window.outer_position().ok();
    let prev_size = window.outer_size().ok();
    let scale = window.scale_factor().unwrap_or(1.0);

    let (target_w, target_h) = if expanded {
        (EXPANDED_WIDTH, EXPANDED_HEIGHT)
    } else {
        (COMPACT_WIDTH, COMPACT_HEIGHT)
    };

    // Keep the center anchored when toggling size, clamped inside the current monitor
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

    if expanded {
        let _ = window.set_ignore_cursor_events(false);
        let _ = window.set_always_on_top(always_on_top);
        let _ = window.set_always_on_bottom(false);
        let _ = window.show();
        let _ = window.set_focus();
    } else {
        let _ = window.set_always_on_top(always_on_top);
        let _ = window.set_always_on_bottom(!always_on_top);
    }
}

fn spawn_cursor_hit_tester(app: AppHandle, state: AppState) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(60));

        let (expanded, click_through, currently_ignoring, hitbox) = {
            let s = state.lock().unwrap();
            (
                s.expanded,
                s.click_through_enabled,
                s.is_ignoring_cursor,
                s.hitbox,
            )
        };

        let Some(window) = app.get_webview_window("main") else {
            continue;
        };

        // When expanded or click-through disabled, always receive cursor events
        if expanded || !click_through {
            if currently_ignoring {
                let _ = window.set_ignore_cursor_events(false);
                state.lock().unwrap().is_ignoring_cursor = false;
            }
            continue;
        }

        let (Ok(cursor), Ok(win_pos), Ok(win_size)) = (
            window.cursor_position(),
            window.outer_position(),
            window.outer_size(),
        ) else {
            continue;
        };

        let scale = window.scale_factor().unwrap_or(1.0);
        let local_x = (cursor.x - win_pos.x as f64) / scale;
        let local_y = (cursor.y - win_pos.y as f64) / scale;
        let w = win_size.width as f64 / scale;
        let h = win_size.height as f64 / scale;

        let should_ignore = if local_x < 0.0 || local_y < 0.0 || local_x > w || local_y > h {
            false
        } else {
            !point_in_house(local_x, local_y, hitbox)
        };

        if should_ignore != currently_ignoring {
            let _ = window.set_ignore_cursor_events(should_ignore);
            state.lock().unwrap().is_ignoring_cursor = should_ignore;
        }
    });
}

#[tauri::command]
fn set_expanded(app: AppHandle, state: tauri::State<'_, AppState>, expanded: bool) -> WindowSettings {
    let settings = {
        let mut s = state.lock().unwrap();
        s.expanded = expanded;
        if expanded {
            s.is_ignoring_cursor = false;
        }
        WindowSettings {
            expanded: s.expanded,
            always_on_top: s.always_on_top,
            privacy_paused: s.privacy_paused,
            click_through_enabled: s.click_through_enabled,
        }
    };

    if let Some(window) = app.get_webview_window("main") {
        apply_window_mode(&window, settings.expanded, settings.always_on_top);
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
    let settings = {
        let mut s = state.lock().unwrap();
        s.always_on_top = on_top;
        WindowSettings {
            expanded: s.expanded,
            always_on_top: s.always_on_top,
            privacy_paused: s.privacy_paused,
            click_through_enabled: s.click_through_enabled,
        }
    };

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_always_on_top(on_top);
        let _ = window.set_always_on_bottom(!on_top && !settings.expanded);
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

#[tauri::command]
fn get_system_activity(state: tauri::State<'_, AppState>) -> Option<SystemActivity> {
    if state.lock().unwrap().privacy_paused {
        return None;
    }
    Some(detect_system_activity())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state: AppState = Arc::new(Mutex::new(SharedState::default()));

    tauri::Builder::default()
        .manage(state.clone())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .setup(move |app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            // Build system tray menu
            let toggle_expand =
                MenuItemBuilder::with_id("toggle_expand", "Expandir / Minimizar casa").build(app)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let always_top = CheckMenuItemBuilder::with_id("always_on_top", "Siempre visible arriba")
                .checked(true)
                .build(app)?;
            let privacy = CheckMenuItemBuilder::with_id("privacy_pause", "Pausar detección (privacidad)")
                .checked(false)
                .build(app)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Salir de famon").build(app)?;

            let menu = MenuBuilder::new(app)
                .items(&[&toggle_expand, &sep1, &always_top, &privacy, &sep2, &quit])
                .build()?;

            let tray_state = state.clone();
            let always_top_item = always_top.clone();
            let privacy_item = privacy.clone();

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("famon — Tu casa virtual")
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    "toggle_expand" => {
                        let (expanded, on_top) = {
                            let mut s = tray_state.lock().unwrap();
                            s.expanded = !s.expanded;
                            if s.expanded {
                                s.is_ignoring_cursor = false;
                            }
                            (s.expanded, s.always_on_top)
                        };
                        if let Some(win) = app.get_webview_window("main") {
                            apply_window_mode(&win, expanded, on_top);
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
                        let (on_top, expanded) = {
                            let mut s = tray_state.lock().unwrap();
                            s.always_on_top = !s.always_on_top;
                            (s.always_on_top, s.expanded)
                        };
                        let _ = always_top_item.set_checked(on_top);
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.set_always_on_top(on_top);
                            let _ = win.set_always_on_bottom(!on_top && !expanded);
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

            spawn_cursor_hit_tester(app.handle().clone(), state.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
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
