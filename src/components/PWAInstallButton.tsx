import React, { useState } from 'react';
import { Download, Share, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { canInstallNatively, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (compact) return null;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-300">
        <CheckCircle2 className="w-4 h-4" />
        App installed
      </span>
    );
  }

  if (!canInstallNatively && !isIOS) {
    if (compact) return null;
    return (
      <span className="text-xs text-slate-500 dark:text-slate-400">
        Use your browser menu (&ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;) to install LIFETRACK.
      </span>
    );
  }

  const handleClick = async () => {
    if (canInstallNatively) {
      await promptInstall();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'min-h-[40px] px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap'
            : 'min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium inline-flex items-center gap-2 hover:opacity-90 whitespace-nowrap'
        }
      >
        <Download className="w-3.5 h-3.5" />
        <span>{compact ? 'Install' : 'Install LIFETRACK App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Install LIFETRACK on iOS</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install guide"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5">
              <li>
                Tap the <Share className="w-3.5 h-3.5 inline mx-1" /> <strong>Share</strong> button in Safari.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Open LIFETRACK from your Home Screen to enable background Web Push notifications on iOS 16.4+.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
