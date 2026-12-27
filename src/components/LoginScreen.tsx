import { useState } from 'react';
import type { AppUpdaterState } from '../hooks/useAppUpdater';
import { startWindowDrag } from '../lib/tauriBridge';
import { PxHome, PxLogin } from './PixelIcons';
import { UpdateBanner } from './UpdateBanner';

interface LoginScreenProps {
  onEmailAuth: (
    mode: 'signin' | 'signup',
    email: string,
    password: string,
    displayName?: string,
  ) => Promise<void>;
  onDiscordLogin: () => void;
  authError: string | null;
  authInfo: string | null;
  updater: AppUpdaterState;
}

export function LoginScreen({
  onEmailAuth,
  onDiscordLogin,
  authError,
  authInfo,
  updater,
}: LoginScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    try {
      await onEmailAuth(
        mode,
        email.trim(),
        password,
        mode === 'signup' ? displayName.trim() : undefined,
      );
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full h-full p-2">
      <div className="w-full h-full sdv-window flex flex-col overflow-hidden p-[7px]">
        {/* Draggable wood header */}
        <div
          onPointerDown={() => void startWindowDrag()}
          className="sdv-header px-5 py-4 text-center cursor-move shrink-0"
        >
          <div className="inline-flex items-center justify-center w-11 h-11 sdv-card mb-2">
            <PxHome className="w-7 h-7" />
          </div>
          <h1 className="font-pixel text-lg text-[#fff8e6] tracking-widest [text-shadow:2px_2px_0_#3b1e0e]">
            FAMON
          </h1>
          <p className="mt-0.5 text-xs text-[#ffebc2]">
            Iniciá sesión una vez para entrar a la sala.
          </p>
        </div>

        <UpdateBanner updater={updater} variant="bar" />

        {/* Parchment form body */}
        <div className="flex-1 px-5 py-4 flex flex-col justify-center bg-[#f7e4bc]">
          <div className="grid grid-cols-2 gap-1.5 mb-3.5">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`py-1.5 font-pixel text-[10px] cursor-pointer ${
                mode === 'signin' ? 'sdv-card-active text-[#3b1e0e]' : 'sdv-btn opacity-80'
              }`}
            >
              ENTRAR
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`py-1.5 font-pixel text-[10px] cursor-pointer ${
                mode === 'signup' ? 'sdv-card-active text-[#3b1e0e]' : 'sdv-btn opacity-80'
              }`}
            >
              CREAR CUENTA
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-2.5">
            {mode === 'signup' && (
              <div>
                <label className="block font-pixel text-[9px] text-[#6e3f1d] mb-1">
                  NOMBRE EN LA SALA
                </label>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej: Tomás"
                  className="w-full sdv-input px-2.5 py-1.5 text-sm outline-none"
                />
              </div>
            )}

            <div>
              <label className="block font-pixel text-[9px] text-[#6e3f1d] mb-1">
                EMAIL
              </label>
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@email.com"
                className="w-full sdv-input px-2.5 py-1.5 text-sm outline-none"
              />
            </div>

            <div>
              <label className="block font-pixel text-[9px] text-[#6e3f1d] mb-1">
                CONTRASEÑA
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full sdv-input px-2.5 py-1.5 text-sm outline-none"
              />
            </div>

            {authError && (
              <p className="text-xs text-[#7f1d1d] bg-[#fee2e2] border-2 border-[#b91c1c] rounded-[3px] px-2.5 py-1.5 leading-snug">
                {authError}
              </p>
            )}

            {authInfo && (
              <p className="text-xs text-[#1f5214] bg-[#dcfce7] border-2 border-[#4d8c2c] rounded-[3px] px-2.5 py-1.5 leading-snug">
                {authInfo}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 sdv-btn-green disabled:opacity-50 font-pixel text-[10px] flex items-center justify-center gap-2 cursor-pointer"
            >
              <PxLogin className="w-4 h-4" />
              {busy
                ? 'INGRESANDO...'
                : mode === 'signup'
                  ? 'CREAR Y ENTRAR'
                  : 'ENTRAR A FAMON'}
            </button>
          </form>

          <div className="my-3 flex items-center gap-2">
            <div className="h-[2px] flex-1 bg-[#c99b59]" />
            <span className="font-pixel text-[9px] text-[#855226]">O</span>
            <div className="h-[2px] flex-1 bg-[#c99b59]" />
          </div>

          <button
            type="button"
            onClick={onDiscordLogin}
            className="w-full py-2 sdv-btn font-pixel text-[10px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <PxLogin className="w-4 h-4" /> CONTINUAR CON DISCORD
          </button>
        </div>
      </div>
    </div>
  );
}
