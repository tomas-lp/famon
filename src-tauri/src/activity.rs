use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

const GRACE_PERIOD: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SystemActivity {
    pub app_name: String,
    pub window_title: String,
    pub category: String,
    pub idle_secs: u64,
    pub now_playing: Option<String>,
    pub detail: String,
}

impl SystemActivity {
    /// Compares user-visible activity state, ignoring raw `idle_secs` ticks that
    /// don't change the rendered status.
    pub fn same_display_state(&self, other: &Self) -> bool {
        self.app_name == other.app_name
            && self.window_title == other.window_title
            && self.category == other.category
            && self.now_playing == other.now_playing
            && self.detail == other.detail
    }
}

#[derive(Debug, Clone, Default)]
struct BackgroundProc {
    app_name: String,
    app_path: String,
    window_title: String,
}

#[derive(Debug, Clone, Default)]
struct RawActivity {
    app_name: String,
    bundle_id: String,
    app_path: String,
    window_title: String,
    idle_secs: u64,
    now_playing: Option<String>,
    now_playing_app: Option<String>,
    background_procs: Vec<BackgroundProc>,
}

#[derive(Debug, Clone)]
struct HeldActivity {
    activity: SystemActivity,
    last_seen: Instant,
}

/// Stateful activity detector that adds:
/// - Background detection for real games (excluding launchers) so Alt+Tab keeps showing the game.
/// - Background detection for music playback (Spotify / Apple Music).
/// - A 60s grace period for `coding` and `meeting` so brief Alt+Tabs to docs/messages don't flicker.
#[derive(Debug, Default)]
pub struct ActivityTracker {
    held: Option<HeldActivity>,
}

impl ActivityTracker {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn reset(&mut self) {
        self.held = None;
    }

    pub fn poll(&mut self) -> SystemActivity {
        let raw = collect_raw_activity();
        self.evaluate(&raw, Instant::now())
    }

    fn evaluate(&mut self, raw: &RawActivity, now: Instant) -> SystemActivity {
        if raw.idle_secs >= 300 {
            self.held = None;
            return SystemActivity {
                app_name: String::new(),
                window_title: String::new(),
                category: "afk".to_string(),
                idle_secs: raw.idle_secs,
                now_playing: None,
                detail: format!("AFK · {}m", (raw.idle_secs / 60).max(5)),
            };
        }

        let app = raw.app_name.trim().to_lowercase();
        let bundle = raw.bundle_id.trim().to_lowercase();
        let title = raw.window_title.trim().to_lowercase();
        let browser = is_browser(&app, &bundle);

        // 1. Foreground meeting (held for 60s grace if user briefly Alt+Tabs)
        if let Some(meeting) = detect_meeting(&app, &bundle, &title, browser) {
            let act = SystemActivity {
                detail: format!("En reunión · {}", truncate_str(&meeting, 22)),
                app_name: meeting,
                window_title: String::new(),
                category: "meeting".to_string(),
                idle_secs: raw.idle_secs,
                now_playing: None,
            };
            self.held = Some(HeldActivity {
                activity: act.clone(),
                last_seen: now,
            });
            return act;
        }

        // 2. Foreground game or game launcher
        if let Some((game, is_launcher)) =
            detect_gaming(&app, &bundle, &raw.app_path, &title, browser)
        {
            self.held = None;
            let detail = if is_launcher {
                format!("En {}", truncate_str(&game, 26))
            } else {
                format!("Jugando {}", truncate_str(&game, 26))
            };
            return SystemActivity {
                app_name: game,
                window_title: String::new(),
                category: "gaming".to_string(),
                idle_secs: raw.idle_secs,
                now_playing: raw.now_playing.clone(),
                detail,
            };
        }

        // 3. Foreground code editor / IDE / terminal (held for 60s grace if user briefly Alt+Tabs)
        if let Some(editor) = detect_coding(&app, &bundle, &title) {
            let act = SystemActivity {
                detail: format!("Programando · {}", truncate_str(&editor, 20)),
                app_name: editor,
                window_title: String::new(),
                category: "coding".to_string(),
                idle_secs: raw.idle_secs,
                now_playing: raw.now_playing.clone(),
            };
            self.held = Some(HeldActivity {
                activity: act.clone(),
                last_seen: now,
            });
            return act;
        }

        // 4. Foreground music app or browser music tab (switches immediately)
        if let Some(music_app) = detect_music_app(&app, &bundle, &title, browser) {
            self.held = None;
            let detail = raw
                .now_playing
                .as_deref()
                .map(|track| truncate_str(track, 40))
                .unwrap_or_else(|| format!("Escuchando · {}", truncate_str(&music_app, 22)));
            return SystemActivity {
                app_name: music_app,
                window_title: String::new(),
                category: "music".to_string(),
                idle_secs: raw.idle_secs,
                now_playing: raw.now_playing.clone(),
                detail,
            };
        }

        // Foreground app is NOT relevant. Check meeting grace -> background game -> coding grace -> background music -> chill.
        if let Some(held) = self.active_held("meeting", now) {
            return SystemActivity {
                idle_secs: raw.idle_secs,
                ..held
            };
        }

        if let Some(bg_game) = detect_background_game(&raw.background_procs) {
            self.held = None;
            return SystemActivity {
                detail: format!("Jugando {}", truncate_str(&bg_game, 26)),
                app_name: bg_game,
                window_title: String::new(),
                category: "gaming".to_string(),
                idle_secs: raw.idle_secs,
                now_playing: raw.now_playing.clone(),
            };
        }

        if let Some(held) = self.active_held("coding", now) {
            return SystemActivity {
                idle_secs: raw.idle_secs,
                now_playing: raw.now_playing.clone(),
                ..held
            };
        }

        // Any previous held activity has expired.
        self.held = None;

        if let Some(track) = &raw.now_playing {
            let music_app = raw
                .now_playing_app
                .clone()
                .unwrap_or_else(|| "Música".to_string());
            return SystemActivity {
                app_name: music_app,
                window_title: String::new(),
                category: "music".to_string(),
                idle_secs: raw.idle_secs,
                now_playing: Some(track.clone()),
                detail: truncate_str(track, 40),
            };
        }

        // Any other application is intentionally ignored — never leak unrelated apps.
        SystemActivity {
            app_name: String::new(),
            window_title: String::new(),
            category: "chill".to_string(),
            idle_secs: raw.idle_secs,
            now_playing: None,
            detail: "En sala".to_string(),
        }
    }

    fn active_held(&self, category: &str, now: Instant) -> Option<SystemActivity> {
        let held = self.held.as_ref()?;
        if held.activity.category == category
            && now.saturating_duration_since(held.last_seen) < GRACE_PERIOD
        {
            Some(held.activity.clone())
        } else {
            None
        }
    }
}

fn is_browser(app: &str, bundle: &str) -> bool {
    const BROWSER_PROCS: &[&str] = &[
        "google chrome",
        "chrome",
        "google chrome canary",
        "chromium",
        "safari",
        "safari technology preview",
        "arc",
        "firefox",
        "firefox developer edition",
        "firefox nightly",
        "brave browser",
        "brave",
        "microsoft edge",
        "msedge",
        "edge",
        "opera",
        "opera gx",
        "vivaldi",
        "zen",
        "zen browser",
        "orion",
        "dia",
        "comet",
        "waterfox",
        "librewolf",
        "floorp",
        "helium",
    ];
    const BROWSER_BUNDLES: &[&str] = &[
        "com.google.chrome",
        "com.apple.safari",
        "company.thebrowser.browser",
        "org.mozilla.firefox",
        "com.brave.browser",
        "com.microsoft.edgemac",
        "com.operasoftware.opera",
        "com.vivaldi.vivaldi",
        "app.zen-browser.zen",
        "com.kagi.kagimacos",
    ];

    BROWSER_PROCS.contains(&app)
        || BROWSER_BUNDLES
            .iter()
            .any(|b| bundle == *b || bundle.starts_with(&format!("{b}.")))
}

fn detect_meeting(app: &str, bundle: &str, title: &str, browser: bool) -> Option<String> {
    if bundle.starts_with("us.zoom.") || matches!(app, "zoom.us" | "zoom" | "zoom workplace") {
        return Some("Zoom".to_string());
    }
    if bundle.starts_with("com.microsoft.teams")
        || matches!(
            app,
            "microsoft teams"
                | "microsoft teams (work or school)"
                | "microsoft teams classic"
                | "msteams"
                | "ms-teams"
                | "teams"
        )
    {
        return Some("Microsoft Teams".to_string());
    }
    if bundle == "com.apple.facetime" || app == "facetime" {
        return Some("FaceTime".to_string());
    }
    if bundle.contains("webex")
        || matches!(
            app,
            "webex" | "cisco webex" | "cisco webex meetings" | "ciscocollabhost"
        )
    {
        return Some("Webex".to_string());
    }
    if bundle.starts_with("com.skype.") || app == "skype" {
        return Some("Skype".to_string());
    }
    if app == "whereby" {
        return Some("Whereby".to_string());
    }
    if bundle == "app.tuple.app" || app == "tuple" {
        return Some("Tuple".to_string());
    }
    if bundle.contains("co.around") || app == "around" {
        return Some("Around".to_string());
    }

    if (app == "slack" || bundle == "com.tinyspeck.slackmacgap") && title.contains("huddle") {
        return Some("Slack Huddle".to_string());
    }

    if browser {
        if title.contains("google meet")
            || title.contains("meet.google.com")
            || title.starts_with("meet - ")
            || title.starts_with("meet – ")
        {
            return Some("Google Meet".to_string());
        }
        if title.contains("zoom meeting")
            || title.contains("zoom workplace")
            || title.contains("zoom.us")
        {
            return Some("Zoom".to_string());
        }
        if title.contains("jitsi meet") {
            return Some("Jitsi Meet".to_string());
        }
        if title.contains("whereby") {
            return Some("Whereby".to_string());
        }
        if title.contains("microsoft teams")
            && (title.contains("meeting")
                || title.contains("call")
                || title.contains("reunión")
                || title.contains("reunion")
                || title.contains("llamada"))
        {
            return Some("Microsoft Teams".to_string());
        }
    }

    None
}

fn is_ignored_game_helper_binary(exec_lower: &str) -> bool {
    const IGNORED_SUBSTRS: &[&str] = &[
        "crashhandler",
        "crashreporter",
        "crashpad",
        "webhelper",
        "cefprocess",
        "vcredist",
        "dxsetup",
        "unins000",
        "beservice",
        "easyanticheat",
    ];
    exec_lower == "launcher" || IGNORED_SUBSTRS.iter().any(|s| exec_lower.contains(s))
}

fn extract_game_from_install_path(raw_path: &str) -> Option<String> {
    if raw_path.is_empty() {
        return None;
    }
    let normalized = raw_path.replace('\\', "/");
    let lower = normalized.to_lowercase();

    if let Some(exec_name) = lower.rsplit('/').next() {
        let stem = exec_name.strip_suffix(".exe").unwrap_or(exec_name);
        if is_ignored_game_helper_binary(stem) {
            return None;
        }
    }

    const MARKERS: &[(&str, &[&str])] = &[
        ("/steamapps/common/", &["steamworks shared", "proton"]),
        (
            "/epic games/",
            &["launcher", "directxredist", "epic online services"],
        ),
        ("/gog galaxy/games/", &[]),
        ("/xboxgames/", &[]),
        ("/ea games/", &[]),
        ("/ubisoft game launcher/games/", &[]),
        ("/riot games/", &["riot client", "riot vanguard"]),
    ];

    for (marker, excluded) in MARKERS {
        if let Some(idx) = lower.find(marker) {
            let after = &normalized[idx + marker.len()..];
            let folder = after.split('/').next().unwrap_or("").trim();
            if folder.is_empty() {
                continue;
            }
            let folder_lower = folder.to_lowercase();
            if excluded.iter().any(|e| folder_lower.starts_with(e)) {
                continue;
            }
            let clean = folder.strip_suffix(".app").unwrap_or(folder).trim();
            if !clean.is_empty() {
                return Some(clean.to_string());
            }
        }
    }

    None
}

const GAME_LAUNCHERS: &[(&str, &str)] = &[
    ("steam", "Steam"),
    ("steam_osx", "Steam"),
    ("steamwebhelper", "Steam"),
    ("epicgameslauncher", "Epic Games"),
    ("epic games launcher", "Epic Games"),
    ("epic games", "Epic Games"),
    ("riotclientux", "Riot Client"),
    ("riot client", "Riot Client"),
    ("riotclientservices", "Riot Client"),
    ("battle.net", "Battle.net"),
    ("battlenet", "Battle.net"),
    ("galaxyclient", "GOG Galaxy"),
    ("gog galaxy", "GOG Galaxy"),
    ("heroic", "Heroic"),
    ("eadesktop", "EA App"),
    ("ea app", "EA App"),
    ("ubisoft connect", "Ubisoft Connect"),
    ("upc", "Ubisoft Connect"),
    ("playnite.desktopapp", "Playnite"),
    ("playnite.fullscreenapp", "Playnite"),
    ("minecraft launcher", "Minecraft Launcher"),
    ("prismlauncher", "Prism Launcher"),
    ("modrinth app", "Modrinth"),
];

const KNOWN_GAMES: &[(&str, &str)] = &[
    ("valorant", "Valorant"),
    ("valorant-win64-shipping", "Valorant"),
    ("league of legends", "League of Legends"),
    ("leagueclient", "League of Legends"),
    ("leagueclientux", "League of Legends"),
    ("leagueoflegend", "League of Legends"),
    ("leagueoflegends", "League of Legends"),
    ("cs2", "Counter-Strike 2"),
    ("csgo", "Counter-Strike"),
    ("counter-strike 2", "Counter-Strike 2"),
    ("counter-strike", "Counter-Strike"),
    ("dota2", "Dota 2"),
    ("dota 2", "Dota 2"),
    ("minecraft", "Minecraft"),
    ("minecraft.windows", "Minecraft"),
    ("lunar client", "Minecraft"),
    ("badlion client", "Minecraft"),
    ("roblox", "Roblox"),
    ("robloxplayer", "Roblox"),
    ("robloxplayerbeta", "Roblox"),
    ("fortnite", "Fortnite"),
    ("fortniteclient-win64-shipping", "Fortnite"),
    ("r5apex", "Apex Legends"),
    ("apex legends", "Apex Legends"),
    ("overwatch", "Overwatch"),
    ("overwatch 2", "Overwatch 2"),
    ("eldenring", "Elden Ring"),
    ("elden ring", "Elden Ring"),
    ("hollow_knight", "Hollow Knight"),
    ("hollow knight", "Hollow Knight"),
    ("hollow knight silksong", "Hollow Knight: Silksong"),
    ("silksong", "Hollow Knight: Silksong"),
    ("balatro", "Balatro"),
    ("stardew valley", "Stardew Valley"),
    ("stardewvalley", "Stardew Valley"),
    ("stardewmoddingapi", "Stardew Valley"),
    ("terraria", "Terraria"),
    ("gta5", "GTA V"),
    ("gtav", "GTA V"),
    ("grand theft auto v", "GTA V"),
    ("genshinimpact", "Genshin Impact"),
    ("genshin impact", "Genshin Impact"),
    ("starrail", "Honkai: Star Rail"),
    ("honkai: star rail", "Honkai: Star Rail"),
    ("rocketleague", "Rocket League"),
    ("rocket league", "Rocket League"),
    ("wow", "World of Warcraft"),
    ("wowclassic", "World of Warcraft"),
    ("world of warcraft", "World of Warcraft"),
    ("hearthstone", "Hearthstone"),
    ("diablo iv", "Diablo IV"),
    ("diabloiv", "Diablo IV"),
    ("cyberpunk2077", "Cyberpunk 2077"),
    ("cyberpunk 2077", "Cyberpunk 2077"),
    ("bg3", "Baldur's Gate 3"),
    ("bg3_dx11", "Baldur's Gate 3"),
    ("baldur's gate 3", "Baldur's Gate 3"),
    ("witcher3", "The Witcher 3"),
    ("the witcher 3", "The Witcher 3"),
    ("rdr2", "Red Dead Redemption 2"),
    ("red dead redemption 2", "Red Dead Redemption 2"),
    ("hades", "Hades"),
    ("hades2", "Hades II"),
    ("hades ii", "Hades II"),
    ("celeste", "Celeste"),
    ("factorio", "Factorio"),
    ("rimworld", "RimWorld"),
    ("civilizationvi", "Civilization VI"),
    ("civ6", "Civilization VI"),
    ("civilizationvii", "Civilization VII"),
    ("project8", "Deadlock"),
    ("deadlock", "Deadlock"),
    ("helldivers2", "Helldivers 2"),
    ("lethal company", "Lethal Company"),
    ("phasmophobia", "Phasmophobia"),
    ("palworld", "Palworld"),
    ("palworld-win64-shipping", "Palworld"),
    ("among us", "Among Us"),
    ("fallguys_client_game", "Fall Guys"),
    ("fall guys", "Fall Guys"),
    ("destiny2", "Destiny 2"),
    ("warframe", "Warframe"),
    ("warframe.x64", "Warframe"),
    ("pathofexile", "Path of Exile"),
    ("pathofexilesteam", "Path of Exile"),
    ("pathofexile2", "Path of Exile 2"),
    ("pathofexile2steam", "Path of Exile 2"),
    ("rainbowsix", "Rainbow Six Siege"),
    ("rainbowsix_be", "Rainbow Six Siege"),
    ("rustclient", "Rust"),
    ("escapefromtarkov", "Escape from Tarkov"),
    ("deadbydaylight", "Dead by Daylight"),
    ("deadbydaylight-win64-shipping", "Dead by Daylight"),
    ("tf_win64", "Team Fortress 2"),
    ("osu!", "osu!"),
    ("osu", "osu!"),
    ("geometrydash", "Geometry Dash"),
    ("geometry dash", "Geometry Dash"),
    ("valheim", "Valheim"),
    ("projectzomboid", "Project Zomboid"),
    ("projectzomboid64", "Project Zomboid"),
    ("retroarch", "RetroArch"),
    ("openemu", "OpenEmu"),
    ("dolphin", "Dolphin"),
    ("ryujinx", "Ryujinx"),
    ("pcsx2", "PCSX2"),
    ("rpcs3", "RPCS3"),
    ("cemu", "Cemu"),
    ("ppsspp", "PPSSPP"),
    ("mgba", "mGBA"),
];

fn match_known_game_name(name_lower: &str) -> Option<&'static str> {
    for (proc_name, display) in KNOWN_GAMES {
        if name_lower == *proc_name {
            return Some(*display);
        }
    }
    None
}

fn match_launcher(app: &str, bundle: &str) -> Option<&'static str> {
    if bundle == "com.valvesoftware.steam" {
        return Some("Steam");
    }
    if bundle == "com.epicgames.epicgameslauncher" {
        return Some("Epic Games");
    }
    if bundle == "net.battle.app" {
        return Some("Battle.net");
    }
    if bundle == "com.heroicgameslauncher.hgl" {
        return Some("Heroic");
    }
    if bundle == "com.mojang.minecraftlauncher" {
        return Some("Minecraft Launcher");
    }
    for (proc_name, display) in GAME_LAUNCHERS {
        if app == *proc_name {
            return Some(*display);
        }
    }
    None
}

fn detect_real_game(app: &str, bundle: &str, raw_path: &str, title: &str) -> Option<String> {
    if match_launcher(app, bundle).is_some() {
        return None;
    }

    // Any executable launched from Steam / Epic / GOG / Riot / Xbox / EA / Ubisoft folders.
    if let Some(folder_game) = extract_game_from_install_path(raw_path) {
        return Some(folder_game);
    }

    // Java Edition Minecraft (by window title or Minecraft runtime path).
    if matches!(app, "java" | "javaw") {
        let path_lower = raw_path.replace('\\', "/").to_lowercase();
        if title.contains("minecraft") || path_lower.contains("/minecraft/runtime/") {
            return Some("Minecraft".to_string());
        }
    }

    if bundle.starts_with("com.riotgames.league") {
        return Some("League of Legends".to_string());
    }
    if bundle.starts_with("com.roblox.") {
        return Some("Roblox".to_string());
    }

    if let Some(display) = match_known_game_name(app) {
        return Some(display.to_string());
    }

    // Check macOS `.app` bundle folder name from path (e.g. `/Applications/Stardew Valley.app/...`)
    // unless the running binary itself is a generic launcher/helper.
    if !raw_path.is_empty() && !is_ignored_game_helper_binary(app) {
        let normalized = raw_path.replace('\\', "/");
        for segment in normalized.split('/') {
            if let Some(bundle_name) = segment.strip_suffix(".app") {
                let lower = bundle_name.to_lowercase();
                if let Some(display) = match_known_game_name(&lower) {
                    return Some(display.to_string());
                }
            }
        }
    }

    None
}

/// Returns `(display_name, is_launcher)` when the foreground app is a game,
/// emulator, or game launcher.
fn detect_gaming(
    app: &str,
    bundle: &str,
    raw_path: &str,
    title: &str,
    browser: bool,
) -> Option<(String, bool)> {
    if browser {
        return None;
    }

    if let Some(launcher) = match_launcher(app, bundle) {
        return Some((launcher.to_string(), true));
    }

    detect_real_game(app, bundle, raw_path, title).map(|game| (game, false))
}

/// Detects a real game (NEVER launchers!) currently running in the background.
fn detect_background_game(procs: &[BackgroundProc]) -> Option<String> {
    for p in procs {
        let app = p.app_name.trim().to_lowercase();
        let title = p.window_title.trim().to_lowercase();
        if is_browser(&app, "") {
            continue;
        }
        if let Some(game) = detect_real_game(&app, "", &p.app_path, &title) {
            return Some(game);
        }
    }
    None
}

fn detect_coding(app: &str, bundle: &str, title: &str) -> Option<String> {
    const CODING_BUNDLES: &[(&str, &str)] = &[
        ("com.microsoft.vscodeinsiders", "VS Code Insiders"),
        ("com.microsoft.vscode", "VS Code"),
        ("com.vscodium", "VSCodium"),
        ("com.todesktop.230313mzl4w4u92", "Cursor"),
        ("com.exafunction.windsurf", "Windsurf"),
        ("dev.zed.zed", "Zed"),
        ("com.apple.dt.xcode", "Xcode"),
        ("com.google.android.studio", "Android Studio"),
        ("com.jetbrains.intellij", "IntelliJ IDEA"),
        ("com.jetbrains.webstorm", "WebStorm"),
        ("com.jetbrains.pycharm", "PyCharm"),
        ("com.jetbrains.rustrover", "RustRover"),
        ("com.jetbrains.goland", "GoLand"),
        ("com.jetbrains.rider", "Rider"),
        ("com.jetbrains.phpstorm", "PhpStorm"),
        ("com.jetbrains.clion", "CLion"),
        ("com.jetbrains.rubymine", "RubyMine"),
        ("com.jetbrains.datagrip", "DataGrip"),
        ("com.jetbrains.fleet", "Fleet"),
        ("com.sublimetext", "Sublime Text"),
        ("com.panic.nova", "Nova"),
        ("com.apple.terminal", "Terminal"),
        ("com.googlecode.iterm2", "iTerm2"),
        ("dev.warp.warp", "Warp"),
        ("org.alacritty", "Alacritty"),
        ("net.kovidgoyal.kitty", "Kitty"),
        ("com.mitchellh.ghostty", "Ghostty"),
        ("com.github.wez.wezterm", "WezTerm"),
        ("co.zeit.hyper", "Hyper"),
        ("org.godotengine.godot", "Godot"),
        ("com.unity3d.unityeditor", "Unity"),
        ("com.epicgames.unrealeditor", "Unreal Engine"),
    ];

    if bundle.contains("antigravity") {
        return Some("Antigravity".to_string());
    }
    for (prefix, display) in CODING_BUNDLES {
        if bundle == *prefix
            || bundle.starts_with(&format!("{prefix}."))
            || bundle.starts_with(&format!("{prefix}-"))
        {
            return Some((*display).to_string());
        }
    }

    const CODING_PROCS: &[(&str, &str)] = &[
        ("code", "VS Code"),
        ("visual studio code", "VS Code"),
        ("vscode", "VS Code"),
        ("code - insiders", "VS Code Insiders"),
        ("visual studio code - insiders", "VS Code Insiders"),
        ("vscodium", "VSCodium"),
        ("codium", "VSCodium"),
        ("cursor", "Cursor"),
        ("windsurf", "Windsurf"),
        ("antigravity", "Antigravity"),
        ("zed", "Zed"),
        ("zed-preview", "Zed"),
        ("xcode", "Xcode"),
        ("android studio", "Android Studio"),
        ("studio64", "Android Studio"),
        ("intellij idea", "IntelliJ IDEA"),
        ("idea", "IntelliJ IDEA"),
        ("idea64", "IntelliJ IDEA"),
        ("webstorm", "WebStorm"),
        ("webstorm64", "WebStorm"),
        ("pycharm", "PyCharm"),
        ("pycharm64", "PyCharm"),
        ("rustrover", "RustRover"),
        ("rustrover64", "RustRover"),
        ("goland", "GoLand"),
        ("goland64", "GoLand"),
        ("rider", "Rider"),
        ("rider64", "Rider"),
        ("phpstorm", "PhpStorm"),
        ("phpstorm64", "PhpStorm"),
        ("clion", "CLion"),
        ("clion64", "CLion"),
        ("rubymine", "RubyMine"),
        ("rubymine64", "RubyMine"),
        ("datagrip", "DataGrip"),
        ("datagrip64", "DataGrip"),
        ("fleet", "Fleet"),
        ("devenv", "Visual Studio"),
        ("visual studio", "Visual Studio"),
        ("sublime text", "Sublime Text"),
        ("sublime_text", "Sublime Text"),
        ("neovim", "Neovim"),
        ("nvim", "Neovim"),
        ("nvim-qt", "Neovim"),
        ("neovide", "Neovim"),
        ("vim", "Vim"),
        ("gvim", "Vim"),
        ("macvim", "Vim"),
        ("emacs", "Emacs"),
        ("nova", "Nova"),
        ("lapce", "Lapce"),
        ("trae", "Trae"),
        ("kiro", "Kiro"),
        ("eclipse", "Eclipse"),
        ("godot", "Godot"),
        ("unity", "Unity"),
        ("unity editor", "Unity"),
        ("unrealeditor", "Unreal Engine"),
        ("unreal editor", "Unreal Engine"),
        ("terminal", "Terminal"),
        ("iterm", "iTerm2"),
        ("iterm2", "iTerm2"),
        ("warp", "Warp"),
        ("alacritty", "Alacritty"),
        ("kitty", "Kitty"),
        ("ghostty", "Ghostty"),
        ("wezterm", "WezTerm"),
        ("wezterm-gui", "WezTerm"),
        ("hyper", "Hyper"),
        ("windowsterminal", "Windows Terminal"),
    ];

    for (proc_name, display) in CODING_PROCS {
        if app == *proc_name {
            return Some((*display).to_string());
        }
    }

    if app == "electron" {
        if title.contains("visual studio code") {
            return Some("VS Code".to_string());
        }
        if title.contains("vscodium") {
            return Some("VSCodium".to_string());
        }
        if title.ends_with("— cursor") || title.ends_with("- cursor") {
            return Some("Cursor".to_string());
        }
        if title.ends_with("— windsurf") || title.ends_with("- windsurf") {
            return Some("Windsurf".to_string());
        }
        if title.contains("antigravity") {
            return Some("Antigravity".to_string());
        }
    }

    None
}

fn detect_music_app(app: &str, bundle: &str, title: &str, browser: bool) -> Option<String> {
    const MUSIC_BUNDLES: &[(&str, &str)] = &[
        ("com.spotify.client", "Spotify"),
        ("com.apple.music", "Apple Music"),
        ("com.tidal.desktop", "Tidal"),
        ("com.deezer.deezer-desktop", "Deezer"),
        ("sh.cider.electron", "Cider"),
    ];

    for (b, display) in MUSIC_BUNDLES {
        if bundle == *b {
            return Some((*display).to_string());
        }
    }

    const MUSIC_PROCS: &[(&str, &str)] = &[
        ("spotify", "Spotify"),
        ("music", "Apple Music"),
        ("apple music", "Apple Music"),
        ("applemusic", "Apple Music"),
        ("tidal", "Tidal"),
        ("deezer", "Deezer"),
        ("soundcloud", "SoundCloud"),
        ("youtube music", "YouTube Music"),
        ("youtube-music", "YouTube Music"),
        ("ytmdesktop", "YouTube Music"),
        ("pear-desktop", "YouTube Music"),
        ("cider", "Cider"),
        ("qobuz", "Qobuz"),
        ("amazon music", "Amazon Music"),
        ("audirvana", "Audirvana"),
        ("vox", "VOX"),
        ("swinsian", "Swinsian"),
        ("foobar2000", "foobar2000"),
    ];

    for (proc_name, display) in MUSIC_PROCS {
        if app == *proc_name {
            return Some((*display).to_string());
        }
    }

    if browser {
        if title.contains("youtube music") || title.contains("music.youtube") {
            return Some("YouTube Music".to_string());
        }
        if title.contains("spotify") {
            return Some("Spotify".to_string());
        }
        if title.contains("soundcloud") {
            return Some("SoundCloud".to_string());
        }
        if title.contains("apple music") || title.contains("music.apple.com") {
            return Some("Apple Music".to_string());
        }
        if title.contains("tidal") {
            return Some("Tidal".to_string());
        }
        if title.contains("deezer") {
            return Some("Deezer".to_string());
        }
    }

    None
}

fn truncate_str(s: &str, max_chars: usize) -> String {
    if s.chars().count() <= max_chars {
        s.to_string()
    } else {
        let mut out: String = s.chars().take(max_chars.saturating_sub(1)).collect();
        out.push('…');
        out
    }
}

#[cfg(target_os = "macos")]
fn collect_raw_activity() -> RawActivity {
    use std::process::Command;

    let script = r#"
set appName to ""
set bundleId to ""
set appPath to ""
set winTitle to ""
set nowPlaying to ""
set nowPlayingApp to ""
try
  tell application "System Events"
    set frontProc to first application process whose frontmost is true
    set appName to name of frontProc
    try
      set bId to bundle identifier of frontProc
      if bId is not missing value then set bundleId to (bId as text)
    end try
    try
      set aFile to application file of frontProc
      if aFile is not missing value then set appPath to POSIX path of aFile
    end try
    if appPath is "" then
      try
        set pFile to file of frontProc
        if pFile is not missing value then set appPath to POSIX path of pFile
      end try
    end if
    try
      set wName to name of front window of frontProc
      if wName is not missing value then set winTitle to (wName as text)
    end try
  end tell
end try
try
  if application "Spotify" is running then
    tell application "Spotify"
      if player state is playing then
        set nowPlaying to (artist of current track) & " - " & (name of current track)
        set nowPlayingApp to "Spotify"
      end if
    end tell
  end if
end try
if nowPlaying is "" then
  try
    if application "Music" is running then
      tell application "Music"
        if player state is playing then
          set nowPlaying to (artist of current track) & " - " & (name of current track)
          set nowPlayingApp to "Apple Music"
        end if
      end tell
    end if
  end try
end if
return appName & "|||" & bundleId & "|||" & appPath & "|||" & winTitle & "|||" & nowPlaying & "|||" & nowPlayingApp
"#;

    let mut raw = Command::new("osascript")
        .args(["-e", script])
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                let text = String::from_utf8_lossy(&o.stdout).trim().to_string();
                let mut parts = text.split("|||");
                let app_name = parts.next().unwrap_or("").trim().to_string();
                let bundle_id = parts.next().unwrap_or("").trim().to_string();
                let app_path = parts.next().unwrap_or("").trim().to_string();
                let window_title = parts.next().unwrap_or("").trim().to_string();
                let now_playing = parts
                    .next()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                let now_playing_app = parts
                    .next()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                Some(RawActivity {
                    app_name,
                    bundle_id,
                    app_path,
                    window_title,
                    idle_secs: 0,
                    now_playing,
                    now_playing_app,
                    background_procs: Vec::new(),
                })
            } else {
                None
            }
        })
        .unwrap_or_default();

    // Combine idle time + running process paths into ONE single fast shell call (no extra permissions).
    if let Ok(o) = Command::new("sh")
        .args([
            "-c",
            "ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF/1000000000); exit}'; echo '---PROCS---'; /bin/ps -axo comm=",
        ])
        .output()
    {
        if o.status.success() {
            let stdout = String::from_utf8_lossy(&o.stdout);
            if let Some((idle_part, procs_part)) = stdout.split_once("---PROCS---") {
                raw.idle_secs = idle_part.trim().parse::<u64>().unwrap_or(0);
                raw.background_procs = procs_part
                    .lines()
                    .filter_map(|line| {
                        let path = line.trim();
                        if path.is_empty() {
                            return None;
                        }
                        let name = path.rsplit('/').next().unwrap_or(path).trim();
                        if name.is_empty() {
                            return None;
                        }
                        Some(BackgroundProc {
                            app_name: name.to_string(),
                            app_path: path.to_string(),
                            window_title: String::new(),
                        })
                    })
                    .collect();
            }
        }
    }

    raw
}

#[cfg(target_os = "windows")]
fn collect_raw_activity() -> RawActivity {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let ps_script = r#"
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class FamonWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  public static uint IdleSecs() {
    LASTINPUTINFO info = new LASTINPUTINFO();
    info.cbSize = (uint)Marshal.SizeOf(info);
    if (GetLastInputInfo(ref info)) {
      return ((uint)Environment.TickCount - info.dwTime) / 1000;
    }
    return 0;
  }
}
"@
$hwnd = [FamonWin]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 256
[void][FamonWin]::GetWindowText($hwnd, $sb, 256)
$pidOut = 0
[void][FamonWin]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
$proc = ""
$procPath = ""
try {
  $pObj = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
  if ($pObj) {
    $proc = $pObj.ProcessName
    try { $procPath = $pObj.Path } catch {}
  }
} catch {}
$idle = [FamonWin]::IdleSecs()
$spotify = ""
try {
  $sp = Get-Process -Name Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -ne "" } | Select-Object -First 1
  if ($sp -and $sp.MainWindowTitle -ne "Spotify" -and $sp.MainWindowTitle -ne "Spotify Premium") {
    $spotify = $sp.MainWindowTitle
  }
} catch {}
$bgList = @()
try {
  Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Id -ne $pidOut } | ForEach-Object {
    $bp = ""
    try { $bp = $_.Path } catch {}
    $bt = ""
    try { $bt = $_.MainWindowTitle } catch {}
    $bgList += "$($_.ProcessName)@@$bp@@$bt"
  }
} catch {}
$bgStr = $bgList -join ";;"
Write-Output "$proc|||$procPath|||$($sb.ToString())|||$idle|||$spotify|||$bgStr"
"#;

    let output = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            ps_script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(o) = output {
        if o.status.success() {
            let line = String::from_utf8_lossy(&o.stdout).trim().to_string();
            let parts: Vec<&str> = line.split("|||").collect();
            let now_playing = parts
                .get(4)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let background_procs = parts
                .get(5)
                .map(|s| {
                    s.split(";;")
                        .filter_map(|entry| {
                            let mut fields = entry.split("@@");
                            let app_name = fields.next()?.trim().to_string();
                            if app_name.is_empty() {
                                return None;
                            }
                            let app_path = fields.next().unwrap_or("").trim().to_string();
                            let window_title = fields.next().unwrap_or("").trim().to_string();
                            Some(BackgroundProc {
                                app_name,
                                app_path,
                                window_title,
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();

            return RawActivity {
                app_name: parts.first().copied().unwrap_or("").trim().to_string(),
                bundle_id: String::new(),
                app_path: parts.get(1).copied().unwrap_or("").trim().to_string(),
                window_title: parts.get(2).copied().unwrap_or("").trim().to_string(),
                idle_secs: parts
                    .get(3)
                    .and_then(|s| s.trim().parse::<u64>().ok())
                    .unwrap_or(0),
                now_playing_app: now_playing.as_ref().map(|_| "Spotify".to_string()),
                now_playing,
                background_procs,
            };
        }
    }

    RawActivity::default()
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn collect_raw_activity() -> RawActivity {
    RawActivity::default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(app: &str) -> RawActivity {
        RawActivity {
            app_name: app.to_string(),
            ..Default::default()
        }
    }

    fn eval_once(r: &RawActivity) -> SystemActivity {
        let mut tracker = ActivityTracker::new();
        tracker.evaluate(r, Instant::now())
    }

    #[test]
    fn ignores_irrelevant_apps_and_never_leaks_their_names() {
        for app in [
            "Finder",
            "Google Chrome",
            "Safari",
            "WhatsApp",
            "Messages",
            "Mail",
            "Notes",
            "Notion",
            "Obsidian",
            "Preview",
            "Figma",
            "Slack",
            "Discord",
            "System Settings",
            "1Password",
            "Archive Utility",
            "famon",
            "Escritorio",
        ] {
            let mut r = raw(app);
            r.window_title = "Private Bank Statement - stardew.pdf".to_string();
            let act = eval_once(&r);
            assert_eq!(act.category, "chill", "expected chill for {app}");
            assert_eq!(act.detail, "En sala", "unexpected detail for {app}");
            assert!(act.app_name.is_empty(), "leaked app_name for {app}");
            assert!(act.window_title.is_empty(), "leaked window_title for {app}");
        }
    }

    #[test]
    fn detects_code_editors_including_macos_electron_vscode() {
        let mut vscode_mac = raw("Electron");
        vscode_mac.bundle_id = "com.microsoft.VSCode".to_string();
        vscode_mac.window_title = "secret.env — monterolab — Visual Studio Code".to_string();
        let act = eval_once(&vscode_mac);
        assert_eq!(act.category, "coding");
        assert_eq!(act.app_name, "VS Code");
        assert_eq!(act.detail, "Programando · VS Code");
        assert!(act.window_title.is_empty());

        let cursor = eval_once(&raw("Cursor"));
        assert_eq!(cursor.category, "coding");
        assert_eq!(cursor.detail, "Programando · Cursor");

        let zed = eval_once(&raw("Zed"));
        assert_eq!(zed.category, "coding");
        assert_eq!(zed.detail, "Programando · Zed");
    }

    #[test]
    fn detects_games_by_known_process_or_install_path_without_title_false_positives() {
        let val = eval_once(&raw("VALORANT-Win64-Shipping"));
        assert_eq!(val.category, "gaming");
        assert_eq!(val.detail, "Jugando Valorant");

        let mut indie = raw("UnityPlayer");
        indie.app_path =
            r"C:\Program Files (x86)\Steam\steamapps\common\Schedule I\Schedule I.exe".to_string();
        let act = eval_once(&indie);
        assert_eq!(act.category, "gaming");
        assert_eq!(act.app_name, "Schedule I");
        assert_eq!(act.detail, "Jugando Schedule I");

        let steam = eval_once(&raw("Steam"));
        assert_eq!(steam.category, "gaming");
        assert_eq!(steam.detail, "En Steam");

        let mut chrome = raw("Google Chrome");
        chrome.window_title = "Stardew Valley Wiki - Google Chrome".to_string();
        let act = eval_once(&chrome);
        assert_eq!(act.category, "chill");
        assert_eq!(act.detail, "En sala");
    }

    #[test]
    fn detects_real_games_in_background_but_ignores_background_launchers_and_helpers() {
        // Real game running in background while user Alt+Tabbed to Chrome
        let mut chrome_with_game = raw("Google Chrome");
        chrome_with_game.background_procs = vec![
            BackgroundProc {
                app_name: "steam_osx".to_string(),
                app_path: "/Applications/Steam.app/Contents/MacOS/steam_osx".to_string(),
                window_title: String::new(),
            },
            BackgroundProc {
                app_name: "UnityPlayer".to_string(),
                app_path: "/Users/me/Library/Application Support/Steam/steamapps/common/Hollow Knight/hollow_knight.app/Contents/MacOS/hollow_knight".to_string(),
                window_title: String::new(),
            },
        ];
        let act = eval_once(&chrome_with_game);
        assert_eq!(act.category, "gaming");
        assert_eq!(act.app_name, "Hollow Knight");
        assert_eq!(act.detail, "Jugando Hollow Knight");

        // Launchers & crash handlers alone in background must NOT trigger gaming
        let mut chrome_with_launchers = raw("Google Chrome");
        chrome_with_launchers.background_procs = vec![
            BackgroundProc {
                app_name: "Steam".to_string(),
                app_path: r"C:\Program Files (x86)\Steam\steam.exe".to_string(),
                window_title: "Steam".to_string(),
            },
            BackgroundProc {
                app_name: "Battle.net".to_string(),
                app_path: "/Applications/Battle.net.app/Contents/MacOS/Battle.net".to_string(),
                window_title: String::new(),
            },
            BackgroundProc {
                app_name: "UnityCrashHandler64".to_string(),
                app_path: r"C:\Steam\steamapps\common\Balatro\UnityCrashHandler64.exe".to_string(),
                window_title: String::new(),
            },
        ];
        let act = eval_once(&chrome_with_launchers);
        assert_eq!(act.category, "chill");
        assert_eq!(act.detail, "En sala");
    }

    #[test]
    fn holds_coding_and_meeting_for_grace_period_then_expires() {
        let mut tracker = ActivityTracker::new();
        let t0 = Instant::now();

        // Start coding in Cursor
        let act0 = tracker.evaluate(&raw("Cursor"), t0);
        assert_eq!(act0.category, "coding");
        assert_eq!(act0.detail, "Programando · Cursor");

        // Alt+Tab to Chrome after 20s -> still held as coding
        let mut chrome = raw("Google Chrome");
        chrome.now_playing = Some("Daft Punk - Instant Crush".to_string());
        chrome.now_playing_app = Some("Spotify".to_string());
        let act20 = tracker.evaluate(&chrome, t0 + Duration::from_secs(20));
        assert_eq!(act20.category, "coding");
        assert_eq!(act20.detail, "Programando · Cursor");
        assert_eq!(act20.now_playing.as_deref(), Some("Daft Punk - Instant Crush"));

        // Still in Chrome at 60s -> grace expires, falls through to background music
        let act60 = tracker.evaluate(&chrome, t0 + Duration::from_secs(60));
        assert_eq!(act60.category, "music");
        assert_eq!(act60.detail, "Daft Punk - Instant Crush");

        // Switch to Google Meet -> held for 60s when Alt+Tabbing to Finder
        let mut meet = raw("Google Chrome");
        meet.window_title = "Meet - abc-defg-hij - Google Chrome".to_string();
        let act_meet = tracker.evaluate(&meet, t0 + Duration::from_secs(70));
        assert_eq!(act_meet.category, "meeting");
        assert_eq!(act_meet.detail, "En reunión · Google Meet");

        let act_finder_30 = tracker.evaluate(&raw("Finder"), t0 + Duration::from_secs(100));
        assert_eq!(act_finder_30.category, "meeting");
        assert_eq!(act_finder_30.detail, "En reunión · Google Meet");

        let act_finder_65 = tracker.evaluate(&raw("Finder"), t0 + Duration::from_secs(135));
        assert_eq!(act_finder_65.category, "chill");
        assert_eq!(act_finder_65.detail, "En sala");
    }

    #[test]
    fn switching_to_relevant_app_or_afk_immediately_overrides_grace_period() {
        let mut tracker = ActivityTracker::new();
        let t0 = Instant::now();

        assert_eq!(tracker.evaluate(&raw("Cursor"), t0).category, "coding");

        // Switching directly to Spotify overrides coding immediately
        let sp = tracker.evaluate(&raw("Spotify"), t0 + Duration::from_secs(5));
        assert_eq!(sp.category, "music");

        // Coding again, then AFK overrides immediately
        assert_eq!(
            tracker
                .evaluate(&raw("Cursor"), t0 + Duration::from_secs(10))
                .category,
            "coding"
        );
        let mut afk = raw("Finder");
        afk.idle_secs = 360;
        let act_afk = tracker.evaluate(&afk, t0 + Duration::from_secs(15));
        assert_eq!(act_afk.category, "afk");
        assert_eq!(act_afk.detail, "AFK · 6m");
        assert!(act_afk.app_name.is_empty());
        assert!(act_afk.now_playing.is_none());
    }

    #[test]
    fn detects_meetings_in_apps_and_browsers_without_exposing_browser_name() {
        let zoom = eval_once(&raw("zoom.us"));
        assert_eq!(zoom.category, "meeting");
        assert_eq!(zoom.detail, "En reunión · Zoom");

        let mut meet = raw("Google Chrome");
        meet.window_title = "Meet - abc-defg-hij - Google Chrome".to_string();
        let act = eval_once(&meet);
        assert_eq!(act.category, "meeting");
        assert_eq!(act.app_name, "Google Meet");
        assert_eq!(act.detail, "En reunión · Google Meet");

        let mut huddle = raw("Slack");
        huddle.window_title = "Huddle in #dev - Slack".to_string();
        let act = eval_once(&huddle);
        assert_eq!(act.category, "meeting");
        assert_eq!(act.detail, "En reunión · Slack Huddle");
    }

    #[test]
    fn detects_music_foreground_and_background_without_leaking_irrelevant_app() {
        let mut bg = raw("Finder");
        bg.now_playing = Some("Daft Punk - Instant Crush".to_string());
        bg.now_playing_app = Some("Spotify".to_string());
        let act = eval_once(&bg);
        assert_eq!(act.category, "music");
        assert_eq!(act.app_name, "Spotify");
        assert_eq!(act.detail, "Daft Punk - Instant Crush");

        let mut ytm = raw("Arc");
        ytm.window_title = "YouTube Music".to_string();
        let act = eval_once(&ytm);
        assert_eq!(act.category, "music");
        assert_eq!(act.app_name, "YouTube Music");
        assert_eq!(act.detail, "Escuchando · YouTube Music");
    }
}
