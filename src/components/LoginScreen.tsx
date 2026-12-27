import { useState } from 'react';
import { LogIn, UserPlus, Sparkles } from 'lucide-react';
import { startWindowDrag } from '../lib/tauriBridge';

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
}

export function LoginScreen({
  onEmailAuth,
  onDiscordLogin,
  authError,
  authInfo,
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
    <div className="w-full h-full p-2.5">
      <div className="w-full h-full rounded-3xl glass-panel neon-border border border-cyan-400/25 flex flex-col overflow-hidden">
        {/* Draggable header */}
        <div
          onPointerDown={() => void startWindowDrag()}
          className="pt-6 pb-4 px-6 text-center cursor-move shrink-0"
        >
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-cyan-400/15 border border-cyan-400/35 mb-3">
            <Sparkles className="w-5 h-5 text-cyan-300" />
          </div>
          <h1 className="font-pixel text-xl text-cyan-300 tracking-widest drop-shadow-[0_0_10px_rgba(0,229,255,0.65)]">
            FAMON
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Iniciá sesión una sola vez para entrar a la sala con tus amigos.
          </p>
        </div>

        {/* Form body */}
        <div className="flex-1 px-6 pb-6 flex flex-col justify-center">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950/90 border border-slate-800 mb-4">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'signin'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'signup'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                  Nombre en la sala
                </label>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej: Tomás"
                  className="w-full bg-slate-950/90 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                Email
              </label>
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@email.com"
                className="w-full bg-slate-950/90 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                Contraseña
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full bg-slate-950/90 border border-slate-700 focus:border-cyan-400/60 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
              />
            </div>

            {authError && (
              <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 leading-snug">
                {authError}
              </p>
            )}

            {authInfo && (
              <p className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 leading-snug">
                {authInfo}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              {mode === 'signup' ? (
                <UserPlus className="w-4 h-4" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              {busy
                ? 'Ingresando...'
                : mode === 'signup'
                  ? 'Crear cuenta y entrar'
                  : 'Entrar a famon'}
            </button>
          </form>

          <div className="my-3.5 flex items-center gap-2">
            <div className="h-px flex-1 bg-slate-800" />
            <span className="text-[10px] text-slate-500 uppercase">o</span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          <button
            type="button"
            onClick={onDiscordLogin}
            className="w-full py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" /> Continuar con Discord
          </button>
        </div>
      </div>
    </div>
  );
}
