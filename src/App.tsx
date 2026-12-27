import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2, Pin, PinOff, Shield, ShieldOff } from 'lucide-react';
import { IsometricCanvas } from './components/IsometricCanvas';
import { ExpandedPanel } from './components/ExpandedPanel';
import {
  FamonRealtimeClient,
  isSupabaseConfigured,
  loadSupabaseConfig,
  saveSupabaseConfig,
  type HouseRecord,
  type SupabaseConfig,
} from './lib/supabase';
import {
  getAutostart,
  getSystemActivity,
  getWindowSettings,
  isTauri,
  listenSettingsChanged,
  setAlwaysOnTop,
  setClickThrough,
  setPrivacyPaused,
  setWindowExpanded,
  startWindowDrag,
  toggleAutostart,
} from './lib/tauriBridge';
import {
  ACTIVITY_META,
  DEFAULT_AVATAR,
  type ActivityCategory,
  type AvatarConfig,
  type ChatMessage,
  type FloatingReaction,
  type GridPos,
  type HouseMember,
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
        return { id: p.id, name: p.name, avatar: p.avatar };
      }
    }
  } catch {
    // ignore
  }
  const fresh: SavedProfile = {
    id: `local-${Math.random().toString(36).slice(2, 9)}`,
    name: 'Tomás',
    avatar: DEFAULT_AVATAR,
  };
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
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

  const [selfActivity, setSelfActivity] = useState<ActivityCategory>('chill');
  const [selfManual, setSelfManual] = useState(false);
  const [selfDetail, setSelfDetail] = useState('En sala');
  const [selfAppName, setSelfAppName] = useState('famon');
  const [selfNowPlaying, setSelfNowPlaying] = useState<string | null>(null);
  const [selfSince, setSelfSince] = useState(() => Date.now());
  const [selfTargetPos, setSelfTargetPos] = useState<GridPos | undefined>(undefined);
  const [selfSpeech, setSelfSpeech] = useState<{ text: string; expiresAt: number } | undefined>();
  const [selfPokeAt, setSelfPokeAt] = useState<number | undefined>();

  const [remoteMembers, setRemoteMembers] = useState<HouseMember[]>([]);
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(() => loadSupabaseConfig());
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeHouse, setActiveHouse] = useState<HouseRecord | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      memberId: 'system',
      memberName: 'famon',
      color: '#00e5ff',
      text: 'Sala vacía lista. Hacé click en el piso para caminar o mandá un mensaje para mostrar tu globo.',
      timestamp: Date.now(),
      kind: 'system',
    },
  ]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const realtimeRef = useRef<FamonRealtimeClient | null>(null);
  const profileSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveSelfId = authUserId ?? profile.id;

  const selfMember: HouseMember = useMemo(
    () => ({
      id: effectiveSelfId,
      name: profile.name,
      handle: `@${profile.name.toLowerCase().replace(/\s+/g, '') || 'yo'}`,
      isSelf: true,
      online: true,
      activity: selfActivity,
      manualOverride: selfManual,
      detail: selfDetail,
      appName: selfAppName,
      nowPlaying: selfNowPlaying,
      since: selfSince,
      avatar: profile.avatar,
      targetPos: selfTargetPos,
      speech: selfSpeech,
      pokeAt: selfPokeAt,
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
      selfSpeech,
      selfPokeAt,
    ],
  );

  const members: HouseMember[] = useMemo(() => {
    const others = remoteMembers.filter((m) => m.id !== selfMember.id);
    return [selfMember, ...others];
  }, [remoteMembers, selfMember]);

  useEffect(() => {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  }, [profile]);

  // Sync window settings & tray events from Rust
  useEffect(() => {
    void getWindowSettings().then((s) => {
      if (s) setSettings(s);
    });
    void getAutostart().then(setAutostart);

    let unlisten: (() => void) | null = null;
    void listenSettingsChanged((s) => {
      setSettings(s);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, []);

  // Poll native system activity every 6s when not paused & not manually overridden
  useEffect(() => {
    if (!isTauri()) return;
    const poll = async () => {
      if (settings.privacyPaused || selfManual) return;
      const act = await getSystemActivity();
      if (!act) return;
      setSelfActivity((prev) => {
        if (prev !== act.category) {
          setSelfSince(Date.now());
          setSelfTargetPos(undefined);
        }
        return act.category;
      });
      setSelfDetail(act.detail);
      setSelfAppName(act.appName);
      setSelfNowPlaying(act.nowPlaying);
    };
    void poll();
    const timer = setInterval(() => void poll(), 6000);
    return () => clearInterval(timer);
  }, [settings.privacyPaused, selfManual]);

  const attachRoomSession = useCallback(
    async (rt: FamonRealtimeClient, roomCode: string, localProf: SavedProfile) => {
      try {
        const user = await rt.getCurrentUser();
        if (!user) {
          setAuthUserId(null);
          setAuthEmail(null);
          setActiveHouse(null);
          setRealtimeConnected(false);
          return;
        }

        setAuthUserId(user.id);
        setAuthEmail(user.email ?? user.user_metadata?.full_name ?? 'Conectado');

        const dbProfile = await rt.ensureProfile(user, localProf.name, localProf.avatar);
        setProfile({
          id: dbProfile.id,
          name: dbProfile.display_name,
          avatar: dbProfile.avatar,
        });

        const house = await rt.joinOrCreateHouse(user.id, roomCode);
        setActiveHouse(house);

        const history = await rt.loadMessages(house.id, 40);
        if (history.length > 0) {
          setMessages(history);
        }

        rt.joinRoom(
          house.invite_code,
          {
            id: user.id,
            name: dbProfile.display_name,
            handle: `@${dbProfile.handle ?? dbProfile.display_name.toLowerCase()}`,
            activity: selfActivity,
            manualOverride: selfManual,
            detail: selfDetail,
            appName: selfAppName,
            nowPlaying: selfNowPlaying,
            since: selfSince,
            avatar: dbProfile.avatar,
            targetPos: selfTargetPos,
          },
          {
            onPresenceSync: (synced) => {
              setRealtimeConnected(true);
              setRemoteMembers(synced);
            },
            onChat: (msg) => {
              setMessages((prev) => (prev.some((p) => p.id === msg.id) ? prev : [...prev.slice(-49), msg]));
              if (msg.memberId === user.id) {
                setSelfSpeech({ text: msg.text, expiresAt: Date.now() + 7000 });
              } else {
                setRemoteMembers((prev) =>
                  prev.map((m) =>
                    m.id === msg.memberId
                      ? { ...m, speech: { text: msg.text, expiresAt: Date.now() + 7000 } }
                      : m,
                  ),
                );
              }
            },
            onPoke: (targetId, fromName, emoji) => {
              setReactions((prev) => [
                ...prev.slice(-20),
                { id: `${Date.now()}-${Math.random()}`, memberId: targetId, emoji, createdAt: Date.now() },
              ]);
              if (targetId === user.id) {
                setSelfPokeAt(Date.now());
              }
              setMessages((prev) => [
                ...prev.slice(-49),
                {
                  id: `poke-${Date.now()}-${Math.random()}`,
                  memberId: targetId,
                  memberName: fromName,
                  color: '#c084fc',
                  text: `${fromName} mandó ${emoji}`,
                  timestamp: Date.now(),
                  kind: 'poke',
                },
              ]);
            },
          },
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error conectando a Supabase';
        setAuthError(msg);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Initialize Supabase client & restore session when configured
  useEffect(() => {
    realtimeRef.current?.leaveRoom();
    realtimeRef.current = null;

    if (!isSupabaseConfigured(supabaseConfig)) {
      return;
    }

    const rt = new FamonRealtimeClient(supabaseConfig);
    realtimeRef.current = rt;

    const initTimer = setTimeout(() => {
      void attachRoomSession(rt, supabaseConfig.roomCode, profile);
    }, 0);

    const { data: authSub } = rt.supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') {
        void attachRoomSession(rt, supabaseConfig.roomCode, profile);
      } else if (event === 'SIGNED_OUT') {
        setAuthUserId(null);
        setAuthEmail(null);
        setActiveHouse(null);
        setRealtimeConnected(false);
        setRemoteMembers([]);
      }
    });

    return () => {
      clearTimeout(initTimer);
      authSub.subscription.unsubscribe();
      rt.leaveRoom();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabaseConfig.url, supabaseConfig.anonKey, supabaseConfig.roomCode]);

  // Push live presence updates to Supabase when self state changes
  useEffect(() => {
    if (!realtimeRef.current || !realtimeConnected || !authUserId) return;
    void realtimeRef.current.updatePresence({
      id: selfMember.id,
      name: selfMember.name,
      handle: selfMember.handle,
      activity: selfMember.activity,
      manualOverride: selfMember.manualOverride,
      detail: selfMember.detail,
      appName: selfMember.appName,
      nowPlaying: selfMember.nowPlaying,
      since: selfMember.since,
      avatar: selfMember.avatar,
      targetPos: selfMember.targetPos,
    });
  }, [selfMember, realtimeConnected, authUserId]);

  const scheduleProfileSave = useCallback(
    (patch: { display_name?: string; avatar?: AvatarConfig }) => {
      if (!realtimeRef.current || !authUserId) return;
      if (profileSaveTimerRef.current) clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = setTimeout(() => {
        void realtimeRef.current?.updateProfile(authUserId, patch).catch(() => {
          // ignore transient errors
        });
      }, 450);
    },
    [authUserId],
  );

  const handleToggleExpand = useCallback(async (expand: boolean) => {
    if (isTauri()) {
      const updated = await setWindowExpanded(expand);
      if (updated) setSettings(updated);
    } else {
      setSettings((s) => ({ ...s, expanded: expand }));
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && settings.expanded) {
        void handleToggleExpand(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings.expanded, handleToggleExpand]);

  const handleSelectActivity = (cat: ActivityCategory) => {
    if (cat === selfActivity && selfManual) {
      setSelfManual(false);
      return;
    }
    setSelfActivity(cat);
    setSelfManual(true);
    setSelfDetail(ACTIVITY_META[cat].label);
    setSelfSince(Date.now());
    setSelfTargetPos(undefined);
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

  const handlePoke = (targetId: string, emoji = '👋') => {
    setReactions((prev) => [
      ...prev.slice(-20),
      { id: `${Date.now()}-${Math.random()}`, memberId: targetId, emoji, createdAt: Date.now() },
    ]);
    const target = members.find((m) => m.id === targetId);
    if (targetId === effectiveSelfId) {
      setSelfPokeAt(Date.now());
    }
    const body = `Mandaste ${emoji}${target && !target.isSelf ? ` a ${target.name}` : ''}`;
    setMessages((prev) => [
      ...prev.slice(-49),
      {
        id: `poke-${Date.now()}-${Math.random()}`,
        memberId: targetId,
        memberName: profile.name,
        color: '#c084fc',
        text: body,
        timestamp: Date.now(),
        kind: 'poke',
      },
    ]);
    if (realtimeConnected && realtimeRef.current) {
      void realtimeRef.current.sendPoke(targetId, profile.name, emoji);
    }
    if (authUserId && activeHouse && realtimeRef.current) {
      void realtimeRef.current.saveMessage(activeHouse.id, authUserId, `${profile.name} mandó ${emoji}`, 'poke');
    }
  };

  const handleEmailAuth = async (mode: 'signin' | 'signup', email: string, password: string) => {
    if (!realtimeRef.current) return;
    setAuthError(null);
    try {
      if (mode === 'signup') {
        await realtimeRef.current.signUpWithEmail(email, password, profile.name);
      } else {
        await realtimeRef.current.signInWithEmail(email, password);
      }
      await attachRoomSession(realtimeRef.current, supabaseConfig.roomCode, profile);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'No se pudo iniciar sesión');
    }
  };

  const handleSaveSupabase = (cfg: SupabaseConfig) => {
    saveSupabaseConfig(cfg);
    setAuthError(null);
    if (!isSupabaseConfigured(cfg)) {
      setRealtimeConnected(false);
      setAuthUserId(null);
      setAuthEmail(null);
      setActiveHouse(null);
      setRemoteMembers([]);
    }
    setSupabaseConfig(cfg);
  };

  const onlineCount = members.filter((m) => m.online).length;

  // ── COMPACT BORDERLESS FLOATING WIDGET ──
  if (!settings.expanded) {
    return (
      <div className="w-full h-full relative bg-transparent">
        <IsometricCanvas
          expanded={false}
          members={members}
          reactions={reactions}
          selectedMemberId={selectedMemberId}
          onSelectMember={setSelectedMemberId}
          onTileClick={() => {}}
          onExpandWidget={() => void handleToggleExpand(true)}
        />
        <div
          onClick={() => void handleToggleExpand(true)}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-slate-950/75 border border-cyan-400/35 backdrop-blur-md flex items-center gap-1.5 cursor-pointer hover:border-cyan-300/70 transition"
          title="Click para abrir famon"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              realtimeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-cyan-400'
            }`}
          />
          <span className="font-pixel text-[9px] text-cyan-200 tracking-wider">FAMON</span>
          <span className="text-[10px] text-slate-300 font-semibold">{onlineCount}</span>
        </div>
      </div>
    );
  }

  // ── EXPANDED HANGOUT WINDOW ──
  return (
    <div className="w-full h-full p-2">
      <div className="w-full h-full rounded-3xl overflow-hidden glass-panel neon-border flex flex-col border border-cyan-400/25">
        <header
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            void startWindowDrag();
          }}
          className="h-12 px-4 flex items-center justify-between border-b border-slate-800/80 bg-slate-950/55 shrink-0 cursor-move"
        >
          <div className="flex items-center gap-3">
            <span className="font-pixel text-sm text-cyan-300 tracking-widest drop-shadow-[0_0_8px_rgba(0,229,255,0.65)]">
              FAMON
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {onlineCount} en sala
            </span>
            {selfManual && (
              <span className="text-[10px] text-amber-300/90 bg-amber-400/10 border border-amber-400/25 px-2 py-0.5 rounded-full">
                Estado manual
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={async () => {
                const updated = await setPrivacyPaused(!settings.privacyPaused);
                setSettings((s) => updated ?? { ...s, privacyPaused: !s.privacyPaused });
              }}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                settings.privacyPaused
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400/40'
              }`}
              title={settings.privacyPaused ? 'Reanudar detección automática' : 'Pausar detección (privacidad)'}
            >
              {settings.privacyPaused ? <ShieldOff className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={async () => {
                const updated = await setAlwaysOnTop(!settings.alwaysOnTop);
                setSettings((s) => updated ?? { ...s, alwaysOnTop: !s.alwaysOnTop });
              }}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                settings.alwaysOnTop
                  ? 'bg-cyan-400/15 border-cyan-400/40 text-cyan-200'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
              title={settings.alwaysOnTop ? 'Siempre arriba activo' : 'Pegado al escritorio'}
            >
              {settings.alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={() => void handleToggleExpand(false)}
              className="h-7 px-2.5 rounded-lg bg-slate-800/90 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400/40 text-slate-200 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
              title="Minimizar a widget (Esc)"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Widget
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0 flex flex-col relative">
            <div className="flex-1 min-h-0 relative bg-[radial-gradient(circle_at_50%_40%,rgba(14,165,233,0.10),transparent_65%)]">
              <IsometricCanvas
                expanded={true}
                members={members}
                reactions={reactions}
                selectedMemberId={selectedMemberId}
                onSelectMember={setSelectedMemberId}
                onTileClick={(pos) => setSelfTargetPos(pos)}
                onExpandWidget={() => {}}
              />
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-slate-950/65 border border-slate-800 text-[10px] text-slate-400 pointer-events-none">
                Click en el piso para caminar
              </div>
            </div>

            <div className="px-3 py-2.5 border-t border-slate-800/80 bg-slate-950/60 flex items-center gap-1.5 overflow-x-auto">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1 shrink-0">
                Estado:
              </span>
              {(Object.keys(ACTIVITY_META) as ActivityCategory[]).map((cat) => {
                const meta = ACTIVITY_META[cat];
                const active = selfActivity === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => handleSelectActivity(cat)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1 border shrink-0 transition cursor-pointer ${
                      active
                        ? 'border-cyan-400/50 text-white'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                    style={active ? { background: meta.bg, color: meta.color } : undefined}
                    title={meta.label}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <ExpandedPanel
            members={members}
            selfMember={selfMember}
            selectedMemberId={selectedMemberId}
            onSelectMember={setSelectedMemberId}
            messages={messages}
            onSendChat={handleSendChat}
            onPoke={handlePoke}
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
            supabaseConfig={supabaseConfig}
            onSaveSupabaseConfig={handleSaveSupabase}
            onDiscordLogin={() => {
              void realtimeRef.current?.signInWithDiscord().catch((err) => {
                setAuthError(err instanceof Error ? err.message : 'Error con Discord OAuth');
              });
            }}
            onEmailAuth={handleEmailAuth}
            onSignOut={() => {
              void realtimeRef.current?.signOut();
            }}
            authEmail={authEmail}
            authError={authError}
            activeRoomCode={activeHouse?.invite_code ?? null}
            realtimeConnected={realtimeConnected}
          />
        </div>
      </div>
    </div>
  );
}
