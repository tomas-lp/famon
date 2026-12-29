import { useState } from 'react';
import type { AppUpdaterState } from '../hooks/useAppUpdater';
import {
  COLORBLIND_MODES,
  REFERENCE_COLOR_SWATCHES,
  daltonizeHex,
  type ColorblindMode,
} from '../lib/colorAccessibility';
import { isTauri } from '../lib/tauriBridge';
import {
  ACTIVITY_META,
  type AvatarConfig,
  type ChatMessage,
  type HouseMember,
  type WindowSettings,
} from '../types/famon';
import { AvatarCustomizer } from './AvatarCustomizer';
import {
  PxActivityIcon,
  PxAvatar,
  PxChat,
  PxCheck,
  PxCursor,
  PxDoor,
  PxDownload,
  PxGear,
  PxMusic,
  PxPin,
  PxPinOff,
  PxPower,
  PxRefresh,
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
  updater: AppUpdaterState;
  colorblindMode: ColorblindMode;
  onChangeColorblindMode: (mode: ColorblindMode) => void;
}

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
  updater,
  colorblindMode,
  onChangeColorblindMode,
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
    <aside className="w-[clamp(16.5rem,36%,21.75rem)] h-full flex flex-col border-l-[3px] border-[var(--sdv-ink)] bg-[var(--sdv-aside-bg)] shrink-0">
      {/* Wooden pixel tabs */}
      <nav className="grid grid-cols-4 gap-1.5 p-2 bg-[var(--sdv-nav-bg)] border-b-[3px] border-[var(--sdv-ink)]">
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
              className={`relative flex flex-col items-center gap-1 py-1.5 px-1 font-pixel text-[8px] cursor-pointer ${
                active ? 'sdv-card-active text-[#3b1e0e]' : 'sdv-btn text-[#6e3f1d]'
              }`}
            >
              {id === 'config' && updater.status === 'available' && (
                <span className="absolute top-1 right-1 w-2 h-2 bg-[#5b9e38] border border-[#264215]" />
              )}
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
                      color: daltonizeHex(ACTIVITY_META[selected.activity].color, colorblindMode),
                      background: daltonizeHex(ACTIVITY_META[selected.activity].bg, colorblindMode),
                    }}
                  >
                    <PxActivityIcon category={selected.activity} className="w-3.5 h-3.5" />
                    <span>{ACTIVITY_META[selected.activity].short}</span>
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#3b1e0e] flex items-center gap-1.5">
                  {selected.activity === 'music' && selected.nowPlaying ? (
                    <PxMusic className="w-3.5 h-3.5 text-[#2c7a2c] shrink-0" />
                  ) : null}
                  <span className="truncate">{selected.detail}</span>
                </p>
                {selected.activity !== 'music' && selected.nowPlaying && (
                  <p className="mt-1 text-[11px] text-[#2c7a2c] flex items-center gap-1.5">
                    <PxMusic className="w-3 h-3 shrink-0" />
                    <span className="truncate">{selected.nowPlaying}</span>
                  </p>
                )}
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-[#7a4b25]">
                    Hace {formatElapsed(selected.since)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between px-1 pb-1">
              <span className="font-pixel text-[9px] text-[#6e3f1d]">
                EN LA SALA ({onlineCount})
              </span>
              <span className="text-xs font-semibold flex items-center gap-1.5 text-[#3b1e0e]">
                <span
                  className="w-2 h-2 border border-[#3b1e0e]"
                  style={{
                    backgroundColor: daltonizeHex(
                      realtimeConnected ? '#5b9e38' : '#d97706',
                      colorblindMode,
                    ),
                  }}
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
                    style={{
                      background: daltonizeHex(meta.bg, colorblindMode),
                      color: daltonizeHex(meta.color, colorblindMode),
                    }}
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

            <form
              onSubmit={submitChat}
              className="p-2.5 flex gap-2 border-t-2 border-[#9a5b2c] bg-[#e9cb94]"
            >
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
          <AvatarCustomizer
            avatar={selfMember.avatar}
            name={selfMember.name}
            colorblindMode={colorblindMode}
            onChangeAvatar={onUpdateAvatar}
            onChangeName={onUpdateName}
          />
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
                desc={settings.privacyPaused ? 'Detección pausada' : 'Solo código, juegos, música y reuniones'}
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
              <div className="flex items-center justify-between gap-2 px-0.5">
                <p className="font-pixel text-[9px] text-[#6e3f1d]">ACCESIBILIDAD</p>
                <span className="text-[10px] font-bold text-[#7a4b25]">Daltonización</span>
              </div>

              <div className="space-y-1.5" role="radiogroup" aria-label="Corrección de color para daltonismo">
                {COLORBLIND_MODES.map((opt) => {
                  const active = colorblindMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeColorblindMode(opt.id)}
                      className={`w-full p-2 flex items-start gap-2.5 text-left cursor-pointer ${
                        active ? 'sdv-card-active' : 'sdv-card hover:bg-[#fff9e8]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 border-2 border-[var(--sdv-ink)] rounded-[2px] flex items-center justify-center shrink-0 ${
                          active ? 'bg-[var(--sdv-btn-green-bg)] text-[#fffbeb]' : 'bg-[var(--sdv-card-shadow)] text-transparent'
                        }`}
                      >
                        <PxCheck className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[#3b1e0e] leading-tight">
                            {opt.label}
                          </span>
                          <span className="font-pixel text-[7px] px-1.5 py-0.5 bg-[#eed19b] border border-[#7a441e] rounded-[2px] text-[#5c3116] shrink-0">
                            {opt.shortTag}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6e3f1d] leading-snug">
                          {opt.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="p-2 sdv-card space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-pixel text-[8px] text-[#6e3f1d]">
                    MUESTRA DE REFERENCIA
                  </span>
                  <span className="text-[10px] font-semibold text-[#7a4b25]">
                    Vista en vivo
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {REFERENCE_COLOR_SWATCHES.map((swatch) => {
                    const displayHex = daltonizeHex(swatch.hex, colorblindMode);
                    return (
                      <div
                        key={swatch.name}
                        className="flex flex-col items-center gap-0.5"
                        title={
                          colorblindMode === 'none'
                            ? swatch.name
                            : `${swatch.name} (${swatch.hex} → ${displayHex})`
                        }
                      >
                        <span
                          className="w-full h-5 rounded-[2px] border-2 border-[var(--sdv-ink)] block transition-colors duration-150"
                          style={{ backgroundColor: displayHex }}
                        />
                        <span className="text-[9px] font-bold text-[#5c3116] leading-tight truncate max-w-full">
                          {swatch.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="border-t-2 border-[#b87e3c] pt-3 space-y-2">
              <p className="font-pixel text-[9px] text-[#6e3f1d] px-0.5">ACTUALIZACIONES</p>

              <div className="p-2.5 sdv-card space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#3b1e0e]">
                      famon {updater.currentVersion ? `v${updater.currentVersion}` : '(web)'}
                    </p>
                    <p className="text-[11px] text-[#7a4b25] truncate">
                      {updater.status === 'checking' && 'Buscando actualizaciones...'}
                      {updater.status === 'available' &&
                        `Nueva versión v${updater.availableVersion} disponible`}
                      {updater.status === 'downloading' &&
                        `Descargando v${updater.availableVersion}${updater.progress !== null ? ` (${updater.progress}%)` : '...'}`}
                      {updater.status === 'installing' && 'Instalando y reiniciando...'}
                      {updater.status === 'up-to-date' && 'Ya tenés la última versión'}
                      {updater.status === 'error' && (updater.error ?? 'Error al comprobar')}
                      {updater.status === 'idle' &&
                        (isTauri()
                          ? 'Auto-actualización al iniciar activa'
                          : 'Solo disponible en la app de escritorio')}
                    </p>
                  </div>

                  {updater.status === 'available' ? (
                    <button
                      type="button"
                      onClick={() => void updater.installUpdate()}
                      className="px-2.5 py-1.5 sdv-btn-green font-pixel text-[8px] flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <PxDownload className="w-3.5 h-3.5" /> ACTUALIZAR
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        !isTauri() ||
                        updater.status === 'checking' ||
                        updater.status === 'downloading' ||
                        updater.status === 'installing'
                      }
                      onClick={() => void updater.checkForUpdates('manual')}
                      className="px-2.5 py-1.5 sdv-btn disabled:opacity-50 font-pixel text-[8px] flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {updater.status === 'up-to-date' ? (
                        <PxCheck className="w-3.5 h-3.5 text-[#2c5c19]" />
                      ) : (
                        <PxRefresh className="w-3.5 h-3.5" />
                      )}
                      {updater.status === 'checking' ? 'BUSCANDO' : 'BUSCAR'}
                    </button>
                  )}
                </div>

                {(updater.status === 'downloading' || updater.status === 'installing') && (
                  <div className="w-full h-2.5 bg-[#e5c68f] border-2 border-[#3b1e0e] rounded-[2px] overflow-hidden">
                    <div
                      className="h-full bg-[#5b9e38] transition-[width] duration-150"
                      style={{
                        width: `${updater.status === 'installing' ? 100 : (updater.progress ?? 35)}%`,
                      }}
                    />
                  </div>
                )}
              </div>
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
        className={`w-7 h-7 border-2 border-[var(--sdv-ink)] rounded-[2px] flex items-center justify-center shrink-0 ${
          active ? 'bg-[var(--sdv-btn-green-bg)] text-[#fffbeb]' : 'bg-[var(--sdv-card-shadow)] text-[#6e3f1d]'
        }`}
      >
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-[#3b1e0e] leading-tight">{label}</p>
        <p className="text-[11px] text-[#7a4b25] truncate">{desc}</p>
      </div>
      <div
        className={`w-9 h-5 border-2 border-[var(--sdv-ink)] rounded-[2px] p-0.5 shrink-0 ${
          active ? 'bg-[var(--sdv-btn-green-bg)]' : 'bg-[#cbb07e]'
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
