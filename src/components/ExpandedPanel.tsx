import { useState } from 'react';
import {
  MessageSquare,
  Music2,
  Pin,
  PinOff,
  Send,
  Settings,
  Shield,
  ShieldOff,
  Sparkles,
  Users,
  MousePointerClick,
  Power,
  LogIn,
  LogOut,
  Check,
  UserPlus,
} from 'lucide-react';
import {
  ACTIVITY_META,
  CLOTHING_PALETTE,
  HAIR_PALETTE,
  SKIN_PALETTE,
  type Accessory,
  type AvatarConfig,
  type ChatMessage,
  type HairStyle,
  type HouseMember,
  type WindowSettings,
} from '../types/famon';
import type { SupabaseConfig } from '../lib/supabase';
import { isSupabaseConfigured } from '../lib/supabase';
import { AvatarPreview } from './AvatarPreview';

type TabId = 'members' | 'chat' | 'avatar' | 'config';

interface ExpandedPanelProps {
  members: HouseMember[];
  selfMember: HouseMember;
  selectedMemberId: string | null;
  onSelectMember: (id: string | null) => void;
  messages: ChatMessage[];
  onSendChat: (text: string) => void;
  onPoke: (targetId: string, emoji?: string) => void;
  onUpdateAvatar: (avatar: AvatarConfig) => void;
  onUpdateName: (name: string) => void;
  settings: WindowSettings;
  autostart: boolean;
  onToggleAlwaysOnTop: () => void;
  onTogglePrivacy: () => void;
  onToggleClickThrough: () => void;
  onToggleAutostart: () => void;
  supabaseConfig: SupabaseConfig;
  onSaveSupabaseConfig: (cfg: SupabaseConfig) => void;
  onDiscordLogin: () => void;
  onEmailAuth: (mode: 'signin' | 'signup', email: string, password: string) => Promise<void>;
  onSignOut: () => void;
  authEmail: string | null;
  authError: string | null;
  activeRoomCode: string | null;
  realtimeConnected: boolean;
}

const HAIR_STYLES: { id: HairStyle; label: string }[] = [
  { id: 'spiky', label: 'Spiky' },
  { id: 'short', label: 'Corto' },
  { id: 'curly', label: 'Rulos' },
  { id: 'long', label: 'Largo' },
  { id: 'bob', label: 'Bob' },
  { id: 'beanie', label: 'Gorro' },
];

const ACCESSORIES: { id: Accessory; label: string }[] = [
  { id: 'none', label: 'Nada' },
  { id: 'headphones', label: 'Auriculares' },
  { id: 'glasses', label: 'Lentes' },
  { id: 'cap', label: 'Gorra' },
  { id: 'catears', label: 'Gatito' },
];

const QUICK_EMOJIS = ['👋', '🔥', '😂', '☕', '🎮', '❤️'];

function formatElapsed(sinceMs: number): string {
  const mins = Math.max(0, Math.floor((Date.now() - sinceMs) / 60_000));
  if (mins < 1) return 'ahora';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export function ExpandedPanel({
  members,
  selfMember,
  selectedMemberId,
  onSelectMember,
  messages,
  onSendChat,
  onPoke,
  onUpdateAvatar,
  onUpdateName,
  settings,
  autostart,
  onToggleAlwaysOnTop,
  onTogglePrivacy,
  onToggleClickThrough,
  onToggleAutostart,
  supabaseConfig,
  onSaveSupabaseConfig,
  onDiscordLogin,
  onEmailAuth,
  onSignOut,
  authEmail,
  authError,
  activeRoomCode,
  realtimeConnected,
}: ExpandedPanelProps) {
  const [tab, setTab] = useState<TabId>('members');
  const [chatInput, setChatInput] = useState('');
  const [cfgDraft, setCfgDraft] = useState<SupabaseConfig>(supabaseConfig);
  const [savedFlag, setSavedFlag] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const selected = members.find((m) => m.id === selectedMemberId) ?? null;

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    onSendChat(clean);
    setChatInput('');
  };

  const handleSaveCfg = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSupabaseConfig(cfgDraft);
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 1800);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setAuthBusy(true);
    try {
      await onEmailAuth(authMode, email.trim(), password);
      setPassword('');
    } finally {
      setAuthBusy(false);
    }
  };

  const onlineCount = members.filter((m) => m.online).length;
  const supaReady = isSupabaseConfigured(supabaseConfig);

  return (
    <aside className="w-[348px] h-full flex flex-col border-l border-cyan-400/15 bg-slate-950/75 shrink-0">
      <nav className="grid grid-cols-4 gap-1 p-2 border-b border-slate-800/80">
        {(
          [
            { id: 'members', label: `Sala (${onlineCount})`, icon: Users },
            { id: 'chat', label: 'Chat', icon: MessageSquare },
            { id: 'avatar', label: 'Avatar', icon: Sparkles },
            { id: 'config', label: 'Config', icon: Settings },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl text-[10px] font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/35'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex-1 min-h-0 flex flex-col">
        {tab === 'members' && (
          <div className="flex-1 min-h-0 overflow-y-auto famon-scroll p-3 space-y-2">
            {selected && (
              <div className="p-3 rounded-2xl bg-slate-900/90 border border-cyan-400/30 mb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm text-white">{selected.name}</span>
                      {selected.isSelf && (
                        <span className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-300">
                          TÚ
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">{selected.handle}</p>
                  </div>
                  <span
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      color: ACTIVITY_META[selected.activity].color,
                      background: ACTIVITY_META[selected.activity].bg,
                    }}
                  >
                    {ACTIVITY_META[selected.activity].emoji} {ACTIVITY_META[selected.activity].short}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-200 flex items-center gap-1.5">
                  {selected.nowPlaying ? <Music2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : null}
                  <span className="truncate">{selected.detail}</span>
                </p>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-[10px] text-slate-500">
                    Hace {formatElapsed(selected.since)}
                  </span>
                  {!selected.isSelf && (
                    <div className="flex gap-1">
                      {['👋', '🔥', '☕'].map((em) => (
                        <button
                          key={em}
                          onClick={() => onPoke(selected.id, em)}
                          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-cyan-400/20 border border-slate-700 hover:border-cyan-400/40 text-xs transition cursor-pointer"
                          title={`Enviar ${em} a ${selected.name}`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                {activeRoomCode ? `Sala ${activeRoomCode}` : 'Sala local'} ({onlineCount})
              </span>
              <span
                className={`text-[10px] font-medium flex items-center gap-1 ${
                  realtimeConnected ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    realtimeConnected ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                {realtimeConnected ? 'En vivo' : 'Sin conexión'}
              </span>
            </div>

            {members.map((m) => {
              const meta = ACTIVITY_META[m.activity];
              const isSelected = m.id === selectedMemberId;
              return (
                <div
                  key={m.id}
                  onClick={() => onSelectMember(isSelected ? null : m.id)}
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2.5 ${
                    isSelected
                      ? 'bg-cyan-400/10 border-cyan-400/40'
                      : 'bg-slate-900/55 border-slate-800/80 hover:border-slate-700 hover:bg-slate-800/60'
                  }`}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 border border-white/10"
                    style={{ background: meta.bg }}
                  >
                    {meta.emoji}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {m.name} {m.isSelf ? '(tú)' : ''}
                      </span>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {formatElapsed(m.since)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">{m.detail}</p>
                  </div>
                  {!m.isSelf && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPoke(m.id, '👋');
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-cyan-400/20 text-xs flex items-center justify-center shrink-0 transition cursor-pointer"
                      title={`Mandar saludo a ${m.name}`}
                    >
                      👋
                    </button>
                  )}
                </div>
              );
            })}

            {!realtimeConnected && (
              <div className="mt-3 p-3 rounded-xl bg-slate-900/50 border border-dashed border-slate-700 text-center space-y-2">
                <p className="text-[11px] text-slate-400 leading-snug">
                  Conectá tu cuenta de Supabase en <strong className="text-slate-200">Config</strong> para invitar amigos a esta sala en tiempo real.
                </p>
                <button
                  onClick={() => setTab('config')}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 text-[11px] font-semibold transition cursor-pointer"
                >
                  Ir a Config
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'chat' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto famon-scroll p-3 space-y-2">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-500">
                  <MessageSquare className="w-7 h-7 mb-2 opacity-40" />
                  <p className="text-xs">
                    Todo lo que escribas aparece como un{' '}
                    <span className="text-cyan-300">globo sobre tu avatar</span>.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-2.5 py-1.5 text-xs ${
                      msg.kind === 'poke'
                        ? 'bg-purple-500/15 border border-purple-400/25 text-purple-200'
                        : msg.kind === 'system'
                          ? 'bg-slate-900/50 text-slate-400 text-[11px] text-center'
                          : 'bg-slate-900/80 border border-slate-800 text-slate-100'
                    }`}
                  >
                    {msg.kind === 'chat' && (
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="font-bold text-[11px]" style={{ color: msg.color }}>
                          {msg.memberName}
                        </span>
                        <span className="text-[9px] text-slate-500">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    )}
                    <p className="leading-snug break-words">{msg.text}</p>
                  </div>
                ))
              )}
            </div>

            <div className="px-3 pt-2 flex items-center justify-between gap-1 border-t border-slate-800/80">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  onClick={() => onPoke(selectedMemberId ?? selfMember.id, em)}
                  className="flex-1 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-sm transition cursor-pointer"
                  title={`Reacción ${em}`}
                >
                  {em}
                </button>
              ))}
            </div>

            <form onSubmit={submitChat} className="p-3 flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={120}
                placeholder="Decí algo en la sala..."
                className="flex-1 bg-slate-900/90 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 flex items-center justify-center shrink-0 transition cursor-pointer"
                title="Enviar globo"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {tab === 'avatar' && (
          <div className="flex-1 min-h-0 overflow-y-auto famon-scroll p-3 space-y-3.5">
            <div className="flex items-center gap-3">
              <AvatarPreview avatar={selfMember.avatar} />
              <div className="flex-1 min-w-0 space-y-2">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Tu nombre
                </label>
                <input
                  value={selfMember.name}
                  onChange={(e) => onUpdateName(e.target.value.slice(0, 16))}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                />
                <p className="text-[10px] text-slate-500 leading-tight">
                  {authEmail ? 'Sincronizado con tu perfil en Supabase.' : 'Guardado localmente hasta que inicies sesión.'}
                </p>
              </div>
            </div>

            <ColorRow
              label="Piel"
              colors={SKIN_PALETTE}
              value={selfMember.avatar.skin}
              onChange={(skin) => onUpdateAvatar({ ...selfMember.avatar, skin })}
            />

            <div>
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
                Estilo de pelo
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {HAIR_STYLES.map((hs) => (
                  <button
                    key={hs.id}
                    onClick={() => onUpdateAvatar({ ...selfMember.avatar, hairStyle: hs.id })}
                    className={`py-1.5 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                      selfMember.avatar.hairStyle === hs.id
                        ? 'bg-cyan-400/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {hs.label}
                  </button>
                ))}
              </div>
            </div>

            <ColorRow
              label="Color de pelo"
              colors={HAIR_PALETTE}
              value={selfMember.avatar.hairColor}
              onChange={(hairColor) => onUpdateAvatar({ ...selfMember.avatar, hairColor })}
            />

            <ColorRow
              label="Remera / Buzo"
              colors={CLOTHING_PALETTE}
              value={selfMember.avatar.shirt}
              onChange={(shirt) => onUpdateAvatar({ ...selfMember.avatar, shirt })}
            />

            <ColorRow
              label="Pantalón"
              colors={CLOTHING_PALETTE}
              value={selfMember.avatar.pants}
              onChange={(pants) => onUpdateAvatar({ ...selfMember.avatar, pants })}
            />

            <div>
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
                Accesorio
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {ACCESSORIES.map((acc) => (
                  <button
                    key={acc.id}
                    onClick={() => onUpdateAvatar({ ...selfMember.avatar, accessory: acc.id })}
                    className={`py-1.5 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                      selfMember.avatar.accessory === acc.id
                        ? 'bg-cyan-400/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'config' && (
          <div className="flex-1 min-h-0 overflow-y-auto famon-scroll p-3 space-y-3">
            <div className="space-y-1.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold px-1">
                Ventana & Privacidad
              </p>

              <ToggleRow
                icon={settings.alwaysOnTop ? Pin : PinOff}
                label="Siempre visible arriba"
                desc={settings.alwaysOnTop ? 'Flotando sobre tus apps' : 'Solo pegado al escritorio'}
                active={settings.alwaysOnTop}
                onClick={onToggleAlwaysOnTop}
              />

              <ToggleRow
                icon={MousePointerClick}
                label="Click-through en bordes"
                desc="El fondo transparente deja pasar clicks"
                active={settings.clickThroughEnabled}
                onClick={onToggleClickThrough}
              />

              <ToggleRow
                icon={settings.privacyPaused ? ShieldOff : Shield}
                label="Pausar detección auto"
                desc={settings.privacyPaused ? 'Detección pausada por privacidad' : 'Detectando app y música'}
                active={settings.privacyPaused}
                onClick={onTogglePrivacy}
              />

              <ToggleRow
                icon={Power}
                label="Iniciar con el sistema"
                desc="Abrir famon al encender la PC"
                active={autostart}
                onClick={onToggleAutostart}
              />
            </div>

            <div className="border-t border-slate-800/80 pt-3 space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold px-1">
                Cuenta & Sala en Supabase
              </p>

              {supaReady && authEmail && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-emerald-200 truncate">{authEmail}</p>
                    <p className="text-[10px] text-emerald-300/80">
                      Sala: {activeRoomCode ?? supabaseConfig.roomCode}
                    </p>
                  </div>
                  <button
                    onClick={onSignOut}
                    className="p-1.5 rounded-lg bg-slate-900/70 hover:bg-red-500/20 text-slate-300 hover:text-red-200 transition cursor-pointer"
                    title="Cerrar sesión"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {supaReady && !authEmail && (
                <form onSubmit={handleAuthSubmit} className="space-y-2 p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-950">
                    <button
                      type="button"
                      onClick={() => setAuthMode('signin')}
                      className={`py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                        authMode === 'signin' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
                      }`}
                    >
                      Iniciar sesión
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode('signup')}
                      className={`py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                        authMode === 'signup' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
                      }`}
                    >
                      Crear cuenta
                    </button>
                  </div>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@email.com"
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400/60 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Contraseña (mín. 6 caracteres)"
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400/60 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
                  />
                  {authError && <p className="text-[10px] text-rose-300 leading-tight">{authError}</p>}
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    {authMode === 'signup' ? <UserPlus className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
                    {authBusy ? 'Conectando...' : authMode === 'signup' ? 'Registrarme' : 'Entrar'}
                  </button>
                  <button
                    type="button"
                    onClick={onDiscordLogin}
                    className="w-full py-1.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" /> Entrar con Discord
                  </button>
                </form>
              )}

              <form onSubmit={handleSaveCfg} className="space-y-2">
                <input
                  value={cfgDraft.roomCode}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, roomCode: e.target.value.toUpperCase() })}
                  placeholder="Código de sala (ej: FAMON-HQ)"
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                />
                <input
                  value={cfgDraft.url}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, url: e.target.value.trim() })}
                  placeholder="https://xxx.supabase.co"
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-2.5 py-1.5 text-[11px] text-white outline-none"
                />
                <input
                  type="password"
                  value={cfgDraft.anonKey}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, anonKey: e.target.value.trim() })}
                  placeholder="Supabase publishable key"
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-2.5 py-1.5 text-[11px] text-white outline-none"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  {savedFlag ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Guardado
                    </>
                  ) : (
                    'Guardar conexión'
                  )}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function ColorRow({
  label,
  colors,
  value,
  onChange,
}: {
  label: string;
  colors: string[];
  value: string;
  onChange: (c: string) => void;
}) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {colors.map((c) => {
          const active = c.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={c}
              onClick={() => onChange(c)}
              className={`w-6 h-6 rounded-lg border-2 transition cursor-pointer ${
                active ? 'border-cyan-300 scale-110' : 'border-slate-900 hover:scale-105'
              }`}
              style={{ backgroundColor: c }}
              title={c}
            />
          );
        })}
      </div>
    </div>
  );
}

function ToggleRow({
  icon: Icon,
  label,
  desc,
  active,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  desc: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full p-2.5 rounded-xl bg-slate-900/65 hover:bg-slate-800/75 border border-slate-800 flex items-center gap-2.5 text-left transition cursor-pointer"
    >
      <div
        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
          active ? 'bg-cyan-400/20 text-cyan-300' : 'bg-slate-800 text-slate-400'
        }`}
      >
        <Icon className="w-3.5 h-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-slate-100 leading-tight">{label}</p>
        <p className="text-[10px] text-slate-400 truncate">{desc}</p>
      </div>
      <div
        className={`w-8 h-4.5 rounded-full p-0.5 transition shrink-0 ${
          active ? 'bg-cyan-500' : 'bg-slate-700'
        }`}
      >
        <div
          className={`w-3.5 h-3.5 rounded-full bg-white transition-transform ${
            active ? 'translate-x-3.5' : 'translate-x-0'
          }`}
        />
      </div>
    </button>
  );
}
