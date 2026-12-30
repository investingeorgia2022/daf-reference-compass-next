import React, { useEffect, useState } from 'react';

/**
 * Standalone visual experiment. Not imported by App.tsx and does not replace
 * SmartKacunaAgent. Existing production trigger and lifecycle stay untouched.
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
    <div data-smart-kacuna-genie-prototype className="fixed bottom-5 right-5 z-[160] flex flex-col items-end">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-amber-300/40 bg-[#10141b] px-4 py-2 text-sm text-amber-100 shadow-xl">
          Preview new sage
        </button>
      ) : (
        <section role="dialog" aria-label="New sage bottle emergence prototype" className="relative h-[min(76vh,620px)] w-[min(92vw,430px)] overflow-hidden bg-transparent">
          <style>{`
            @keyframes sage-rise {
              0% { transform: translate3d(0,58%,0) scale(.94); opacity:0; filter:blur(7px); }
              16% { opacity:.22; }
              52% { opacity:1; filter:blur(1px); }
              78% { transform:translate3d(0,-2%,0) scale(1.012); filter:blur(0); }
              90% { transform:translate3d(0,1%,0) scale(.997); }
              100% { transform:translate3d(0,0,0) scale(1); opacity:1; filter:blur(0); }
            }
            @keyframes sage-breathe { 0%,100% { transform:translateY(0) rotate(0); } 50% { transform:translateY(-4px) rotate(-.18deg); } }
            @keyframes sage-mist { 0% { transform:translate(-50%,12px) scale(.75);opacity:0; } 24% {opacity:.36;} 100% {transform:translate(-50%,-72px) scale(1.2);opacity:0;} }
            .sage-rise { animation:sage-rise 2.6s cubic-bezier(.18,.72,.18,1) both; }
            .sage-idle { animation:sage-breathe 4.8s ease-in-out infinite; }
            .sage-mist { animation:sage-mist 2.4s ease-out infinite; }
            @media(prefers-reduced-motion:reduce){.sage-rise,.sage-idle,.sage-mist{animation:none!important;}}
          `}</style>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close prototype" className="absolute right-2 top-2 z-40 rounded-full border border-amber-100/30 bg-black/50 px-3 py-1 text-xs text-amber-50">Close</button>

          <div className="pointer-events-none absolute inset-x-0 bottom-[118px] z-0 flex justify-center">
            <div className="sage-mist absolute bottom-0 h-40 w-64 rounded-full bg-gradient-to-t from-slate-200/30 via-slate-100/15 to-transparent blur-2xl"/>
            <div className="sage-mist absolute bottom-0 h-32 w-48 rounded-full bg-gradient-to-t from-amber-100/15 to-transparent blur-xl" style={{animationDelay:'.7s'}}/>
          </div>

          <div className={`absolute inset-x-0 bottom-[100px] z-10 mx-auto h-[440px] w-full max-w-[390px] ${phase === 'emerging' ? 'sage-rise' : phase === 'idle' ? 'sage-idle' : 'opacity-0'}`}>
            <img src="/assets/rabbi/portrait.webp" alt="Elderly Jewish sage" draggable={false} className="h-full w-full select-none object-contain object-bottom drop-shadow-[0_18px_26px_rgba(0,0,0,.32)]"/>
          </div>

          <div className="absolute bottom-0 left-1/2 z-20 h-[245px] w-[270px] -translate-x-1/2">
            <svg viewBox="0 0 270 245" className="h-full w-full overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id="sage-glass" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stopColor="#d9f5f0" stopOpacity=".18"/><stop offset=".28" stopColor="#5d9b9b" stopOpacity=".46"/><stop offset=".62" stopColor="#183f49" stopOpacity=".66"/><stop offset="1" stopColor="#b9e5dc" stopOpacity=".28"/>
                </linearGradient>
                <linearGradient id="sage-brass" x1="0" x2="1">
                  <stop offset="0" stopColor="#725020"/><stop offset=".3" stopColor="#f6d78b"/><stop offset=".66" stopColor="#a8752d"/><stop offset="1" stopColor="#f3d28a"/>
                </linearGradient>
              </defs>
              <ellipse cx="135" cy="230" rx="91" ry="10" fill="#000" opacity=".34"/>
              <path d="M112 17 Q112 5 135 5 Q158 5 158 17 L158 55 Q158 68 174 82 Q204 107 204 153 Q204 199 174 216 Q155 226 135 226 Q115 226 96 216 Q66 199 66 153 Q66 107 96 82 Q112 68 112 55Z" fill="url(#sage-glass)" stroke="url(#sage-brass)" strokeWidth="5"/>
              <path d="M111 20 Q135 28 159 20 M112 51 Q135 59 158 51" fill="none" stroke="url(#sage-brass)" strokeWidth="5"/>
              <path d="M85 127 Q93 94 112 84 Q123 78 122 58" fill="none" stroke="#e9ffff" strokeOpacity=".48" strokeWidth="5" strokeLinecap="round"/>
              <path d="M173 100 Q192 126 185 159" fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="3" strokeLinecap="round"/>
              <path d="M72 211 Q135 232 198 211 L204 225 Q135 248 66 225Z" fill="url(#sage-brass)" stroke="#6f4a1b" strokeWidth="3"/>
              <ellipse cx="135" cy="8" rx="25" ry="7" fill="url(#sage-brass)" stroke="#6f4a1b" strokeWidth="2"/>
            </svg>
          </div>
        </section>
      )}
    </div>
  );
}
