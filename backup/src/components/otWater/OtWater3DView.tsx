import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export const OT_WATER_3D_VIEW_SRC = 'https://jal-city-3d.vercel.app/';

export interface OtWater3DViewProps {
  open: boolean;
  onClose: () => void;
}

export const OtWater3DView: React.FC<OtWater3DViewProps> = ({ open, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="ot-water-3d-title"
      className="m-0 h-dvh max-h-none w-screen max-w-none overscroll-contain border-0 bg-slate-950 p-0 text-slate-100 open:flex open:flex-col backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-slate-950/80"
    >
      {open && (
        <>
          <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4">
            <h1 id="ot-water-3d-title" className="font-display text-sm font-semibold text-white">
              Water plant 3D view
            </h1>
            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              aria-label="Close 3D view"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <iframe
            title="Interactive 3D model of the water treatment plant"
            src={OT_WATER_3D_VIEW_SRC}
            allow="fullscreen"
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="no-referrer"
            className="min-h-0 w-full flex-1 border-0 bg-slate-950"
          />
        </>
      )}
    </dialog>
  );
};
