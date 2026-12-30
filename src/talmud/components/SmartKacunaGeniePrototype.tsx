import React, { useEffect, useState } from 'react';

/** Isolated genie prototype using the supplied transparent GIF. */
export function SmartKacunaGeniePrototype() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setOpen((current) => !current);
    window.addEventListener('talmud-toggle-kacuna-genie', handleOpen);
    return () => window.removeEventListener('talmud-toggle-kacuna-genie', handleOpen);
  }, []);

  return (
    <div data-smart-kacuna-genie-prototype className="pointer-events-none fixed bottom-3 right-3 z-[160]">
      {open ? (
        <section
          role="dialog"
          aria-label="Smart Kacuna genie"
          className="relative h-[230px] w-[232px] overflow-visible bg-transparent"
          style={{ animation: 'kacuna-pop-in 420ms cubic-bezier(.16,1,.3,1) both' }}
        >
          <style>{`
            @keyframes kacuna-pop-in {
              0% { opacity: 0; transform: translateY(42px) scale(.72); }
              72% { opacity: 1; transform: translateY(-4px) scale(1.035); }
              100% { opacity: 1; transform: translateY(0) scale(1); }
            }
            @media (prefers-reduced-motion: reduce) {
              [data-smart-kacuna-genie-prototype] section { animation: none !important; }
            }
          `}</style>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Hide Smart Kacuna"
            className="pointer-events-auto absolute right-0 top-0 z-20 rounded-full border border-white/25 bg-black/65 px-2.5 py-1 text-[11px] text-white shadow"
          >
            ×
          </button>
          <img
            src="https://github.com/user-attachments/assets/3ff7ee12-9bab-4564-bce6-786ad61c1314"
            alt="Animated rabbi emerging from an ornate bottle"
            draggable={false}
            className="pointer-events-none h-full w-full select-none object-contain"
          />
        </section>
      ) : null}
    </div>
  );
}
