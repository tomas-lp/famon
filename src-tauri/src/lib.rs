mod activity;

use activity::{ActivityTracker, SystemActivity};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow, WindowEvent,
};

const COMPACT_WIDTH: f64 = 440.0;
const COMPACT_HEIGHT: f64 = 340.0;
const LOGIN_WIDTH: f64 = 420.0;
const LOGIN_HEIGHT: f64 = 500.0;
const EXPANDED_WIDTH: f64 = 1020.0;
const EXPANDED_HEIGHT: f64 = 660.0;

/// Reference logical work area (standard 1920x1080 @ 100% desktop minus taskbar/menubar).
const REF_WORK_WIDTH: f64 = 1920.0;
const REF_WORK_HEIGHT: f64 = 1040.0;

/// Comfortable bounds for damped UI scaling; extreme tiny screens may clamp down to HARD_MIN_UI_SCALE.
const MIN_UI_SCALE: f64 = 0.65;
const MAX_UI_SCALE: f64 = 1.25;
const HARD_MIN_UI_SCALE: f64 = 0.45;
const WORK_AREA_PADDING: f64 = 16.0;
const MAX_WORK_WIDTH_RATIO: f64 = 0.94;
const MAX_WORK_HEIGHT_RATIO: f64 = 0.92;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum WindowMode {
    Loading,
    Login,
    Compact,
    Expanded,
}

impl WindowMode {
    fn base_size(self) -> (f64, f64) {
        match self {
            WindowMode::Loading | WindowMode::Compact => (COMPACT_WIDTH, COMPACT_HEIGHT),
            WindowMode::Login => (LOGIN_WIDTH, LOGIN_HEIGHT),
            WindowMode::Expanded => (EXPANDED_WIDTH, EXPANDED_HEIGHT),
        }
    }

    fn allows_click_through(self) -> bool {
        matches!(self, WindowMode::Compact)
    }
}

#[derive(Debug, Clone, Copy)]
struct MonitorWorkArea {
    phys_x: f64,
    phys_y: f64,
    phys_w: f64,
    phys_h: f64,
    logical_w: f64,
    logical_h: f64,
    scale_factor: f64,
}

impl MonitorWorkArea {
    fn key(self) -> (i32, i32, i32, i32, i32) {
        (
            self.phys_x.round() as i32,
            self.phys_y.round() as i32,
            self.logical_w.round() as i32,
            self.logical_h.round() as i32,
            (self.scale_factor * 100.0).round() as i32,
        )
    }
}

#[derive(Debug, Clone, Copy)]
struct NormalizedLayout {
    logical_w: f64,
    logical_h: f64,
    ui_scale: f64,
}

/// Computes normalized logical window dimensions and webview zoom (`ui_scale`) from the
/// current monitor's usable logical work area while preserving each mode's aspect ratio.
fn compute_normalized_layout(work_w: f64, work_h: f64, mode: WindowMode) -> NormalizedLayout {
    let safe_w = work_w.max(320.0);
    let safe_h = work_h.max(240.0);
    let (base_w, base_h) = mode.base_size();

    let raw_ratio = (safe_w / REF_WORK_WIDTH)
        .min(safe_h / REF_WORK_HEIGHT)
        .max(0.2);

    // Sub-linear damping (exponent 0.60) keeps UI legible on 768p / 1080p@150% laptops
    // while preventing oversized windows on 1440p / 4K displays.
    let mut desired_scale = raw_ratio.powf(0.60).clamp(MIN_UI_SCALE, MAX_UI_SCALE);

    // Deadzone around 1.00 so standard 1080p@100% displays land cleanly on exact 1.00
    // regardless of taskbar/menubar height (0..48px).
    if (desired_scale - 1.0).abs() <= 0.03 {
        desired_scale = 1.0;
    } else {
        // Snap to 0.02 increments for stable, crisp zoom levels.
        desired_scale = (desired_scale * 50.0).round() / 50.0;
    }

    let max_w = (safe_w - WORK_AREA_PADDING * 2.0)
        .min(safe_w * MAX_WORK_WIDTH_RATIO)
        .max(240.0);
    let max_h = (safe_h - WORK_AREA_PADDING * 2.0)
        .min(safe_h * MAX_WORK_HEIGHT_RATIO)
        .max(200.0);

    let fit_scale_active = (max_w / base_w).min(max_h / base_h);
    let fit_scale_expanded = (max_w / EXPANDED_WIDTH).min(max_h / EXPANDED_HEIGHT);

    // Prefer one consistent scale across modes on standard monitors, while strictly
    // guaranteeing the active mode fits inside the visible work area even on tiny/portrait screens.
    let unified_cap = fit_scale_expanded.max(MIN_UI_SCALE).min(fit_scale_active);
    let target_scale = desired_scale
        .min(unified_cap)
        .min(fit_scale_active)
        .clamp(HARD_MIN_UI_SCALE, MAX_UI_SCALE);

    // Ceil logical dimensions so (logical_size / ui_scale) >= base_size, preventing 1px CSS
    // underflow while still keeping the window strictly inside the usable work area.
    let logical_w = (base_w * target_scale).ceil().min(safe_w - 8.0).max(200.0);
    let logical_h = (base_h * target_scale).ceil().min(safe_h - 8.0).max(160.0);
    let effective_scale = (logical_w / base_w)
        .min(logical_h / base_h)
        .min(target_scale);

    NormalizedLayout {
        logical_w,
        logical_h,
        ui_scale: effective_scale,
    }
}

fn get_monitor_work_area(window: &WebviewWindow) -> Option<MonitorWorkArea> {
    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten())?;

    let scale_factor = monitor.scale_factor().max(0.5);
    let wa = monitor.work_area();
    let (phys_x, phys_y, phys_w, phys_h) = if wa.size.width > 0 && wa.size.height > 0 {
        (
            wa.position.x as f64,
            wa.position.y as f64,
            wa.size.width as f64,
            wa.size.height as f64,
        )
    } else {
        let pos = monitor.position();
        let size = monitor.size();
        (
            pos.x as f64,
            pos.y as f64,
            size.width as f64,
            size.height as f64,
        )
    };

    Some(MonitorWorkArea {
        phys_x,
        phys_y,
        phys_w,
        phys_h,
        logical_w: phys_w / scale_factor,
        logical_h: phys_h / scale_factor,
        scale_factor,
    })
}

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
    pub ui_scale: f64,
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
    mode: WindowMode,
    expanded: bool,
    login_mode: bool,
    always_on_top: bool,
    privacy_paused: bool,
    click_through_enabled: bool,
    is_ignoring_cursor: bool,
    ui_scale: f64,
    hitbox: HouseHitbox,
    cached_geom: Option<CachedWinGeometry>,
    cached_activity: Option<SystemActivity>,
    last_monitor_key: Option<(i32, i32, i32, i32, i32)>,
    monitor_sync_pending: bool,
    monitor_sync_gen: u64,
    last_layout_apply_at: Option<Instant>,
}

impl Default for SharedState {
    fn default() -> Self {
        Self {
            mode: WindowMode::Loading,
            expanded: false,
            login_mode: true,
            always_on_top: true,
            privacy_paused: false,
            click_through_enabled: true,
            is_ignoring_cursor: false,
            ui_scale: 1.0,
            hitbox: HouseHitbox::default(),
            cached_geom: None,
            cached_activity: None,
            last_monitor_key: None,
            monitor_sync_pending: false,
            monitor_sync_gen: 0,
            last_layout_apply_at: None,
        }
    }
}

impl SharedState {
    fn window_settings(&self) -> WindowSettings {
        WindowSettings {
            expanded: self.expanded,
            always_on_top: self.always_on_top,
            privacy_paused: self.privacy_paused,
            click_through_enabled: self.click_through_enabled,
            ui_scale: self.ui_scale,
        }
    }
}

type AppState = Arc<Mutex<SharedState>>;

/// Check if point (x, y) in webview CSS coordinates is inside the
/// top-down 3/4 rectangular room silhouette (with small margin for border).
fn point_in_house(x: f64, y: f64, hb: HouseHitbox) -> bool {
    let margin = 10.0;
    x >= hb.x - margin
        && x <= hb.x + hb.width + margin
        && y >= hb.y - margin
        && y <= hb.y + hb.height + margin
}

/// Maps physical cursor coordinates to webview CSS coordinates taking into account
/// both OS DPI scale (`geom.scale`) and webview page zoom (`ui_scale`).
fn cursor_in_house(
    cursor_x: f64,
    cursor_y: f64,
    geom: CachedWinGeometry,
    ui_scale: f64,
    hitbox: HouseHitbox,
) -> (bool, bool) {
    let dpi = geom.scale.max(0.5);
    let zoom = ui_scale.max(0.1);
    let local_x = (cursor_x - geom.x) / dpi;
    let local_y = (cursor_y - geom.y) / dpi;
    let w = geom.w / dpi;
    let h = geom.h / dpi;

    let in_window = local_x >= 0.0 && local_y >= 0.0 && local_x <= w && local_y <= h;
    let css_x = local_x / zoom;
    let css_y = local_y / zoom;
    let in_house = in_window && point_in_house(css_x, css_y, hitbox);
    (in_window, in_house)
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

fn compute_clamped_physical_origin(
    work_area: MonitorWorkArea,
    target_phys_w: f64,
    target_phys_h: f64,
    prev_pos: Option<(f64, f64)>,
    prev_size: Option<(f64, f64)>,
    center_in_work_area: bool,
) -> (i32, i32) {
    let pad = (8.0 * work_area.scale_factor).round();
    let (mut new_x, mut new_y) = if !center_in_work_area {
        if let (Some((px, py)), Some((pw, ph))) = (prev_pos, prev_size) {
            let cx = px + pw / 2.0;
            let cy = py + ph / 2.0;
            (cx - target_phys_w / 2.0, cy - target_phys_h / 2.0)
        } else {
            (
                work_area.phys_x + (work_area.phys_w - target_phys_w) / 2.0,
                work_area.phys_y + (work_area.phys_h - target_phys_h) / 2.0,
            )
        }
    } else {
        (
            work_area.phys_x + (work_area.phys_w - target_phys_w) / 2.0,
            work_area.phys_y + (work_area.phys_h - target_phys_h) / 2.0,
        )
    };

    let min_x = work_area.phys_x + pad;
    let max_x = work_area.phys_x + work_area.phys_w - target_phys_w - pad;
    if max_x >= min_x {
        new_x = new_x.clamp(min_x, max_x);
    } else {
        new_x = work_area.phys_x + (work_area.phys_w - target_phys_w) / 2.0;
    }

    let min_y = work_area.phys_y + pad;
    let max_y = work_area.phys_y + work_area.phys_h - target_phys_h - pad;
    if max_y >= min_y {
        new_y = new_y.clamp(min_y, max_y);
    } else {
        new_y = work_area.phys_y + (work_area.phys_h - target_phys_h) / 2.0;
    }

    (new_x.round() as i32, new_y.round() as i32)
}

fn apply_window_mode(
    window: &WebviewWindow,
    state: &AppState,
    mode: WindowMode,
    always_on_top: bool,
    center_in_work_area: bool,
) {
    let prev_pos = window.outer_position().ok().map(|p| (p.x as f64, p.y as f64));
    let prev_size = window
        .outer_size()
        .ok()
        .map(|s| (s.width as f64, s.height as f64));
    let work_area = get_monitor_work_area(window);

    let layout = if let Some(wa) = work_area {
        compute_normalized_layout(wa.logical_w, wa.logical_h, mode)
    } else {
        let (w, h) = mode.base_size();
        NormalizedLayout {
            logical_w: w,
            logical_h: h,
            ui_scale: 1.0,
        }
    };

    {
        let mut s = state.lock().unwrap();
        s.ui_scale = layout.ui_scale;
        s.last_layout_apply_at = Some(Instant::now());
        s.monitor_sync_pending = false;
        if let Some(wa) = work_area {
            s.last_monitor_key = Some(wa.key());
        }
    }

    let _ = window.set_skip_taskbar(true);
    let _ = window.set_size(LogicalSize::new(layout.logical_w, layout.logical_h));
    let _ = window.set_zoom(layout.ui_scale);

    if let Some(wa) = work_area {
        let target_phys_w = layout.logical_w * wa.scale_factor;
        let target_phys_h = layout.logical_h * wa.scale_factor;
        let (new_x, new_y) = compute_clamped_physical_origin(
            wa,
            target_phys_w,
            target_phys_h,
            prev_pos,
            prev_size,
            center_in_work_area,
        );
        let _ = window.set_position(PhysicalPosition::new(new_x, new_y));
    }

    match mode {
        WindowMode::Loading => {
            let _ = window.set_ignore_cursor_events(false);
            let _ = window.set_always_on_top(always_on_top);
            let _ = window.set_always_on_bottom(false);
        }
        WindowMode::Login | WindowMode::Expanded => {
            let _ = window.set_ignore_cursor_events(false);
            let _ = window.set_always_on_top(always_on_top);
            let _ = window.set_always_on_bottom(false);
            let _ = window.show();
            let _ = window.set_focus();
        }
        WindowMode::Compact => {
            let _ = window.set_always_on_top(always_on_top);
            let _ = window.set_always_on_bottom(!always_on_top);
        }
    }

    refresh_cached_geom(window, state);
}

/// Schedules a debounced rescale when the window moves to another monitor or its DPI
/// scale factor changes, avoiding interference with active drags and preventing resize loops.
fn schedule_monitor_resync(
    app: AppHandle,
    state: AppState,
    window_label: String,
    delay_ms: u64,
) {
    let sync_gen = {
        let mut s = state.lock().unwrap();
        s.monitor_sync_pending = true;
        s.monitor_sync_gen = s.monitor_sync_gen.wrapping_add(1);
        s.monitor_sync_gen
    };

    thread::spawn(move || {
        thread::sleep(Duration::from_millis(delay_ms));

        let should_run = {
            let s = state.lock().unwrap();
            s.monitor_sync_pending && s.monitor_sync_gen == sync_gen
        };
        if !should_run {
            return;
        }

        let app_for_main = app.clone();
        let state_for_main = state.clone();
        let _ = app.run_on_main_thread(move || {
            let (mode, always_on_top, prev_ui_scale, still_latest) = {
                let mut s = state_for_main.lock().unwrap();
                let latest = s.monitor_sync_pending && s.monitor_sync_gen == sync_gen;
                if latest {
                    s.monitor_sync_pending = false;
                }
                (s.mode, s.always_on_top, s.ui_scale, latest)
            };
            if !still_latest {
                return;
            }

            let Some(window) = app_for_main.get_webview_window(&window_label) else {
                return;
            };
            let Some(wa) = get_monitor_work_area(&window) else {
                return;
            };

            let desired = compute_normalized_layout(wa.logical_w, wa.logical_h, mode);
            let cur_size = window.outer_size().ok();
            let cur_scale = window.scale_factor().unwrap_or(wa.scale_factor).max(0.5);
            let size_differs = cur_size.is_none_or(|sz| {
                let cur_w = (sz.width as f64) / cur_scale;
                let cur_h = (sz.height as f64) / cur_scale;
                (cur_w - desired.logical_w).abs() > 1.5 || (cur_h - desired.logical_h).abs() > 1.5
            });
            let zoom_differs = (prev_ui_scale - desired.ui_scale).abs() > 0.005;

            if size_differs || zoom_differs {
                apply_window_mode(&window, &state_for_main, mode, always_on_top, false);
                let settings = state_for_main.lock().unwrap().window_settings();
                let _ = app_for_main.emit("famon://settings-changed", &settings);
            } else {
                let mut s = state_for_main.lock().unwrap();
                s.last_monitor_key = Some(wa.key());
                drop(s);
                refresh_cached_geom(&window, &state_for_main);
            }
        });
    });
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

            let (mode, click_through, currently_ignoring, ui_scale, hitbox, cached_geom) = {
                let s = state.lock().unwrap();
                (
                    s.mode,
                    s.click_through_enabled,
                    s.is_ignoring_cursor,
                    s.ui_scale,
                    s.hitbox,
                    s.cached_geom,
                )
            };

            let Some(window) = app.get_webview_window("main") else {
                continue;
            };

            if !mode.allows_click_through() {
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

            let (in_window, in_house) =
                cursor_in_house(cursor.x, cursor.y, geom, ui_scale, hitbox);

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
fn set_login_mode(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
    login_mode: bool,
) -> WindowSettings {
    let (mode, always_on_top) = {
        let mut s = state.lock().unwrap();
        s.login_mode = login_mode;
        s.expanded = false;
        s.mode = if login_mode {
            WindowMode::Login
        } else {
            WindowMode::Compact
        };
        if login_mode {
            s.is_ignoring_cursor = false;
        }
        (s.mode, s.always_on_top)
    };

    if let Some(window) = app.get_webview_window("main") {
        apply_window_mode(&window, state.inner(), mode, always_on_top, false);
    }
    let settings = state.lock().unwrap().window_settings();
    let _ = app.emit("famon://settings-changed", &settings);
    settings
}

#[tauri::command]
fn set_expanded(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
    expanded: bool,
) -> WindowSettings {
    let (mode, always_on_top) = {
        let mut s = state.lock().unwrap();
        s.expanded = expanded;
        if !s.login_mode {
            s.mode = if expanded {
                WindowMode::Expanded
            } else {
                WindowMode::Compact
            };
        }
        if expanded {
            s.is_ignoring_cursor = false;
        }
        (s.mode, s.always_on_top)
    };

    if let Some(window) = app.get_webview_window("main") {
        apply_window_mode(&window, state.inner(), mode, always_on_top, false);
    }
    let settings = state.lock().unwrap().window_settings();
    let _ = app.emit("famon://settings-changed", &settings);
    settings
}

#[tauri::command]
fn set_always_on_top(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
    on_top: bool,
) -> WindowSettings {
    let (settings, mode) = {
        let mut s = state.lock().unwrap();
        s.always_on_top = on_top;
        (s.window_settings(), s.mode)
    };

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_always_on_top(on_top);
        let _ = window.set_always_on_bottom(!on_top && mode == WindowMode::Compact);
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
        s.window_settings()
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
        s.window_settings()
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
fn get_window_settings(app: AppHandle, state: tauri::State<'_, AppState>) -> WindowSettings {
    let settings = state.lock().unwrap().window_settings();
    // Re-sync webview zoom on frontend mount / reload so scaling never drifts
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_zoom(settings.ui_scale);
    }
    settings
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
        .on_window_event(move |window, event| match event {
            WindowEvent::Resized(_) => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    refresh_cached_geom(&wv, &win_event_state);
                }
            }
            WindowEvent::Moved(_) => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    refresh_cached_geom(&wv, &win_event_state);

                    let should_schedule = {
                        let s = win_event_state.lock().unwrap();
                        let recently_applied = s
                            .last_layout_apply_at
                            .is_some_and(|t| t.elapsed() < Duration::from_millis(120));
                        if recently_applied {
                            false
                        } else if s.monitor_sync_pending {
                            // Keep postponing while the user is still actively dragging
                            true
                        } else if let Some(wa) = get_monitor_work_area(&wv) {
                            s.last_monitor_key != Some(wa.key())
                        } else {
                            false
                        }
                    };

                    if should_schedule {
                        schedule_monitor_resync(
                            window.app_handle().clone(),
                            win_event_state.clone(),
                            window.label().to_string(),
                            280,
                        );
                    }
                }
            }
            WindowEvent::ScaleFactorChanged { .. } => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    refresh_cached_geom(&wv, &win_event_state);
                    schedule_monitor_resync(
                        window.app_handle().clone(),
                        win_event_state.clone(),
                        window.label().to_string(),
                        180,
                    );
                }
            }
            _ => {}
        })
        .setup(move |app| {
            // Run as tray / menu-bar only app (no Dock icon on macOS, no taskbar icon on Windows)
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            if let Some(win) = app.get_webview_window("main") {
                let (mode, always_on_top) = {
                    let s = state.lock().unwrap();
                    (s.mode, s.always_on_top)
                };
                apply_window_mode(&win, &state, mode, always_on_top, true);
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
                        let (mode, on_top) = {
                            let mut s = tray_state.lock().unwrap();
                            if !s.login_mode {
                                s.expanded = !s.expanded;
                                s.mode = if s.expanded {
                                    WindowMode::Expanded
                                } else {
                                    WindowMode::Compact
                                };
                                if s.expanded {
                                    s.is_ignoring_cursor = false;
                                }
                            }
                            (s.mode, s.always_on_top)
                        };
                        if let Some(win) = app.get_webview_window("main") {
                            apply_window_mode(&win, &tray_state, mode, on_top, false);
                        }
                        let settings = tray_state.lock().unwrap().window_settings();
                        let _ = app.emit("famon://settings-changed", settings);
                    }
                    "always_on_top" => {
                        let (on_top, mode) = {
                            let mut s = tray_state.lock().unwrap();
                            s.always_on_top = !s.always_on_top;
                            (s.always_on_top, s.mode)
                        };
                        let _ = always_top_item.set_checked(on_top);
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.set_always_on_top(on_top);
                            let _ = win.set_always_on_bottom(!on_top && mode == WindowMode::Compact);
                        }
                        let settings = tray_state.lock().unwrap().window_settings();
                        let _ = app.emit("famon://settings-changed", settings);
                    }
                    "privacy_pause" => {
                        let paused = {
                            let mut s = tray_state.lock().unwrap();
                            s.privacy_paused = !s.privacy_paused;
                            s.privacy_paused
                        };
                        let _ = privacy_item.set_checked(paused);
                        let settings = tray_state.lock().unwrap().window_settings();
                        let _ = app.emit("famon://settings-changed", settings);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalized_layout_fits_and_preserves_aspect_across_resolutions() {
        let displays = [
            ("1366x768@100% (work 1366x720)", 1366.0, 720.0),
            ("1920x1080@150% (work 1280x672)", 1280.0, 672.0),
            ("1366x768@125% (work 1093x576)", 1093.0, 576.0),
            ("Retina 1440x900 (work 1440x820)", 1440.0, 820.0),
            ("1920x1080@125% (work 1536x816)", 1536.0, 816.0),
            ("1920x1080@100% (work 1920x1032)", 1920.0, 1032.0),
            ("2560x1440@100% (work 2560x1392)", 2560.0, 1392.0),
            ("3840x2160@100% (work 3840x2112)", 3840.0, 2112.0),
            ("Tiny 800x560", 800.0, 560.0),
            ("Portrait 720x1280", 720.0, 1280.0),
        ];

        for (label, work_w, work_h) in displays {
            for mode in [WindowMode::Compact, WindowMode::Login, WindowMode::Expanded] {
                let layout = compute_normalized_layout(work_w, work_h, mode);
                let (base_w, base_h) = mode.base_size();

                assert!(
                    layout.logical_w <= work_w && layout.logical_h <= work_h,
                    "{label} {mode:?}: {}x{} exceeds work area {work_w}x{work_h}",
                    layout.logical_w,
                    layout.logical_h
                );

                let base_aspect = base_w / base_h;
                let norm_aspect = layout.logical_w / layout.logical_h;
                assert!(
                    (base_aspect - norm_aspect).abs() < 0.02,
                    "{label} {mode:?}: aspect drift base={base_aspect:.4} norm={norm_aspect:.4}"
                );

                // CSS viewport under set_zoom(ui_scale) must never drop below base size
                assert!(
                    layout.logical_w / layout.ui_scale >= base_w - 0.5
                        && layout.logical_h / layout.ui_scale >= base_h - 0.5,
                    "{label} {mode:?}: CSS viewport underflow"
                );
            }
        }
    }

    #[test]
    fn reference_1080p_lands_on_exact_unity_scale() {
        for work_h in [1032.0, 1040.0, 1080.0] {
            let expanded = compute_normalized_layout(1920.0, work_h, WindowMode::Expanded);
            assert_eq!(expanded.ui_scale, 1.0);
            assert_eq!(expanded.logical_w, EXPANDED_WIDTH);
            assert_eq!(expanded.logical_h, EXPANDED_HEIGHT);
        }
    }

    #[test]
    fn hitbox_aligns_across_dpi_and_ui_scale() {
        let hb = HouseHitbox {
            x: 30.0,
            y: 12.0,
            width: 380.0,
            height: 300.0,
        };

        for (dpi, ui_scale) in [(1.0, 0.80), (1.5, 0.78), (2.0, 0.84), (1.0, 1.18)] {
            let win_w = (COMPACT_WIDTH * ui_scale).ceil();
            let win_h = (COMPACT_HEIGHT * ui_scale).ceil();
            let geom = CachedWinGeometry {
                x: 100.0,
                y: 50.0,
                w: win_w * dpi,
                h: win_h * dpi,
                scale: dpi,
            };

            // Center of house in CSS coords -> physical screen coords
            let center_phys_x = geom.x + (hb.x + hb.width / 2.0) * ui_scale * dpi;
            let center_phys_y = geom.y + (hb.y + hb.height / 2.0) * ui_scale * dpi;
            assert_eq!(
                cursor_in_house(center_phys_x, center_phys_y, geom, ui_scale, hb),
                (true, true)
            );

            // Top-left transparent corner outside house (css 2, 2) -> in window, not in house
            let corner_phys_x = geom.x + 2.0 * ui_scale * dpi;
            let corner_phys_y = geom.y + 2.0 * ui_scale * dpi;
            assert_eq!(
                cursor_in_house(corner_phys_x, corner_phys_y, geom, ui_scale, hb),
                (true, false)
            );

            // Exact top-left edge of house -> inside house
            let edge_phys_x = geom.x + hb.x * ui_scale * dpi;
            let edge_phys_y = geom.y + hb.y * ui_scale * dpi;
            assert_eq!(
                cursor_in_house(edge_phys_x, edge_phys_y, geom, ui_scale, hb),
                (true, true)
            );
        }
    }
}
