import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'full'
            ? 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-[#0B0B0D] bg-white px-4 py-2 text-xs font-bold text-[#0B0B0D] hover:bg-[#0B0B0D] hover:text-white transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D9DADF] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0B0D] hover:bg-[#F2F3F6] transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-3.5 w-3.5 text-[#E50078]" />
        Instalar app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'full'
              ? 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-[#0B0B0D] bg-white px-4 py-2 text-xs font-bold text-[#0B0B0D] hover:bg-[#0B0B0D] hover:text-white transition-colors whitespace-nowrap shrink-0'
              : 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D9DADF] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0B0D] hover:bg-[#F2F3F6] transition-colors whitespace-nowrap shrink-0'
          }
        >
          <Smartphone className="h-3.5 w-3.5 text-[#E50078]" />
          Instalar en iPhone
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B0D]/55 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl border border-[#D9DADF] bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-display text-lg font-bold text-[#0B0B0D]">
                  Agrega FESTIVA a tu pantalla
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full bg-[#F2F3F6] text-[#777982] hover:text-[#0B0B0D]"
                  aria-label="Cerrar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#777982]">
                <li>1. Toca <strong className="text-[#0B0B0D]">Compartir</strong> abajo en Safari.</li>
                <li>2. Elige <strong className="text-[#0B0B0D]">Agregar a inicio</strong>.</li>
                <li>3. Toca <strong className="text-[#0B0B0D]">Agregar</strong> y listo.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[46px] rounded-2xl bg-[#E50078] py-2.5 text-sm font-bold text-white hover:bg-[#C40066] transition-colors"
              >
                Listo
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-sm lg:bottom-4">
      <WifiOff className="h-3.5 w-3.5 text-amber-700 shrink-0" />
      <span>Sin internet — Viendo lo guardado en tu teléfono</span>
    </div>
  );
};
