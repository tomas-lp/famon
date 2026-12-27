use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemActivity {
    pub app_name: String,
    pub window_title: String,
    pub category: String,
    pub idle_secs: u64,
    pub now_playing: Option<String>,
    pub detail: String,
}

fn classify_activity(app: &str, title: &str, idle_secs: u64, now_playing: &Option<String>) -> String {
    if idle_secs >= 300 {
        return "afk".to_string();
    }

    let a = app.to_lowercase();
    let t = title.to_lowercase();

    let coding_apps = [
        "code", "cursor", "windsurf", "zed", "xcode", "intellij", "webstorm", "pycharm",
        "rustrover", "goland", "android studio", "sublime", "neovim", "nvim", "vim", "emacs",
        "terminal", "iterm", "warp", "alacritty", "kitty", "hyper", "ghostty", "antigravity",
        "postman", "insomnia", "docker", "tableplus", "dbeaver",
    ];
    if coding_apps.iter().any(|k| a.contains(k)) {
        return "coding".to_string();
    }

    let gaming_apps = [
        "steam", "epic games", "riot", "valorant", "league of legends", "cs2", "counter-strike",
        "minecraft", "roblox", "dota", "fortnite", "apex", "overwatch", "elden ring", "godot",
        "unity", "unreal", "retroarch", "openemu", "battle.net", "gog", "minecraft launcher",
        "genshin", "hollow knight", "balatro", "stardew", "terraria", "gta",
    ];
    if gaming_apps.iter().any(|k| a.contains(k) || t.contains(k)) {
        return "gaming".to_string();
    }

    let meeting_apps = [
        "zoom", "microsoft teams", "teams", "facetime", "webex", "skype", "whereby",
    ];
    if meeting_apps.iter().any(|k| a.contains(k))
        || t.contains("google meet")
        || t.contains("meet.google.com")
        || t.contains("huddle")
    {
        return "meeting".to_string();
    }

    let music_apps = ["spotify", "apple music", "music", "tidal", "deezer", "soundcloud"];
    if music_apps.iter().any(|k| a.contains(k)) {
        return "music".to_string();
    }

    let studying_apps = [
        "notion", "obsidian", "anki", "preview", "acrobat", "books", "kindle", "logseq",
        "onenote", "evernote", "overleaf", "goodnotes", "figma",
    ];
    if studying_apps.iter().any(|k| a.contains(k))
        || t.contains("docs.google")
        || t.contains("coursera")
        || t.contains("udemy")
        || t.contains("wikipedia")
        || t.contains("pdf")
    {
        return "studying".to_string();
    }

    // Browser hints
    if a.contains("chrome")
        || a.contains("safari")
        || a.contains("arc")
        || a.contains("firefox")
        || a.contains("brave")
        || a.contains("edge")
    {
        if t.contains("github") || t.contains("localhost") || t.contains("stackoverflow") {
            return "coding".to_string();
        }
        if t.contains("twitch") || t.contains("netflix") || t.contains("youtube") || t.contains("crunchyroll") {
            return "chill".to_string();
        }
        if t.contains("spotify") || t.contains("music.youtube") {
            return "music".to_string();
        }
    }

    if now_playing.is_some() && idle_secs < 120 {
        return "music".to_string();
    }

    "chill".to_string()
}

fn build_detail(category: &str, app: &str, title: &str, now_playing: &Option<String>, idle_secs: u64) -> String {
    match category {
        "afk" => format!("AFK · {}m", (idle_secs / 60).max(5)),
        "music" => now_playing
            .clone()
            .unwrap_or_else(|| if !app.is_empty() { app.to_string() } else { "Escuchando música".to_string() }),
        "coding" => {
            if !title.is_empty() && title != app {
                truncate_str(title, 36)
            } else {
                format!("En {}", app)
            }
        }
        "gaming" => format!("Jugando {}", truncate_str(app, 28)),
        "meeting" => format!("En llamada · {}", truncate_str(app, 20)),
        "studying" => {
            if !title.is_empty() && title != app {
                truncate_str(title, 36)
            } else {
                format!("Estudiando · {}", app)
            }
        }
        _ => {
            if !app.is_empty() {
                truncate_str(app, 28)
            } else {
                "En casa".to_string()
            }
        }
    }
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
pub fn detect_system_activity() -> SystemActivity {
    use std::process::Command;

    let app_name = Command::new("osascript")
        .args([
            "-e",
            "tell application \"System Events\" to get name of first application process whose frontmost is true",
        ])
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                Some(String::from_utf8_lossy(&o.stdout).trim().to_string())
            } else {
                None
            }
        })
        .unwrap_or_else(|| "Escritorio".to_string());

    let window_title = Command::new("osascript")
        .args([
            "-e",
            "tell application \"System Events\" to tell (first application process whose frontmost is true) to try\nget name of front window\non error\n\"\"\nend try",
        ])
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                Some(String::from_utf8_lossy(&o.stdout).trim().to_string())
            } else {
                None
            }
        })
        .unwrap_or_default();

    let idle_secs = Command::new("sh")
        .args([
            "-c",
            "ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF/1000000000); exit}'",
        ])
        .output()
        .ok()
        .and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse::<u64>().ok())
        .unwrap_or(0);

    let now_playing = detect_macos_now_playing();
    let category = classify_activity(&app_name, &window_title, idle_secs, &now_playing);
    let detail = build_detail(&category, &app_name, &window_title, &now_playing, idle_secs);

    SystemActivity {
        app_name,
        window_title,
        category,
        idle_secs,
        now_playing,
        detail,
    }
}

#[cfg(target_os = "macos")]
fn detect_macos_now_playing() -> Option<String> {
    use std::process::Command;

    // Check Spotify first without launching it
    let spotify = Command::new("osascript")
        .args([
            "-e",
            "if application \"Spotify\" is running then\ntell application \"Spotify\"\nif player state is playing then\nreturn (artist of current track) & \" - \" & (name of current track)\nend if\nend tell\nend if\nreturn \"\"",
        ])
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
                if !s.is_empty() { Some(s) } else { None }
            } else {
                None
            }
        });

    if spotify.is_some() {
        return spotify;
    }

    // Fallback to Apple Music without launching it
    Command::new("osascript")
        .args([
            "-e",
            "if application \"Music\" is running then\ntell application \"Music\"\nif player state is playing then\nreturn (artist of current track) & \" - \" & (name of current track)\nend if\nend tell\nend if\nreturn \"\"",
        ])
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
                if !s.is_empty() { Some(s) } else { None }
            } else {
                None
            }
        })
}

#[cfg(target_os = "windows")]
pub fn detect_system_activity() -> SystemActivity {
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
try { $proc = (Get-Process -Id $pidOut -ErrorAction SilentlyContinue).ProcessName } catch {}
$idle = [FamonWin]::IdleSecs()
$spotify = ""
try {
  $sp = Get-Process -Name Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -ne "" } | Select-Object -First 1
  if ($sp -and $sp.MainWindowTitle -ne "Spotify" -and $sp.MainWindowTitle -ne "Spotify Premium") {
    $spotify = $sp.MainWindowTitle
  }
} catch {}
Write-Output "$proc|||$($sb.ToString())|||$idle|||$spotify"
"#;

    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(o) = output {
        if o.status.success() {
            let line = String::from_utf8_lossy(&o.stdout).trim().to_string();
            let parts: Vec<&str> = line.split("|||").collect();
            let app_name = parts.first().copied().unwrap_or("Escritorio").to_string();
            let window_title = parts.get(1).copied().unwrap_or("").to_string();
            let idle_secs = parts.get(2).and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
            let now_playing = parts
                .get(3)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());

            let category = classify_activity(&app_name, &window_title, idle_secs, &now_playing);
            let detail = build_detail(&category, &app_name, &window_title, &now_playing, idle_secs);

            return SystemActivity {
                app_name,
                window_title,
                category,
                idle_secs,
                now_playing,
                detail,
            };
        }
    }

    SystemActivity {
        app_name: "Escritorio".to_string(),
        window_title: String::new(),
        category: "chill".to_string(),
        idle_secs: 0,
        now_playing: None,
        detail: "En casa".to_string(),
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn detect_system_activity() -> SystemActivity {
    SystemActivity {
        app_name: "Escritorio".to_string(),
        window_title: String::new(),
        category: "chill".to_string(),
        idle_secs: 0,
        now_playing: None,
        detail: "En casa".to_string(),
    }
}
