import React, { useEffect, useState } from 'react';

/**
 * Independent visual prototype for the realistic Smart Kacuna genie.
 * Deliberately not imported by App.tsx and does not replace SmartKacunaAgent.
 * Uses the existing transparent rabbi portrait asset; all motion is CSS-driven.
 */
export function SmartKacunaGeniePrototype() {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<'closed' | 'emerging' | 'idle'>('closed');

  useEffect(() => {
    if (!open) { setPhase('closed'); return; }
    setPhase('emerging');
    const timer = window.setTimeout(() => setPhase('idle'), 2600);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <div className="fixed bottom-5 right-5 z-[160] flex flex-col items-end gap-3" data-smart-kacuna-genie-prototype>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full border border-amber-300/40 bg-[#10141b] px-4 py-2 text-sm text-amber-100 shadow-xl"
        >
          Preview new sage
        </button>
      )}
      {open && (
        <div className="relative h-[min(76vh,620px)] w-[min(92vw,430px)] overflow-hidden bg-transparent" role="dialog" aria-label="New realistic sage animation prototype">
          <style>{`
            @keyframes kacuna-genie-rise {
              0% { transform: translate3d(0, 54%, 0) scale(.91); opacity: 0; filter: blur(8px); }
              12% { opacity: .18; }
              48% { opacity: 1; filter: blur(1.5px); }
              76% { transform: translate3d(0, -2%, 0) scale(1.015); filter: blur(0); }
              88% { transform: translate3d(0, 1%, 0) scale(.995); }
              100% { transform: translate3d(0, 0, 0) scale(1); opacity: 1; filter: blur(0); }
            }
            @keyframes kacuna-genie-breathe {
              0%,100% { transform: translateY(0) rotate(0deg); }
              50% { transform: translateY(-5px) rotate(-.25deg); }
            }
            @keyframes kacuna-genie-smoke {
              0% { transform: translate(-50%, 14px) scale(.78); opacity: 0; }
              22% { opacity: .42; }
              100% { transform: translate(-50%, -64px) scale(1.18); opacity: 0; }
            }
            @keyframes kacuna-bottle-glint {
              0%,100% { opacity: .14; transform: translateX(-12px); }
              50% { opacity: .62; transform: translateX(12px); }
            }
            .kacuna-genie-rise { animation: kacuna-genie-rise 2.6s cubic-bezier(.18,.72,.18,1) both; }
            .kacuna-genie-idle { animation: kacuna-genie-breathe 4.8s ease-in-out infinite; }
            .kacuna-genie-smoke { animation: kacuna-genie-smoke 2.1s ease-out infinite; }
            .kacuna-bottle-glint { animation: kacuna-bottle-glint 3.6s ease-in-out infinite; }
            @media (prefers-reduced-motion: reduce) {
              .kacuna-genie-rise,.kacuna-genie-idle,.kacuna-genie-smoke,.kacuna-bottle-glint { animation: none !important; }
            }
          `}</style>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close prototype"
            className="absolute right-2 top-2 z-30 rounded-full border border-amber-100/30 bg-black/50 px-3 py-1 text-xs text-amber-50 backdrop-blur"
          >
            Close
          </button>

          <div className="pointer-events-none absolute inset-x-0 bottom-[118px] z-0 flex justify-center">
            <div className="kacuna-genie-smoke absolute bottom-0 h-40 w-64 rounded-full bg-gradient-to-t from-slate-200/30 via-slate-100/15 to-transparent blur-2xl" />
            <div className="kacuna-genie-smoke absolute bottom-0 h-32 w-48 rounded-full bg-gradient-to-t from-amber-100/15 to-transparent blur-xl" style={{ animationDelay: '.65s' }} />
          </div>

          <div className={`absolute inset-x-0 bottom-[100px] z-10 mx-auto h-[440px] w-full max-w-[390px] ${phase === 'emerging' ? 'kacuna-genie-rise' : phase === 'idle' ? 'kacuna-genie-idle' : 'opacity-0'}`}>
            <img
              src="/assets/rabbi/portrait.webp"
              alt="Photorealistic elderly Jewish sage"
              draggable={false}
              className="h-full w-full select-none object-contain object-bottom drop-shadow-[0_18px_26px_rgba(0,0,0,.32)]"
            />
          </div>

          <div className="absolute bottom-0 left-1/2 z-20 h-[245px] w-[270px] -translate-x-1/2">
            <svg viewBox="0 0 270 245" className="h-full w-full overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id="kacuna-glass" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stopColor="#d9f5f0" stopOpacity=".22" />
                  <stop offset=".25" stopColor="#5d9b9b" stopOpacity=".48" />
                  <stop offset=".55" stopColor="#183f49" stopOpacity=".68" />
                  <stop offset=".82" stopColor="#b9e5dc" stopOpacity=".28" />
                  <stop offset="1" stopColor="#102b36" stopOpacity=".72" />
                </linearGradient>
                <linearGradient id="kacuna-gold" x1="0" x2="1">
                  <stop offset="0" stopColor="#725020" />
                  <stop offset=".28" stopColor="#f6d78b" />
                  <stop offset=".6" stopColor="#a8752d" />
                  <stop offset="1" stopColor="#f3d28a" />
                </linearGradient>
                <linearGradient id="kacuna-reflection" x1="0" x2="1">
                  <stop offset="0" stopColor="#fff" stopOpacity="0" />
                  <stop offset=".5" stopColor="#fff" stopOpacity=".72" />
                  <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </linearGradient>
              </defs>
              <ellipse cx="135" cy="230" rx="91" ry="10" fill="#000" opacity=".35" />
              <path d="M112 17 Q112 5 135 5 Q158 5 158 17 L158 55 Q158 68 174 82 Q204 107 204 153 Q204 199 174 216 Q155 226 135 226 Q115 226 96 216 Q66 199 66 153 Q66 107 96 82 Q112 68 112 55Z" fill="url(#kacuna-glass)" stroke="url(#kacuna-gold)" strokeWidth="5"/>
              <path d="M111 20 Q135 28 159 20 M112 51 Q135 59 158 51" fill="none" stroke="url(#kacuna-gold)" strokeWidth="5"/>
              <path d="M85 127 Q93 94 112 84 Q123 78 122 58" fill="none" stroke="#e9ffff" strokeOpacity=".52" strokeWidth="5" strokeLinecap="round"/>
              <path d="M173 100 Q192 126 185 159" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="3" strokeLinecap="round"/>
              <path d="M85 177 Q135 196 185 177" fill="none" stroke="#d8eee9" strokeOpacity=".22" strokeWidth="3"/>
              <path d="M72 211 Q135 232 198 211 L204 225 Q135 248 66 225Z" fill="url(#kacuna-gold)" stroke="#6f4a1b" strokeWidth="3"/>
              <path d="M102 88 Q135 104 168 88" fill="none" stroke="url(#kacuna-gold)" strokeWidth="3"/>
              <path d="M126 103 L135 119 L144 103 L153 141 L135 157 L117 141Z" fill="none" stroke="url(#kacuna-gold)" strokeWidth="3"/>
              <path d="M135 112 L135 151 M119 129 L151 129" stroke="#f3d28a" strokeWidth="2" opacity=".8"/>
              <path className="kacuna-bottle-glint" d="M93 99 Q74 140 93 181" fill="none" stroke="url(#kacuna-reflection)" strokeWidth="8" strokeLinecap="round"/>
              <ellipse cx="135" cy="8" rx="25" ry="7" fill="url(#kacuna-gold)" stroke="#6f4a1b" strokeWidth="2"/>
            </svg>
          </div>
          <div className="absolute bottom-[250px] left-1/2 z-0 h-24 w-52 -translate-x-1/2 rounded-full bg-amber-100/10 blur-3xl" />
        </div>
      )}
    </div>
  );
}
