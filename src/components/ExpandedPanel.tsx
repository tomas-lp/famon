import { useState } from 'react';
import {
  ACTIVITY_META,
  CLOTHING_PALETTE,
  HAIR_PALETTE,
  REACTION_IDS,
  REACTION_META,
  SKIN_PALETTE,
  type Accessory,
  type AvatarConfig,
  type ChatMessage,
  type HairStyle,
  type HouseMember,
  type ReactionId,
  type WindowSettings,
} from '../types/famon';
import { AvatarPreview } from './AvatarPreview';
import {
  PxActivityIcon,
  PxAvatar,
  PxChat,
  PxCursor,
  PxDoor,
  PxGear,
  PxMusic,
  PxPin,
  PxPinOff,
  PxPower,
  PxReactionIcon,
  PxSend,
  PxShield,
  PxShieldOff,
  PxUsers,
} from './PixelIcons';

type TabId = 'members' | 'chat' | 'avatar' | 'config';

interface ExpandedPanelProps {
  members: HouseMember[];
  selfMember: HouseMember;
  selectedMemberId: string | null;
  onSelectMember: (id: string | null) => void;
  messages: ChatMessage[];
  onSendChat: (text: string) => void;
  onPoke: (targetId: string, reaction?: ReactionId) => void;
  onUpdateAvatar: (avatar: AvatarConfig) => void;
  onUpdateName: (name: string) => void;
  settings: WindowSettings;
  autostart: boolean;
  onToggleAlwaysOnTop: () => void;
  onTogglePrivacy: () => void;
  onToggleClickThrough: () => void;
  onToggleAutostart: () => void;
  onSignOut: () => void;
  authEmail: string | null;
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
  { id: 'headphones', label: 'Auris' },
  { id: 'glasses', label: 'Lentes' },
  { id: 'cap', label: 'Gorra' },
  { id: 'catears', label: 'Gatito' },
];

const QUICK_POKES: ReactionId[] = ['wave', 'fire', 'coffee'];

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
  onSignOut,
  authEmail,
  realtimeConnected,
}: ExpandedPanelProps) {
  const [tab, setTab] = useState<TabId>('members');
  const [chatInput, setChatInput] = useState('');

  const selected = members.find((m) => m.id === selectedMemberId) ?? null;

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    onSendChat(clean);
    setChatInput('');
  };

  const onlineCount = members.filter((m) => m.online).length;

  return (
    <aside className="w-[348px] h-full flex flex-col border-l-[3px] border-[#3b1e0e] bg-[#f3ddb0] shrink-0">
      {/* Wooden pixel tabs */}
      <nav className="grid grid-cols-4 gap-1.5 p-2 bg-[#dfbc7e] border-b-[3px] border-[#3b1e0e]">
        {(
          [
            { id: 'members', label: `Sala`, icon: PxUsers },
            { id: 'chat', label: 'Chat', icon: PxChat },
            { id: 'avatar', label: 'Avatar', icon: PxAvatar },
            { id: 'config', label: 'Config', icon: PxGear },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-1 py-1.5 px-1 font-pixel text-[8px] cursor-pointer ${
                active ? 'sdv-card-active text-[#3b1e0e]' : 'sdv-btn text-[#6e3f1d]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex-1 min-h-0 flex flex-col">
        {tab === 'members' && (
          <div className="flex-1 min-h-0 overflow-y-auto famon-scroll p-3 space-y-2">
            {selected && (
              <div className="p-3 sdv-card-active mb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm text-[#3b1e0e]">{selected.name}</span>
                      {selected.isSelf && (
                        <span className="text-[8px] font-pixel px-1.5 py-0.5 bg-[#5b9e38] text-[#fffbeb] border border-[#264215]">
                          TÚ
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#7a4b25]">{selected.handle}</p>
                  </div>
                  <span
                    className="text-xs font-semibold px-2 py-0.5 border-2 border-[#3b1e0e]/40 rounded-[3px] flex items-center gap-1"
                    style={{
                      color: ACTIVITY_META[selected.activity].color,
                      background: ACTIVITY_META[selected.activity].bg,
                    }}
                  >
                    <PxActivityIcon category={selected.activity} className="w-3.5 h-3.5" />
                    <span>{ACTIVITY_META[selected.activity].short}</span>
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#3b1e0e] flex items-center gap-1.5">
                  {selected.nowPlaying ? <PxMusic className="w-3.5 h-3.5 text-[#2c7a2c] shrink-0" /> : null}
                  <span className="truncate">{selected.detail}</span>
                </p>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-[#7a4b25]">
                    Hace {formatElapsed(selected.since)}
                  </span>
                  {!selected.isSelf && (
                    <div className="flex gap-1">
                      {QUICK_POKES.map((rid) => (
                        <button
                          key={rid}
                          onClick={() => onPoke(selected.id, rid)}
                          className="w-7 h-7 sdv-btn flex items-center justify-center cursor-pointer"
                          title={`Enviar ${REACTION_META[rid].label} a ${selected.name}`}
                        >
                          <PxReactionIcon id={rid} className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between px-1 pb-1">
              <span className="font-pixel text-[9px] text-[#6e3f1d]">
                EN LA SALA ({onlineCount})
              </span>
              <span className="text-xs font-semibold flex items-center gap-1.5 text-[#3b1e0e]">
                <span
                  className={`w-2 h-2 border border-[#3b1e0e] ${
                    realtimeConnected ? 'bg-[#5b9e38]' : 'bg-[#d97706]'
                  }`}
                />
                {realtimeConnected ? 'En vivo' : 'Conectando...'}
              </span>
            </div>

            {members.map((m) => {
              const meta = ACTIVITY_META[m.activity];
              const isSelected = m.id === selectedMemberId;
              return (
                <div
                  key={m.id}
                  onClick={() => onSelectMember(isSelected ? null : m.id)}
                  className={`p-2 cursor-pointer flex items-center gap-2.5 ${
                    isSelected ? 'sdv-card-active' : 'sdv-card hover:bg-[#fff9e8]'
                  }`}
                >
                  <div
                    className="w-8 h-8 border-2 border-[#7a441e] rounded-[3px] flex items-center justify-center shrink-0"
                    style={{ background: meta.bg, color: meta.color }}
                  >
                    <PxActivityIcon category={m.activity} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#3b1e0e] truncate">
                        {m.name} {m.isSelf ? '(tú)' : ''}
                      </span>
                      <span className="text-[11px] text-[#7a4b25] shrink-0">
                        {formatElapsed(m.since)}
                      </span>
                    </div>
                    <p className="text-xs text-[#6e3f1d] truncate">{m.detail}</p>
                  </div>
                  {!m.isSelf && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPoke(m.id, 'wave');
                      }}
                      className="w-7 h-7 sdv-btn flex items-center justify-center shrink-0 cursor-pointer"
                      title={`Mandar saludo a ${m.name}`}
                    >
                      <PxReactionIcon id="wave" className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'chat' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto famon-scroll p-3 space-y-2">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 text-[#7a4b25]">
                  <PxChat className="w-8 h-8 mb-2 opacity-60" />
                  <p className="text-xs">
                    Todo lo que escribas aparece como un globo sobre tu avatar.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`px-2.5 py-1.5 text-xs ${
                      msg.kind === 'poke'
                        ? 'sdv-card-active text-[#5b21b6]'
                        : msg.kind === 'system'
                          ? 'bg-[#e7ca91] border border-[#9a5b2c] text-[#6e3f1d] text-center'
                          : 'sdv-card text-[#3b1e0e]'
                    }`}
                  >
                    {msg.kind === 'chat' && (
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="font-bold text-xs text-[#8a3b12]">
                          {msg.memberName}
                        </span>
                        <span className="text-[10px] text-[#8a5d33]">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    )}
                    <p className="leading-snug break-words text-[13px]">{msg.text}</p>
                  </div>
                ))
              )}
            </div>

            <div className="px-3 pt-2 flex items-center justify-between gap-1 border-t-2 border-[#9a5b2c] bg-[#e9cb94]">
              {REACTION_IDS.map((rid) => (
                <button
                  key={rid}
                  onClick={() => onPoke(selectedMemberId ?? selfMember.id, rid)}
                  className="flex-1 py-1.5 sdv-btn flex items-center justify-center cursor-pointer"
                  title={REACTION_META[rid].label}
                >
                  <PxReactionIcon id={rid} className="w-4 h-4" />
                </button>
              ))}
            </div>

            <form onSubmit={submitChat} className="p-2.5 flex gap-2 bg-[#e9cb94]">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={120}
                placeholder="Decí algo en la sala..."
                className="flex-1 sdv-input px-2.5 py-1.5 text-sm outline-none"
              />
              <button
                type="submit"
                className="w-9 h-9 sdv-btn-green flex items-center justify-center shrink-0 cursor-pointer"
                title="Enviar globo"
              >
                <PxSend className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {tab === 'avatar' && (
          <div className="flex-1 min-h-0 overflow-y-auto famon-scroll p-3 space-y-3.5">
            <div className="flex items-center gap-3">
              <AvatarPreview avatar={selfMember.avatar} />
              <div className="flex-1 min-w-0 space-y-1.5">
                <label className="block font-pixel text-[9px] text-[#6e3f1d]">
                  TU NOMBRE
                </label>
                <input
                  value={selfMember.name}
                  onChange={(e) => onUpdateName(e.target.value.slice(0, 16))}
                  className="w-full sdv-input px-2.5 py-1.5 text-sm outline-none"
                />
                <p className="text-[11px] text-[#7a4b25] leading-tight">
                  Guardado en tu cuenta.
                </p>
              </div>
            </div>

            <ColorRow
              label="PIEL"
              colors={SKIN_PALETTE}
              value={selfMember.avatar.skin}
              onChange={(skin) => onUpdateAvatar({ ...selfMember.avatar, skin })}
            />

            <div>
              <p className="font-pixel text-[9px] text-[#6e3f1d] mb-1.5">ESTILO DE PELO</p>
              <div className="grid grid-cols-3 gap-1.5">
                {HAIR_STYLES.map((hs) => (
                  <button
                    key={hs.id}
                    onClick={() => onUpdateAvatar({ ...selfMember.avatar, hairStyle: hs.id })}
                    className={`py-1.5 text-xs font-semibold cursor-pointer ${
                      selfMember.avatar.hairStyle === hs.id
                        ? 'sdv-card-active text-[#3b1e0e]'
                        : 'sdv-btn text-[#6e3f1d]'
                    }`}
                  >
                    {hs.label}
                  </button>
                ))}
              </div>
            </div>

            <ColorRow
              label="COLOR DE PELO"
              colors={HAIR_PALETTE}
              value={selfMember.avatar.hairColor}
              onChange={(hairColor) => onUpdateAvatar({ ...selfMember.avatar, hairColor })}
            />

            <ColorRow
              label="REMERA / BUZO"
              colors={CLOTHING_PALETTE}
              value={selfMember.avatar.shirt}
              onChange={(shirt) => onUpdateAvatar({ ...selfMember.avatar, shirt })}
            />

            <ColorRow
              label="PANTALÓN"
              colors={CLOTHING_PALETTE}
              value={selfMember.avatar.pants}
              onChange={(pants) => onUpdateAvatar({ ...selfMember.avatar, pants })}
            />

            <div>
              <p className="font-pixel text-[9px] text-[#6e3f1d] mb-1.5">ACCESORIO</p>
              <div className="grid grid-cols-3 gap-1.5">
                {ACCESSORIES.map((acc) => (
                  <button
                    key={acc.id}
                    onClick={() => onUpdateAvatar({ ...selfMember.avatar, accessory: acc.id })}
                    className={`py-1.5 text-xs font-semibold cursor-pointer ${
                      selfMember.avatar.accessory === acc.id
                        ? 'sdv-card-active text-[#3b1e0e]'
                        : 'sdv-btn text-[#6e3f1d]'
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
            <div className="space-y-2">
              <p className="font-pixel text-[9px] text-[#6e3f1d] px-0.5">
                VENTANA & PRIVACIDAD
              </p>

              <ToggleRow
                icon={settings.alwaysOnTop ? PxPin : PxPinOff}
                label="Siempre visible arriba"
                desc={settings.alwaysOnTop ? 'Flotando sobre tus apps' : 'Solo pegado al escritorio'}
                active={settings.alwaysOnTop}
                onClick={onToggleAlwaysOnTop}
              />

              <ToggleRow
                icon={PxCursor}
                label="Click-through en bordes"
                desc="Fondo transparente deja pasar clicks"
                active={settings.clickThroughEnabled}
                onClick={onToggleClickThrough}
              />

              <ToggleRow
                icon={settings.privacyPaused ? PxShieldOff : PxShield}
                label="Pausar detección auto"
                desc={settings.privacyPaused ? 'Detección pausada' : 'Detectando app y música'}
                active={settings.privacyPaused}
                onClick={onTogglePrivacy}
              />

              <ToggleRow
                icon={PxPower}
                label="Iniciar con el sistema"
                desc="Abrir famon al encender la PC"
                active={autostart}
                onClick={onToggleAutostart}
              />
            </div>

            <div className="border-t-2 border-[#b87e3c] pt-3 space-y-2">
              <p className="font-pixel text-[9px] text-[#6e3f1d] px-0.5">SESIÓN</p>

              <div className="p-2.5 sdv-card flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#3b1e0e] truncate">{selfMember.name}</p>
                  <p className="text-xs text-[#7a4b25] truncate">{authEmail ?? 'Sesión iniciada'}</p>
                </div>
                <button
                  onClick={onSignOut}
                  className="px-2.5 py-1.5 sdv-btn font-pixel text-[9px] flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <PxDoor className="w-3.5 h-3.5" /> SALIR
                </button>
              </div>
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
      <p className="font-pixel text-[9px] text-[#6e3f1d] mb-1.5">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {colors.map((c) => {
          const active = c.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={c}
              onClick={() => onChange(c)}
              className={`w-6 h-6 rounded-[2px] border-2 cursor-pointer ${
                active ? 'border-[#3b1e0e] scale-110 ring-2 ring-[#f59e0b]' : 'border-[#7a441e]'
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
      className="w-full p-2 sdv-card hover:bg-[#fff9e8] flex items-center gap-2.5 text-left cursor-pointer"
    >
      <div
        className={`w-7 h-7 border-2 border-[#3b1e0e] rounded-[2px] flex items-center justify-center shrink-0 ${
          active ? 'bg-[#5b9e38] text-[#fffbeb]' : 'bg-[#e3c185] text-[#6e3f1d]'
        }`}
      >
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-[#3b1e0e] leading-tight">{label}</p>
        <p className="text-[11px] text-[#7a4b25] truncate">{desc}</p>
      </div>
      <div
        className={`w-9 h-5 border-2 border-[#3b1e0e] rounded-[2px] p-0.5 shrink-0 ${
          active ? 'bg-[#5b9e38]' : 'bg-[#cbb07e]'
        }`}
      >
        <div
          className={`w-3 h-3 bg-[#fff8e6] border border-[#3b1e0e] transition-transform ${
            active ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </div>
    </button>
  );
}
