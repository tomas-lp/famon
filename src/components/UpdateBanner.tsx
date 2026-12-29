import type { AppUpdaterState } from '../hooks/useAppUpdater';
import { PxClose, PxDownload } from './PixelIcons';

interface UpdateBannerProps {
  updater: AppUpdaterState;
  variant: 'bar' | 'compact';
}

export function UpdateBanner({ updater, variant }: UpdateBannerProps) {
  const {
    status,
    availableVersion,
    progress,
    error,
    autoUpdatingOnStartup,
    dismissed,
    installUpdate,
    dismissBanner,
  } = updater;

  const isBusy = status === 'downloading' || status === 'installing';
  const isAvailable = status === 'available' && Boolean(availableVersion) && !dismissed;

  if (!isBusy && !isAvailable) return null;

  const versionLabel = availableVersion ? `v${availableVersion}` : '';

  if (variant === 'compact') {
    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="absolute top-4 left-1/2 -translate-x-1/2 z-30 w-[min(19.25rem,calc(100%-2rem))] sdv-card-active px-2.5 py-2 shadow-md"
      >
        {isBusy ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-pixel text-[8px] text-[#3b1e0e] truncate">
                <PxDownload className="w-3.5 h-3.5 text-[#2c5c19]" />
                {status === 'installing'
                  ? `INSTALANDO ${versionLabel}...`
                  : `ACTUALIZANDO ${versionLabel}`}
              </span>
              {status === 'downloading' && progress !== null && (
                <span className="font-pixel text-[8px] text-[#5c3116] shrink-0">
                  {progress}%
                </span>
              )}
            </div>
            <div className="w-full h-2.5 bg-[#e5c68f] border-2 border-[#3b1e0e] rounded-[2px] overflow-hidden">
              <div
                className="h-full bg-[#5b9e38] transition-[width] duration-150"
                style={{ width: `${status === 'installing' ? 100 : (progress ?? 35)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-1.5">
              <PxDownload className="w-3.5 h-3.5 text-[#2c5c19] shrink-0" />
              <div className="min-w-0">
                <p className="font-pixel text-[8px] text-[#3b1e0e] truncate">
                  NUEVA {versionLabel}
                </p>
                {error && (
                  <p className="text-[10px] text-[#9c3723] truncate" title={error}>
                    Error al descargar
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void installUpdate()}
                className="px-2 py-1 sdv-btn-green font-pixel text-[8px] cursor-pointer"
              >
                {error ? 'REINTENTAR' : 'ACTUALIZAR'}
              </button>
              <button
                type="button"
                onClick={dismissBanner}
                className="w-6 h-6 sdv-btn flex items-center justify-center cursor-pointer"
                title="Recordar después"
              >
                <PxClose className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-no-drag
      className="px-3 py-1.5 bg-[#ffe8a3] border-b-[3px] border-[#3b1e0e] flex items-center justify-between gap-2.5 shrink-0"
    >
      <div className="min-w-0 flex items-center gap-2.5 flex-1">
        <div className="w-7 h-7 bg-[#5b9e38] text-[#fffbeb] border-2 border-[#264215] rounded-[2px] flex items-center justify-center shrink-0">
          <PxDownload className="w-4 h-4" />
        </div>

        {isBusy ? (
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#3b1e0e] truncate">
                {status === 'installing'
                  ? `Instalando famon ${versionLabel} y reiniciando...`
                  : autoUpdatingOnStartup
                    ? `Descargando actualización automática ${versionLabel}...`
                    : `Descargando famon ${versionLabel}...`}
              </p>
              {status === 'downloading' && progress !== null && (
                <span className="font-pixel text-[9px] text-[#5c3116] shrink-0">
                  {progress}%
                </span>
              )}
            </div>
            <div className="w-full max-w-xs h-2.5 bg-[#e5c68f] border-2 border-[#3b1e0e] rounded-[2px] overflow-hidden">
              <div
                className="h-full bg-[#5b9e38] transition-[width] duration-150"
                style={{ width: `${status === 'installing' ? 100 : (progress ?? 35)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#3b1e0e] truncate">
              Hay una nueva versión de famon disponible ({versionLabel})
            </p>
            <p className="text-[11px] text-[#6e3f1d] truncate">
              {error
                ? `No se pudo instalar: ${error}`
                : 'Actualizá ahora para recibir las últimas mejoras y reiniciar la sala.'}
            </p>
          </div>
        )}
      </div>

      {!isBusy && (
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void installUpdate()}
            className="h-8 px-3 sdv-btn-green font-pixel text-[9px] flex items-center gap-1.5 cursor-pointer"
          >
            <PxDownload className="w-3.5 h-3.5" />
            {error ? 'REINTENTAR' : 'ACTUALIZAR'}
          </button>
          <button
            type="button"
            onClick={dismissBanner}
            className="w-8 h-8 sdv-btn flex items-center justify-center cursor-pointer"
            title="Más tarde"
          >
            <PxClose className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
