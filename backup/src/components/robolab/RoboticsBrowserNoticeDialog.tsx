import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Info,
  X,
} from 'lucide-react';
import {
  ackRobolabBrowserNotice,
  detectRobolabBrowser,
  type RobolabBrowserInfo,
} from './browserCompat';
import './robolab.css';

export interface RoboticsBrowserNoticeDialogProps {
  open: boolean;
  targetPath: string;
  onCancel: () => void;
  onContinue: () => void;
}

function ChromeBrandIcon() {
  return (
    <svg
      viewBox="-10 -10 276 276"
      className="h-7 w-7 shrink-0"
      role="img"
      aria-label="Google Chrome"
    >
      <defs>
        <linearGradient id="rl-chrome-g" x1="145" x2="34" y1="253" y2="61" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1e8e3e" />
          <stop offset="1" stopColor="#34a853" />
        </linearGradient>
        <linearGradient id="rl-chrome-y" x1="111" x2="222" y1="254" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fcc934" />
          <stop offset="1" stopColor="#fbbc04" />
        </linearGradient>
        <linearGradient id="rl-chrome-r" x1="17" x2="239" y1="80" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#d93025" />
          <stop offset="1" stopColor="#ea4335" />
        </linearGradient>
      </defs>
      <circle cx="128" cy="128" r="64" fill="#fff" />
      <path
        fill="url(#rl-chrome-g)"
        d="M96 183.4A63.7 63.7 0 0 1 72.6 160L17.2 64A128 128 0 0 0 128 256l55.4-96A64 64 0 0 1 96 183.4Z"
      />
      <path
        fill="url(#rl-chrome-y)"
        d="M192 128a63.7 63.7 0 0 1-8.6 32L128 256A128 128 0 0 0 238.9 64h-111a64 64 0 0 1 64 64Z"
      />
      <circle cx="128" cy="128" r="52" fill="#1a73e8" />
      <path
        fill="url(#rl-chrome-r)"
        d="M96 72.6a63.7 63.7 0 0 1 32-8.6h110.8a128 128 0 0 0-221.7 0l55.5 96A64 64 0 0 1 96 72.6Z"
      />
    </svg>
  );
}

const EDGE_PATH_BOTTOM =
  'M24105 20053a9345 9345 0 01-1053 472 10202 10202 0 01-3590 646c-4732 0-8855-3255-8855-7432 0-1175 680-2193 1643-2729-4280 180-5380 4640-5380 7253 0 7387 6810 8137 8276 8137 791 0 1984-230 2704-456l130-44a12834 12834 0 006660-5282c220-350-168-757-535-565z';
const EDGE_PATH_LEFT =
  'M11571 25141a7913 7913 0 01-2273-2137 8145 8145 0 01-1514-4740 8093 8093 0 013093-6395 8082 8082 0 011373-859c312-148 846-414 1554-404a3236 3236 0 012569 1297 3184 3184 0 01636 1866c0-21 2446-7960-8005-7960-4390 0-8004 4166-8004 7820 0 2319 538 4170 1212 5604a12833 12833 0 007684 6757 12795 12795 0 003908 610c1414 0 2774-233 4045-656a7575 7575 0 01-6278-803z';
const EDGE_PATH_TOP =
  'M16231 15886c-80 105-330 250-330 566 0 260 170 512 472 723 1438 1003 4149 868 4156 868a5954 5954 0 003027-839 6147 6147 0 001133-850 6180 6180 0 001910-4437c26-2242-796-3732-1133-4392-2120-4141-6694-6525-11668-6525-7011 0-12703 5635-12798 12620 47-3654 3679-6605 7996-6605 350 0 2346 34 4200 1007 1634 858 2490 1894 3086 2921 618 1067 728 2415 728 2952s-271 1333-780 1990z';

function EdgeBrandIcon() {
  return (
    <svg
      viewBox="0 0 27600 27600"
      className="h-7 w-7 shrink-0"
      role="img"
      aria-label="Microsoft Edge"
    >
      <defs>
        <linearGradient id="rl-edge-b" x1="6870" x2="24704" y1="18705" y2="18705" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#0c59a4" />
          <stop offset="1" stopColor="#114a8b" />
        </linearGradient>
        <linearGradient id="rl-edge-c" x1="16272" x2="5133" y1="10968" y2="23102" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1b9de2" />
          <stop offset="0.16" stopColor="#1595df" />
          <stop offset="0.67" stopColor="#0680d7" />
          <stop offset="1" stopColor="#0078d4" />
        </linearGradient>
        <radialGradient id="rl-edge-d" cx="16720" cy="18747" r="9538" gradientUnits="userSpaceOnUse">
          <stop offset="0.72" stopOpacity="0" />
          <stop offset="0.95" stopOpacity="0.53" />
          <stop offset="1" />
        </radialGradient>
        <radialGradient
          id="rl-edge-e"
          cx="7130"
          cy="19866"
          r="14324"
          gradientTransform="matrix(.14843 -.98892 .79688 .1196 -8759 25542)"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0.76" stopOpacity="0" />
          <stop offset="0.95" stopOpacity="0.5" />
          <stop offset="1" />
        </radialGradient>
        <radialGradient
          id="rl-edge-f"
          cx="2523"
          cy="4680"
          r="20243"
          gradientTransform="matrix(-.03715 .99931 -2.12836 -.07913 13579 3530)"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#35c1f1" />
          <stop offset="0.11" stopColor="#34c1ed" />
          <stop offset="0.23" stopColor="#2fc2df" />
          <stop offset="0.31" stopColor="#2bc3d2" />
          <stop offset="0.67" stopColor="#36c752" />
        </radialGradient>
        <radialGradient
          id="rl-edge-g"
          cx="24247"
          cy="7758"
          r="9734"
          gradientTransform="matrix(.28109 .95968 -.78353 .22949 24510 -16292)"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#66eb6e" />
          <stop offset="1" stopColor="#66eb6e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill="url(#rl-edge-b)" d={EDGE_PATH_BOTTOM} />
      <path fill="url(#rl-edge-d)" opacity="0.35" d={EDGE_PATH_BOTTOM} />
      <path fill="url(#rl-edge-c)" d={EDGE_PATH_LEFT} />
      <path fill="url(#rl-edge-e)" opacity="0.4" d={EDGE_PATH_LEFT} />
      <path fill="url(#rl-edge-f)" d={EDGE_PATH_TOP} />
      <path fill="url(#rl-edge-g)" d={EDGE_PATH_TOP} />
    </svg>
  );
}

function ChromiumBrandIcon() {
  return (
    <svg
      viewBox="-10 -10 276 276"
      className="h-6 w-6 shrink-0"
      role="img"
      aria-label="Chromium-based browsers"
    >
      <circle cx="128" cy="128" r="64" fill="#fff" />
      <path
        fill="#669df6"
        d="M96 183.4A63.7 63.7 0 0 1 72.6 160L17.2 64A128 128 0 0 0 128 256l55.4-96A64 64 0 0 1 96 183.4Z"
      />
      <path
        fill="#aecbfa"
        d="M192 128a63.7 63.7 0 0 1-8.6 32L128 256A128 128 0 0 0 238.9 64h-111a64 64 0 0 1 64 64Z"
      />
      <circle cx="128" cy="128" r="52" fill="#1a73e8" />
      <path
        fill="#1967d2"
        d="M96 72.6a63.7 63.7 0 0 1 32-8.6h110.8a128 128 0 0 0-221.7 0l55.5 96A64 64 0 0 1 96 72.6Z"
      />
    </svg>
  );
}

export const RoboticsBrowserNoticeDialog: React.FC<RoboticsBrowserNoticeDialogProps> = ({
  open,
  targetPath,
  onCancel,
  onContinue,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerOutsideRef = useRef<boolean>(false);
  const openedAtRef = useRef<number>(0);
  const closedByTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const [dontShowAgain, setDontShowAgain] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const browserInfo: RobolabBrowserInfo = useMemo(() => detectRobolabBrowser(), []);

  useEffect(() => {
    return () => {
      if (closedByTimerRef.current !== null) {
        window.clearTimeout(closedByTimerRef.current);
        closedByTimerRef.current = null;
      }
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setDontShowAgain(false);
      setCopiedLink(false);
      dialog.returnValue = '';
      openedAtRef.current = performance.now();
      dialog.removeAttribute('closedby');
      if (closedByTimerRef.current !== null) {
        window.clearTimeout(closedByTimerRef.current);
        closedByTimerRef.current = null;
      }
      dialog.showModal();
      if ('closedBy' in HTMLDialogElement.prototype) {
        closedByTimerRef.current = window.setTimeout(() => {
          closedByTimerRef.current = null;
          if (dialog.open) {
            dialog.setAttribute('closedby', 'any');
          }
        }, 250);
      }
    } else if (!open && dialog.open) {
      if (closedByTimerRef.current !== null) {
        window.clearTimeout(closedByTimerRef.current);
        closedByTimerRef.current = null;
      }
      dialog.close('');
    }
  }, [open]);

  const handleClose = () => {
    if (closedByTimerRef.current !== null) {
      window.clearTimeout(closedByTimerRef.current);
      closedByTimerRef.current = null;
    }
    const dialog = dialogRef.current;
    const verdict = dialog?.returnValue ?? '';
    if (dialog) {
      dialog.returnValue = '';
    }
    if (verdict === 'continue') {
      if (dontShowAgain) {
        ackRobolabBrowserNotice(browserInfo.family);
      }
      onContinue();
      return;
    }
    onCancel();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    if (performance.now() - openedAtRef.current < 250) {
      pointerOutsideRef.current = false;
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    pointerOutsideRef.current = !inside;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    if (performance.now() - openedAtRef.current < 250) {
      pointerOutsideRef.current = false;
      return;
    }
    const dialog = dialogRef.current;
    if (!dialog || !pointerOutsideRef.current) return;
    pointerOutsideRef.current = false;
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!inside) {
      dialog.close('cancel');
    }
  };

  const handleCopyLabLink = () => {
    const absoluteUrl =
      typeof window !== 'undefined' ? `${window.location.origin}${targetPath}` : targetPath;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(absoluteUrl)
        .then(() => {
          setCopiedLink(true);
          if (copiedTimerRef.current !== null) {
            window.clearTimeout(copiedTimerRef.current);
          }
          copiedTimerRef.current = window.setTimeout(() => {
            copiedTimerRef.current = null;
            setCopiedLink(false);
          }, 2600);
        })
        .catch(() => undefined);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className="robolab-browser-dialog"
    >
      {open && (
        <div className="p-6 text-slate-900 dark:text-slate-100">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                  browserInfo.supported
                    ? 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                }`}
              >
                {browserInfo.supported ? (
                  <Info className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <div>
                <p className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                  Kavach-3 3D browser preflight
                </p>
                <h2 className="mt-0.5 font-display text-lg font-bold leading-snug text-slate-900 dark:text-white">
                  Please ensure you are using a supported browser for the best Robotics Lab experience.
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close('cancel')}
              aria-label="Close browser notice"
              className="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div
            className={`mt-4 rounded-2xl border p-3.5 text-xs leading-5 ${
              browserInfo.supported
                ? 'border-emerald-200/80 bg-emerald-50/75 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-100'
                : 'border-amber-300/80 bg-amber-50/90 text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-100'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {browserInfo.supported ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              )}
              <span>
                {browserInfo.supported
                  ? `Detected: ${browserInfo.label}${browserInfo.version ? ` ${browserInfo.version}` : ''} - ready for 3D simulation`
                  : `Detected: ${browserInfo.label}${browserInfo.version ? ` ${browserInfo.version}` : ''} - limited 3D viewer support`}
              </span>
            </div>
            {!browserInfo.supported && (
              <p className="mt-1.5 text-amber-900/90 dark:text-amber-100/90">
                {browserInfo.reason}
              </p>
            )}
          </div>

          <div className="mt-4">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Supported browsers (Chromium v130+)
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div
                className={`flex items-center gap-3 rounded-2xl border p-3 ${
                  browserInfo.family === 'chrome' && browserInfo.supported
                    ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-500/40 dark:bg-emerald-950/25'
                    : 'border-slate-200/90 bg-slate-50/75 dark:border-slate-700/80 dark:bg-slate-800/60'
                }`}
              >
                <ChromeBrandIcon />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Google Chrome
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {browserInfo.family === 'chrome' && browserInfo.supported
                      ? 'Active · Recommended'
                      : 'v130+ · Recommended'}
                  </div>
                </div>
              </div>

              <div
                className={`flex items-center gap-3 rounded-2xl border p-3 ${
                  browserInfo.family === 'edge' && browserInfo.supported
                    ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-500/40 dark:bg-emerald-950/25'
                    : 'border-slate-200/90 bg-slate-50/75 dark:border-slate-700/80 dark:bg-slate-800/60'
                }`}
              >
                <EdgeBrandIcon />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Microsoft Edge
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {browserInfo.family === 'edge' && browserInfo.supported
                      ? 'Active · Recommended'
                      : 'v130+ · Recommended'}
                  </div>
                </div>
              </div>
            </div>

            <div
              className={`mt-2.5 flex items-center gap-3 rounded-2xl border px-3 py-2.5 ${
                browserInfo.family === 'chromium' && browserInfo.supported
                  ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-500/40 dark:bg-emerald-950/25'
                  : 'border-slate-200/90 bg-slate-50/60 dark:border-slate-700/80 dark:bg-slate-800/45'
              }`}
            >
              <ChromiumBrandIcon />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  + Other Chromium-based browsers
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {browserInfo.family === 'chromium' && browserInfo.supported
                    ? `${browserInfo.label} active · Brave, Opera, Vivaldi, Arc`
                    : 'Brave, Opera, Vivaldi, Arc, Chromium (v130+)'}
                </div>
              </div>
            </div>
          </div>

          <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-600 dark:bg-slate-800"
            />
            <span>Don't show this again on this browser</span>
          </label>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            {!browserInfo.supported && (
              <button
                type="button"
                onClick={handleCopyLabLink}
                className="mr-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Copied link</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy lab link</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              autoFocus={!browserInfo.supported}
              onClick={() => dialogRef.current?.close('cancel')}
              className="inline-flex h-9 items-center rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>

            <button
              type="button"
              autoFocus={browserInfo.supported}
              onClick={() => dialogRef.current?.close('continue')}
              className={
                browserInfo.supported
                  ? 'inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700'
                  : 'inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
              }
            >
              <span>{browserInfo.supported ? 'Continue to Kavach-3' : 'Continue anyway'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
};
