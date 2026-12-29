import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IsometricCanvas } from './components/IsometricCanvas';
import { ExpandedPanel } from './components/ExpandedPanel';
import { LoginScreen } from './components/LoginScreen';
import { UpdateBanner } from './components/UpdateBanner';
import { WidgetStatusMenu } from './components/WidgetStatusMenu';
import { useAppUpdater } from './hooks/useAppUpdater';
import {
  applyUiColorblindPalette,
  loadColorblindMode,
  saveColorblindMode,
  type ColorblindMode,
} from './lib/colorAccessibility';
import {
  PxActivityIcon,
  PxChevronDown,
  PxMinimize,
  PxPin,
  PxPinOff,
  PxShield,
  PxShieldOff,
  PxUndo,
} from './components/PixelIcons';
import {
  FamonRealtimeClient,
  isSupabaseEnvReady,
  mergePresenceWithSpeech,
  type HouseRecord,
  type RoomPresencePayload,
} from './lib/supabase';
import {
  computeWebStageLayout,
  getAutostart,
  getSystemActivity,
  getWindowSettings,
  isTauri,
  listenActivityChanged,
  listenSettingsChanged,
  listenWidgetHover,
  setAlwaysOnTop,
  setClickThrough,
  setLoginMode,
  setPrivacyPaused,
  setWindowExpanded,
  startWindowDrag,
  toggleAutostart,
  type AppStageMode,
  type WebStageLayout,
} from './lib/tauriBridge';
import {
  ACTIVITY_META,
  DEFAULT_AVATAR,
  normalizeAvatarConfig,
  type ActivityCategory,
  type AvatarConfig,
  type ChatMessage,
  type GridPos,
  type HouseMember,
  type SystemActivity,
  type WindowSettings,
} from './types/famon';

const PROFILE_STORAGE_KEY = 'famon_self_profile_v1';

interface SavedProfile {
  id: string;
  name: string;
  avatar: AvatarConfig;
}

function loadSelfProfile(): SavedProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<SavedProfile>;
      if (p.id && p.name && p.avatar) {
        return { id: p.id, name: p.name, avatar: normalizeAvatarConfig(p.avatar) };
      }
    }
  } catch {
    // ignore
  }
  return {
    id: `local-${Math.random().toString(36).slice(2, 9)}`,
    name: 'Amigo',
    avatar: DEFAULT_AVATAR,
  };
}

export default function App() {
  const initialProfile = useMemo(() => loadSelfProfile(), []);
  const [profile, setProfile] = useState<SavedProfile>(initialProfile);
  const [settings, setSettings] = useState<WindowSettings>({
    expanded: false,
    alwaysOnTop: true,
    privacyPaused: false,
    clickThroughEnabled: true,
  });
  const [autostart, setAutostart] = useState(false);
  const [colorblindMode, setColorblindMode] = useState<ColorblindMode>(() => loadColorblindMode());

  const [authStatus, setAuthStatus] = useState<'loading' | 'unauthenticated' | 'authenticated'>('loading');
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const [selfActivity, setSelfActivity] = useState<ActivityCategory>('chill');
  const [selfManual, setSelfManual] = useState(false);
  const [selfDetail, setSelfDetail] = useState('En sala');
  const [selfAppName, setSelfAppName] = useState('');
  const [selfNowPlaying, setSelfNowPlaying] = useState<string | null>(null);
  const [selfSince, setSelfSince] = useState(() => Date.now());
  const [selfTargetPos, setSelfTargetPos] = useState<GridPos | undefined>(undefined);
  const [selfSpeech, setSelfSpeech] = useState<{ text: string; expiresAt: number } | undefined>();

  const [remoteMembers, setRemoteMembers] = useState<HouseMember[]>([]);
  const [activeHouse, setActiveHouse] = useState<HouseRecord | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [widgetStatusMenu, setWidgetStatusMenu] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [widgetHovered, setWidgetHovered] = useState(false);
  const [widgetIdleElapsed, setWidgetIdleElapsed] = useState(false);

  const runningInTauri = useMemo(() => isTauri(), []);
  const [webViewport, setWebViewport] = useState(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1920, height: 1080 },
  );

  useEffect(() => {
    if (runningInTauri) return;
    const onResize = () => {
      setWebViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [runningInTauri]);

  const stageMode: AppStageMode =
    authStatus === 'unauthenticated'
      ? 'login'
      : authStatus === 'authenticated' && settings.expanded
        ? 'expanded'
        : 'compact';

  const webStageLayout: WebStageLayout | null = useMemo(() => {
    if (runningInTauri) return null;
    return computeWebStageLayout(webViewport.width, webViewport.height, stageMode);
  }, [runningInTauri, webViewport.width, webViewport.height, stageMode]);

  useEffect(() => {
    if (!webStageLayout) return;
    const root = document.documentElement;
    root.style.fontSize = `${(16 * webStageLayout.fontScale).toFixed(2)}px`;
    return () => {
      root.style.fontSize = '';
    };
  }, [webStageLayout]);

  const updater = useAppUpdater();
  const hasVisibleUpdateBanner =
    updater.status === 'downloading' ||
    updater.status === 'installing' ||
    (updater.status === 'available' && Boolean(updater.availableVersion) && !updater.dismissed);

  const realtimeRef = useRef<FamonRealtimeClient | null>(null);
  const profileRef = useRef(profile);
  const attachInFlightRef = useRef<Promise<void> | null>(null);
  const attachedUserIdRef = useRef<string | null>(null);
  const sessionEpochRef = useRef(0);
  const remoteSpeechRef = useRef<Map<string, { text: string; expiresAt: number }>>(new Map());
  const profileSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selfManualRef = useRef(selfManual);
  const privacyPausedRef = useRef(settings.privacyPaused);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    selfManualRef.current = selfManual;
    privacyPausedRef.current = settings.privacyPaused;
  }, [selfManual, settings.privacyPaused]);

  const effectiveSelfId = authUserId ?? profile.id;

  const selfPresencePayload: RoomPresencePayload = useMemo(
    () => ({
      id: effectiveSelfId,
      name: profile.name,
      handle: `@${profile.name.toLowerCase().replace(/\s+/g, '') || 'yo'}`,
      activity: selfActivity,
      manualOverride: selfManual,
      detail: selfDetail,
      appName: selfAppName,
      nowPlaying: selfNowPlaying,
      since: selfSince,
      avatar: profile.avatar,
      targetPos: selfTargetPos,
    }),
    [
      effectiveSelfId,
      profile,
      selfActivity,
      selfManual,
      selfDetail,
      selfAppName,
      selfNowPlaying,
      selfSince,
      selfTargetPos,
    ],
  );

  const selfPresenceRef = useRef<RoomPresencePayload>(selfPresencePayload);
  useEffect(() => {
    selfPresenceRef.current = selfPresencePayload;
  }, [selfPresencePayload]);

  const selfMember: HouseMember = useMemo(
    () => ({
      ...selfPresencePayload,
      isSelf: true,
      online: true,
      speech: selfSpeech,
    }),
    [selfPresencePayload, selfSpeech],
  );

  const members: HouseMember[] = useMemo(() => {
    const others = remoteMembers.filter((m) => m.id !== selfMember.id);
    return [selfMember, ...others];
  }, [remoteMembers, selfMember]);

  useEffect(() => {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  }, [profile]);

  useEffect(() => {
    saveColorblindMode(colorblindMode);
    applyUiColorblindPalette(colorblindMode);
  }, [colorblindMode]);

  const applyDetectedActivity = useCallback((act: SystemActivity) => {
    if (privacyPausedRef.current || selfManualRef.current) return;
    setSelfActivity((prev) => {
      if (prev !== act.category) {
        setSelfSince(Date.now());
        if (act.category !== 'music') {
          setSelfTargetPos(undefined);
        }
      }
      return act.category;
    });
    setSelfDetail((prev) => (prev === act.detail ? prev : act.detail));
    setSelfAppName((prev) => (prev === act.appName ? prev : act.appName));
    setSelfNowPlaying((prev) => (prev === act.nowPlaying ? prev : act.nowPlaying));
  }, []);

  // Sync window settings, tray events, and non-blocking background activity events from Rust
  useEffect(() => {
    void getWindowSettings().then((s) => {
      if (s) setSettings(s);
    });
    void getAutostart().then(setAutostart);
    void getSystemActivity().then((act) => {
      if (act) applyDetectedActivity(act);
    });

    let unlistenSettings: (() => void) | null = null;
    let unlistenActivity: (() => void) | null = null;
    let unlistenWidgetHover: (() => void) | null = null;

    void listenSettingsChanged((s) => {
      setSettings(s);
      if (s.expanded) {
        setWidgetStatusMenu(null);
      } else {
        setWidgetIdleElapsed(false);
      }
    }).then((fn) => {
      unlistenSettings = fn;
    });
    void listenActivityChanged((act) => applyDetectedActivity(act)).then((fn) => {
      unlistenActivity = fn;
    });
    void listenWidgetHover((hovered) => {
      setWidgetHovered(hovered);
      setWidgetIdleElapsed(false);
    }).then((fn) => {
      unlistenWidgetHover = fn;
    });

    return () => {
      unlistenSettings?.();
      unlistenActivity?.();
      unlistenWidgetHover?.();
    };
  }, [applyDetectedActivity]);

  // Dim compact widget after 5s of inactivity without hover
  useEffect(() => {
    if (authStatus !== 'authenticated' || settings.expanded || widgetHovered || widgetStatusMenu) return;
    const timer = window.setTimeout(() => {
      setWidgetIdleElapsed(true);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [authStatus, settings.expanded, widgetHovered, widgetStatusMenu]);

  // Toggle Tauri login window geometry whenever authStatus changes
  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      void setLoginMode(true).then((updated) => {
        if (updated) setSettings(updated);
      });
    } else if (authStatus === 'authenticated') {
      void setLoginMode(false).then((updated) => {
        if (updated) setSettings(updated);
      });
    }
  }, [authStatus]);

  const attachRoomSession = useCallback(
    async (rt: FamonRealtimeClient, localProf: SavedProfile) => {
      if (attachInFlightRef.current) {
        return attachInFlightRef.current;
      }

      const epoch = sessionEpochRef.current;

      const task = (async () => {
        try {
          const user = await rt.getSessionUser();
          if (sessionEpochRef.current !== epoch) return;
          if (!user) {
            attachedUserIdRef.current = null;
            setAuthUserId(null);
            setAuthEmail(null);
            setActiveHouse(null);
            setRealtimeConnected(false);
            setAuthStatus('unauthenticated');
            return;
          }

          if (attachedUserIdRef.current === user.id) {
            setAuthStatus('authenticated');
            rt.ensurePresenceHealthy();
            return;
          }

          setAuthUserId(user.id);
          setAuthEmail(user.email ?? user.user_metadata?.full_name ?? 'Conectado');
          setSettings((s) => (s.expanded ? { ...s, expanded: false } : s));
          setWidgetHovered(false);
          setWidgetIdleElapsed(false);
          setAuthStatus('authenticated');

          const dbProfile = await rt.ensureProfile(user, localProf.name, localProf.avatar);
          if (sessionEpochRef.current !== epoch) return;
          setProfile({
            id: dbProfile.id,
            name: dbProfile.display_name,
            avatar: dbProfile.avatar,
          });

          const house = await rt.joinMainHouse();
          if (sessionEpochRef.current !== epoch) return;
          setActiveHouse(house);

          const history = await rt.loadMessages(house.id, 40);
          if (sessionEpochRef.current !== epoch) return;
          setMessages(history);

          attachedUserIdRef.current = user.id;

          const latestSelf = selfPresenceRef.current;
          rt.joinRoom(
            {
              ...latestSelf,
              id: user.id,
              name: dbProfile.display_name,
              handle: `@${dbProfile.handle ?? dbProfile.display_name.toLowerCase()}`,
              avatar: dbProfile.avatar,
            },
            {
              onStatusChange: (connected) => {
                if (sessionEpochRef.current !== epoch) return;
                setRealtimeConnected(connected);
              },
              onPresenceSync: (synced) => {
                if (sessionEpochRef.current !== epoch) return;
                const now = Date.now();
                for (const [id, speech] of remoteSpeechRef.current.entries()) {
                  if (speech.expiresAt <= now) {
                    remoteSpeechRef.current.delete(id);
                  }
                }
                setRemoteMembers((prev) =>
                  mergePresenceWithSpeech(prev, synced, remoteSpeechRef.current, now),
                );
              },
              onChat: (msg) => {
                if (sessionEpochRef.current !== epoch) return;
                setMessages((prev) => (prev.some((p) => p.id === msg.id) ? prev : [...prev.slice(-49), msg]));
                const speech = { text: msg.text, expiresAt: Date.now() + 7000 };
                if (msg.memberId === user.id) {
                  setSelfSpeech(speech);
                } else {
                  remoteSpeechRef.current.set(msg.memberId, speech);
                  setRemoteMembers((prev) =>
                    prev.map((m) => (m.id === msg.memberId ? { ...m, speech } : m)),
                  );
                }
              },
              onPoke: () => {
                // Reactions disabled for now
              },
            },
          );
        } catch (err) {
          if (sessionEpochRef.current !== epoch) return;
          attachedUserIdRef.current = null;
          setAuthError(err instanceof Error ? err.message : 'Error conectando a Supabase');
          setAuthStatus('unauthenticated');
        }
      })();

      attachInFlightRef.current = task;
      try {
        await task;
      } finally {
        attachInFlightRef.current = null;
      }
    },
    [],
  );

  // Boot Supabase client once and restore persisted session automatically
  useEffect(() => {
    if (!isSupabaseEnvReady()) {
      const t = setTimeout(() => {
        setAuthError('Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local');
        setAuthStatus('unauthenticated');
      }, 0);
      return () => clearTimeout(t);
    }

    const rt = new FamonRealtimeClient();
    realtimeRef.current = rt;

    const initTimer = setTimeout(() => {
      void attachRoomSession(rt, profileRef.current);
    }, 0);

    const { data: authSub } = rt.supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN') {
        if (attachedUserIdRef.current && session?.user?.id === attachedUserIdRef.current) {
          void rt.handleAuthTokenRefresh(session.access_token);
        } else {
          void attachRoomSession(rt, profileRef.current);
        }
      } else if (event === 'TOKEN_REFRESHED') {
        void rt.handleAuthTokenRefresh(session?.access_token ?? null);
      } else if (event === 'SIGNED_OUT') {
        sessionEpochRef.current += 1;
        attachedUserIdRef.current = null;
        remoteSpeechRef.current.clear();
        rt.leaveRoom();
        setAuthUserId(null);
        setAuthEmail(null);
        setActiveHouse(null);
        setRealtimeConnected(false);
        setRemoteMembers([]);
        setMessages([]);
        setSettings((s) => (s.expanded ? { ...s, expanded: false } : s));
        setAuthStatus('unauthenticated');
      }
    });

    return () => {
      sessionEpochRef.current += 1;
      clearTimeout(initTimer);
      authSub.subscription.unsubscribe();
      rt.leaveRoom();
    };
  }, [attachRoomSession]);

  // Push live presence updates to Supabase whenever presence fields change (buffered & deduped in client)
  useEffect(() => {
    if (!realtimeRef.current || !authUserId) return;
    void realtimeRef.current.updatePresence(selfPresencePayload);
  }, [selfPresencePayload, authUserId]);

  const scheduleProfileSave = useCallback(
    (patch: { display_name?: string; avatar?: AvatarConfig }) => {
      if (!realtimeRef.current || !authUserId) return;
      if (profileSaveTimerRef.current) clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = setTimeout(() => {
        void realtimeRef.current?.updateProfile(authUserId, patch).catch(() => {});
      }, 450);
    },
    [authUserId],
  );

  const handleToggleExpand = useCallback(async (expand: boolean) => {
    setWidgetStatusMenu(null);
    if (!expand) {
      setWidgetHovered(false);
      setWidgetIdleElapsed(false);
    }
    if (isTauri()) {
      const updated = await setWindowExpanded(expand);
      if (updated) setSettings(updated);
    } else {
      setSettings((s) => ({ ...s, expanded: expand }));
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (widgetStatusMenu) {
          setWidgetStatusMenu(null);
        } else if (statusMenuOpen) {
          setStatusMenuOpen(false);
        } else if (settings.expanded) {
          void handleToggleExpand(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings.expanded, statusMenuOpen, widgetStatusMenu, handleToggleExpand]);

  const handleSelectActivity = (cat: ActivityCategory) => {
    setSelfActivity(cat);
    setSelfManual(true);
    setSelfDetail(ACTIVITY_META[cat].label);
    setSelfSince(Date.now());
    if (cat !== 'music') {
      setSelfTargetPos(undefined);
    }
    setStatusMenuOpen(false);
    setWidgetStatusMenu(null);
  };

  const handleResetAutoActivity = () => {
    selfManualRef.current = false;
    setSelfManual(false);
    setStatusMenuOpen(false);
    setWidgetStatusMenu(null);
    void getSystemActivity().then((act) => {
      if (act) applyDetectedActivity(act);
    });
  };

  const handleSendChat = (text: string) => {
    const msg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      memberId: effectiveSelfId,
      memberName: profile.name,
      color: '#00e5ff',
      text,
      timestamp: Date.now(),
      kind: 'chat',
    };
    setSelfSpeech({ text, expiresAt: Date.now() + 7000 });
    setMessages((prev) => [...prev.slice(-49), msg]);
    if (realtimeConnected && realtimeRef.current) {
      void realtimeRef.current.sendChat(msg);
    }
    if (authUserId && activeHouse && realtimeRef.current) {
      void realtimeRef.current.saveMessage(activeHouse.id, authUserId, text, 'chat');
    }
  };

  const handleEmailAuth = async (
    mode: 'signin' | 'signup',
    email: string,
    password: string,
    displayName?: string,
  ) => {
    if (!realtimeRef.current) return;
    setAuthError(null);
    setAuthInfo(null);
    try {
      if (mode === 'signup') {
        const cleanName = displayName || email.split('@')[0] || 'Amigo';
        const nextProfile = { ...profileRef.current, name: cleanName };
        profileRef.current = nextProfile;
        setProfile(nextProfile);
        await realtimeRef.current.signUpWithEmail(email, password, cleanName);
      } else {
        await realtimeRef.current.signInWithEmail(email, password);
      }
      await attachRoomSession(realtimeRef.current, {
        ...profileRef.current,
        name: displayName || profileRef.current.name,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'No se pudo iniciar sesión');
    }
  };

  // ── LOADING SESSION ──
  if (authStatus === 'loading') {
    const isUpdating = updater.status === 'downloading' || updater.status === 'installing';
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-transparent">
        <div className="px-4 py-2 sdv-pill flex items-center gap-2">
          <span className="w-2 h-2 bg-[#5b9e38] border border-[#264215]" />
          <span className="font-pixel text-[10px] text-[#3b1e0e] tracking-wider">FAMON</span>
        </div>
        {isUpdating && (
          <div className="px-3 py-1.5 sdv-card-active flex flex-col items-center gap-1 min-w-[200px]">
            <span className="font-pixel text-[8px] text-[#3b1e0e]">
              {updater.status === 'installing'
                ? `INSTALANDO v${updater.availableVersion}...`
                : `ACTUALIZANDO v${updater.availableVersion}${updater.progress !== null ? ` · ${updater.progress}%` : '...'}`}
            </span>
            <div className="w-full h-2 bg-[#e5c68f] border-2 border-[#3b1e0e] rounded-[2px] overflow-hidden">
              <div
                className="h-full bg-[#5b9e38] transition-[width] duration-150"
                style={{
                  width: `${updater.status === 'installing' ? 100 : (updater.progress ?? 35)}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── FIRST-LAUNCH LOGIN GATE ──
  if (authStatus === 'unauthenticated') {
    const loginView = (
      <LoginScreen
        onEmailAuth={handleEmailAuth}
        authError={authError}
        authInfo={authInfo}
        updater={updater}
      />
    );
    if (!webStageLayout) return loginView;
    return (
      <div className="famon-web-viewport">
        <div
          style={{ width: webStageLayout.width, height: webStageLayout.height }}
          className="shrink-0"
        >
          {loginView}
        </div>
      </div>
    );
  }

  // ── COMPACT BORDERLESS FLOATING WIDGET ──
  if (!settings.expanded) {
    const isWidgetDimmed =
      !widgetHovered && widgetIdleElapsed && !hasVisibleUpdateBanner && !widgetStatusMenu;
    const compactView = (
      <div
        onPointerEnter={() => {
          setWidgetHovered(true);
          setWidgetIdleElapsed(false);
        }}
        onPointerMove={() => {
          if (!widgetHovered) setWidgetHovered(true);
          if (widgetIdleElapsed) setWidgetIdleElapsed(false);
        }}
        onPointerLeave={() => {
          setWidgetHovered(false);
          setWidgetIdleElapsed(false);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          setWidgetIdleElapsed(false);
          setWidgetStatusMenu({
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            width: rect.width,
            height: rect.height,
          });
        }}
        className={`w-full h-full relative bg-transparent transition-opacity ${
          isWidgetDimmed ? 'opacity-45 duration-500 ease-out' : 'opacity-100 duration-200 ease-in'
        }`}
      >
        <UpdateBanner updater={updater} variant="compact" />
        <IsometricCanvas
          expanded={false}
          members={members}
          selectedMemberId={selectedMemberId}
          colorblindMode={colorblindMode}
          onSelectMember={setSelectedMemberId}
          onTileClick={() => {}}
          onExpandWidget={() => void handleToggleExpand(true)}
        />
        {widgetStatusMenu && (
          <WidgetStatusMenu
            x={widgetStatusMenu.x}
            y={widgetStatusMenu.y}
            containerWidth={widgetStatusMenu.width}
            containerHeight={widgetStatusMenu.height}
            currentActivity={selfActivity}
            manualOverride={selfManual}
            onSelect={handleSelectActivity}
            onResetAuto={handleResetAutoActivity}
            onClose={() => setWidgetStatusMenu(null)}
            onReposition={(x, y) =>
              setWidgetStatusMenu((prev) => (prev ? { ...prev, x, y } : null))
            }
          />
        )}
      </div>
    );
    if (!webStageLayout) return compactView;
    return (
      <div className="famon-web-viewport">
        <div
          style={{ width: webStageLayout.width, height: webStageLayout.height }}
          className="shrink-0"
        >
          {compactView}
        </div>
      </div>
    );
  }

  // ── EXPANDED HANGOUT WINDOW ──
  const currentActivityMeta = ACTIVITY_META[selfActivity];

  const expandedView = (
    <div className="w-full h-full p-2">
      <div className="w-full h-full sdv-window p-[7px] flex flex-col overflow-hidden">
        <header
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button, [data-no-drag]')) return;
            void startWindowDrag();
          }}
          className="min-h-12 px-3 sm:px-4 gap-2 sdv-header flex items-center justify-between shrink-0 cursor-move relative z-20"
        >
          <div className="flex items-center gap-3">
            <span className="font-pixel text-sm text-[#fff8e6] tracking-widest [text-shadow:2px_2px_0_#3b1e0e]">
              FAMON
            </span>

            {/* Status dropdown in title bar */}
            <div className="relative" data-no-drag>
              <button
                type="button"
                onClick={() => setStatusMenuOpen((o) => !o)}
                className="h-8 px-2.5 sdv-btn text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Cambiar estado"
              >
                <PxActivityIcon category={selfActivity} className="w-4 h-4 text-[#5c3116]" />
                <span>{currentActivityMeta.short}</span>
                {selfManual && (
                  <span className="text-[10px] text-[#8a4b12] font-normal">(manual)</span>
                )}
                <PxChevronDown className="w-3.5 h-3.5 text-[#6e3f1d]" />
              </button>

              {statusMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setStatusMenuOpen(false)}
                  />
                  <div className="absolute left-0 mt-1.5 w-52 sdv-card p-1.5 z-40 space-y-1 shadow-lg">
                    {(Object.keys(ACTIVITY_META) as ActivityCategory[]).map((cat) => {
                      const meta = ACTIVITY_META[cat];
                      const active = selfActivity === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleSelectActivity(cat)}
                          className={`w-full px-2 py-1 text-left text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? 'sdv-card-active text-[#3b1e0e]'
                              : 'hover:bg-[#f2dfb4] text-[#5c3116] rounded-[2px]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <PxActivityIcon category={cat} className="w-4 h-4" />
                            <span className="truncate">{meta.label}</span>
                          </span>
                          {active && <span className="font-pixel text-[8px] text-[#3b1e0e]">●</span>}
                        </button>
                      );
                    })}
                    {selfManual && (
                      <button
                        type="button"
                        onClick={handleResetAutoActivity}
                        className="w-full mt-1 pt-1.5 border-t-2 border-[#d4ae72] px-2 py-1 text-left text-[11px] font-bold text-[#2c5c19] hover:bg-[#e7f5d9] rounded-[2px] flex items-center gap-1.5 cursor-pointer"
                      >
                        <PxUndo className="w-3.5 h-3.5" /> Volver a automático
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={async () => {
                const updated = await setPrivacyPaused(!settings.privacyPaused);
                setSettings((s) => updated ?? { ...s, privacyPaused: !s.privacyPaused });
              }}
              className={`h-8 px-2 flex items-center justify-center cursor-pointer ${
                settings.privacyPaused ? 'sdv-card-active text-[#9c3723]' : 'sdv-btn text-[#3b1e0e]'
              }`}
              title={settings.privacyPaused ? 'Reanudar detección automática' : 'Pausar detección (privacidad)'}
            >
              {settings.privacyPaused ? <PxShieldOff className="w-4 h-4" /> : <PxShield className="w-4 h-4" />}
            </button>

            <button
              onClick={async () => {
                const updated = await setAlwaysOnTop(!settings.alwaysOnTop);
                setSettings((s) => updated ?? { ...s, alwaysOnTop: !s.alwaysOnTop });
              }}
              className={`h-8 px-2 flex items-center justify-center cursor-pointer ${
                settings.alwaysOnTop ? 'sdv-card-active text-[#3b1e0e]' : 'sdv-btn text-[#7a4b25]'
              }`}
              title={settings.alwaysOnTop ? 'Siempre arriba activo' : 'Pegado al escritorio'}
            >
              {settings.alwaysOnTop ? <PxPin className="w-4 h-4" /> : <PxPinOff className="w-4 h-4" />}
            </button>

            <button
              onClick={() => void handleToggleExpand(false)}
              className="h-8 px-2.5 sdv-btn font-pixel text-[9px] flex items-center gap-1.5 cursor-pointer"
              title="Minimizar a widget (Esc)"
            >
              <PxMinimize className="w-3.5 h-3.5" />
              WIDGET
            </button>
          </div>
        </header>

        <UpdateBanner updater={updater} variant="bar" />

        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0 flex flex-col relative bg-[var(--sdv-canvas-bg)]">
            <div className="flex-1 min-h-0 relative">
              <IsometricCanvas
                expanded={true}
                members={members}
                selectedMemberId={selectedMemberId}
                colorblindMode={colorblindMode}
                onSelectMember={setSelectedMemberId}
                onTileClick={(pos) => setSelfTargetPos(pos)}
                onExpandWidget={() => {}}
              />
            </div>
          </div>

          <ExpandedPanel
            members={members}
            selfMember={selfMember}
            selectedMemberId={selectedMemberId}
            onSelectMember={setSelectedMemberId}
            messages={messages}
            onSendChat={handleSendChat}
            onUpdateAvatar={(avatar) => {
              setProfile((p) => ({ ...p, avatar }));
              scheduleProfileSave({ avatar });
            }}
            onUpdateName={(name) => {
              setProfile((p) => ({ ...p, name }));
              scheduleProfileSave({ display_name: name });
            }}
            settings={settings}
            autostart={autostart}
            onToggleAlwaysOnTop={async () => {
              const updated = await setAlwaysOnTop(!settings.alwaysOnTop);
              setSettings((s) => updated ?? { ...s, alwaysOnTop: !s.alwaysOnTop });
            }}
            onTogglePrivacy={async () => {
              const updated = await setPrivacyPaused(!settings.privacyPaused);
              setSettings((s) => updated ?? { ...s, privacyPaused: !s.privacyPaused });
            }}
            onToggleClickThrough={async () => {
              const updated = await setClickThrough(!settings.clickThroughEnabled);
              setSettings((s) => updated ?? { ...s, clickThroughEnabled: !s.clickThroughEnabled });
            }}
            onToggleAutostart={async () => {
              const enabled = await toggleAutostart(!autostart);
              setAutostart(enabled);
            }}
            onSignOut={() => {
              void realtimeRef.current?.signOut();
            }}
            authEmail={authEmail}
            realtimeConnected={realtimeConnected}
            updater={updater}
            colorblindMode={colorblindMode}
            onChangeColorblindMode={setColorblindMode}
          />
        </div>
      </div>
    </div>
  );

  if (!webStageLayout) return expandedView;
  return (
    <div className="famon-web-viewport">
      <div
        style={{ width: webStageLayout.width, height: webStageLayout.height }}
        className="shrink-0"
      >
        {expandedView}
      </div>
    </div>
  );
}
