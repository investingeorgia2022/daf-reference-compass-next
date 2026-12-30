import React, { useEffect, useState } from 'react';

/** Isolated genie prototype using the exact GIF supplied in PR #27. */
export function SmartKacunaGeniePrototype() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setOpen((current) => !current);
    window.addEventListener('talmud-toggle-kacuna-genie', handleOpen);
    return () => window.removeEventListener('talmud-toggle-kacuna-genie', handleOpen);
  }, []);

  return (
    <div data-smart-kacuna-genie-prototype className="fixed bottom-5 right-5 z-[160] flex flex-col items-end">
      {open ? (
        <section
          role="dialog"
          aria-label="Smart Kacuna genie"
          className="relative flex h-[min(76vh,620px)] w-[min(92vw,430px)] items-center justify-center overflow-hidden rounded-[28px] border border-amber-200/20 bg-[radial-gradient(ellipse_at_50%_45%,#f6e8c9_0%,#c9a66b_48%,#17130e_100%)] shadow-[0_24px_80px_rgba(0,0,0,.58)]"
        >
          <button type="button" onClick={() => setOpen(false)} aria-label="Close Smart Kacuna" className="absolute right-3 top-3 z-20 rounded-full border border-amber-100/40 bg-black/65 px-3 py-1.5 text-xs font-medium text-amber-50 shadow-lg backdrop-blur">
            Close
          </button>
          <img
            src="https://github.com/user-attachments/assets/3ff7ee12-9bab-4564-bce6-786ad61c1314"
            alt="Animated rabbi emerging from an ornate bottle"
            draggable={false}
            className="h-full w-full select-none object-contain mix-blend-darken"
          />
        </section>
      ) : null}
    </div>
  );
}
