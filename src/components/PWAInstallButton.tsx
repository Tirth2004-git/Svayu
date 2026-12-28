import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ label = 'Install App', compact = false }: { label?: string; compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#15803d] text-white font-medium hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-5 py-3 text-sm min-h-[46px]'
        }`}
      >
        <Download className="w-4 h-4" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#15803d]/30 bg-white text-[#15803d] font-medium hover:bg-[#f0fdf4] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-5 py-3 text-sm min-h-[46px]'
        }`}
      >
        <Smartphone className="w-4 h-4" />
        <span>{isIOS ? 'Add to Home' : label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 border border-[#dce6df]">
            <h3 className="text-lg font-semibold text-[#112217]">Install Svayu</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#4b6353]">
              {isIOS
                ? 'Tap the Share button in Safari, then choose "Add to Home Screen" for full-screen access.'
                : 'Open your Android Chrome menu (three dots) and tap "Install app" or "Add to Home screen".'}
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#15803d] text-white text-sm font-medium hover:bg-[#166534] transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-20 left-4 right-4 z-40 flex items-center justify-center gap-2 rounded-xl bg-[#92400e] px-4 py-2.5 text-xs font-medium text-white md:left-auto md:right-6 md:bottom-6 md:w-auto">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline mode — viewing cached pages. Reconnect to run AI or sync updates.</span>
    </div>
  );
}
