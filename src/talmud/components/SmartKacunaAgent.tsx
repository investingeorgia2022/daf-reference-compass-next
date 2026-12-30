// @ts-nocheck
import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Mic, MicOff, X, Sparkles, Volume2, Loader2 } from 'lucide-react';

type AgentState = 'idle' | 'emerging' | 'listening' | 'thinking' | 'speaking';

const COPY = {
  ka: { listen: 'გისმენთ', start: 'დაიწყეთ საუბარი', stop: 'მოსმენის შეწყვეტა', thinking: 'ვფიქრობ…', speaking: 'გპასუხობთ…', listeningStatus: 'მოსმენის რეჟიმი აქტიურია', emerging: 'მოგესალმებით…', assistant: 'თქვენი პირადი AI დამხმარე', you: 'თქვენ:', placeholder: 'თქვით ან ჩაწერეთ ბრძანება…', send: 'გაგზავნა', close: 'დახურვა' },
  he: { listen: 'אני מקשיב', start: 'התחל לדבר', stop: 'עצור האזנה', thinking: 'חושב…', speaking: 'אני משיב…', listeningStatus: 'מצב ההאזנה פעיל', emerging: 'שלום וברוכים הבאים…', assistant: 'העוזר האישי שלכם מבוסס בינה מלאכותית', you: 'אתם:', placeholder: 'דברו או כתבו פקודה…', send: 'שליחה', close: 'סגירה' },
  en: { listen: 'I’m listening', start: 'Start speaking', stop: 'Stop listening', thinking: 'Thinking…', speaking: 'I’m answering…', listeningStatus: 'Listening is active', emerging: 'Hello, welcome…', assistant: 'Your personal AI assistant', you: 'You:', placeholder: 'Speak or type a command…', send: 'Send', close: 'Close' },
};

function GenieScene({ state }: { state: AgentState }) {
  const host = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);

  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0.45, 8.8);
    camera.lookAt(0, -0.2, 0);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    renderer.setSize(root.clientWidth || 360, root.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    root.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffe8bf, 2.0));
    const key = new THREE.PointLight(0xffc45e, 32, 18);
    key.position.set(3, 4, 5); scene.add(key);
    const fill = new THREE.PointLight(0x7c9cff, 12, 14);
    fill.position.set(-4, 1, 3); scene.add(fill);

    const gold = new THREE.MeshStandardMaterial({ color: 0xc69e4b, metalness: .72, roughness: .26 });
    const robe = new THREE.MeshStandardMaterial({ color: 0x18253a, metalness: .28, roughness: .48 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xe8bd91, roughness: .82 });
    const beardMat = new THREE.MeshStandardMaterial({ color: 0xe8e0cf, roughness: .92 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x172033, metalness: .25, roughness: .4 });
    const genie = new THREE.Group(); scene.add(genie);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.48, .78, 1.5, 32), robe);
    body.position.y = -.65; genie.add(body);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(.57, .055, 10, 48), gold);
    trim.rotation.x = Math.PI / 2; trim.position.y = -1.24; genie.add(trim);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.48, 32, 24), skin);
    head.position.y = .55; genie.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.51, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), dark);
    cap.position.y = .83; genie.add(cap);
    const capBand = new THREE.Mesh(new THREE.TorusGeometry(.45, .045, 10, 40), gold);
    capBand.position.y = .83; capBand.rotation.x = Math.PI / 2; genie.add(capBand);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(.38, .95, 32), beardMat);
    beard.position.set(0, -.15, .3); beard.rotation.x = -.12; genie.add(beard);
    for (const side of [-1, 1]) {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(.2, 20, 16), beardMat);
      curl.position.set(side * .37, .28, .2); genie.add(curl);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 12), dark);
      eye.position.set(side * .17, .59, .43); genie.add(eye);
      const brow = new THREE.Mesh(new THREE.TorusGeometry(.1, .025, 8, 20, Math.PI), beardMat);
      brow.position.set(side * .17, .72, .42); genie.add(brow);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 12), skin);
    nose.position.set(0, .47, .47); genie.add(nose);
    const bottle = new THREE.Group(); scene.add(bottle);
    const bottleMat = new THREE.MeshStandardMaterial({ color: 0x8b5d22, metalness: .85, roughness: .2, transparent: true, opacity: .85 });
    const vessel = new THREE.Mesh(new THREE.SphereGeometry(.62, 32, 24), bottleMat);
    vessel.scale.set(1, .82, .8); vessel.position.y = -1.85; bottle.add(vessel);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.2, .3, .48, 24), bottleMat);
    neck.position.y = -1.22; bottle.add(neck);
    const stopper = new THREE.Mesh(new THREE.SphereGeometry(.22, 20, 16), gold);
    stopper.position.y = -.91; bottle.add(stopper);
    const smokeMat = new THREE.MeshBasicMaterial({ color: 0xe9bb60, transparent: true, opacity: .32 });
    const smoke = new THREE.Group(); scene.add(smoke);
    for (let i = 0; i < 18; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(.12 + Math.random() * .12, 10, 8), smokeMat.clone());
      puff.position.set(Math.sin(i * 2.4) * (.3 + i * .018), -1.05 + i * .105, Math.cos(i * 2.1) * .25);
      smoke.add(puff);
    }
    let frame = 0, raf = 0, alive = true;
    const resize = () => {
      if (!root) return;
      const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight);
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(resize); observer.observe(root);
    const tick = () => {
      if (!alive) return;
      frame += .016;
      const emerged = stateRef.current !== 'idle' && stateRef.current !== 'emerging';
      const reveal = stateRef.current === 'emerging' ? Math.min(1, frame * 1.5) : emerged ? 1 : Math.max(0, Math.min(1, (frame - 1) * 1.5));
      genie.position.y = -2.55 + reveal * 2.9 + Math.sin(frame * 1.8) * .045;
      genie.rotation.y = Math.sin(frame * .55) * .12;
      genie.scale.setScalar(.88 + reveal * .12);
      bottle.visible = reveal < .95;
      smoke.visible = reveal < 1;
      smoke.rotation.y += .008;
      smoke.position.y = Math.sin(frame * 2) * .08;
      key.intensity = stateRef.current === 'listening' ? 42 : 28;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      alive = false; cancelAnimationFrame(raf); observer.disconnect();
      renderer.dispose(); scene.traverse((obj: any) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m: any) => m.dispose()); });
      renderer.domElement.remove();
    };
  }, []);
  return <div ref={host} className="h-full min-h-[320px] w-full max-w-[560px] mx-auto" aria-label="3D wise assistant emerging from a bottle" />;
}

function speak(text: string, lang: string, onEnd?: () => void) {
  if (!('speechSynthesis' in window) || !text.trim()) { onEnd?.(); return; }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang === 'he' ? 'he-IL' : lang === 'en' ? 'en-US' : 'ka-GE';
  utterance.rate = .96; utterance.pitch = .92;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export function SmartKacunaAgent() {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<'ka' | 'he' | 'en'>('ka');
  const [state, setState] = useState<AgentState>('idle');
  const [text, setText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const recognition = useRef<any>(null);
  const openTimer = useRef<number | null>(null);
  const [supported, setSupported] = useState(false);
  const stateRef = useRef<AgentState>(state);
  const requestController = useRef<AbortController | null>(null);
  stateRef.current = state;
  const copy = COPY[lang];

  useEffect(() => {
    const w = window as any;
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    const stored = localStorage.getItem('smart-kacuna-lang');
    if (stored === 'ka' || stored === 'he' || stored === 'en') setLang(stored);
    return () => {
      if (openTimer.current !== null) window.clearTimeout(openTimer.current);
      recognition.current?.stop?.();
      requestController.current?.abort();
      window.speechSynthesis?.cancel?.();
    };
  }, []);

  const openAgent = () => {
    requestController.current?.abort();
    setOpen(true); setError(''); setAnswer('');
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    // Start speech recognition synchronously from the original button gesture;
    // browsers may reject microphone startup after an animation timeout.
    startListening();
    setState('emerging');
    openTimer.current = window.setTimeout(() => {
      openTimer.current = null;
      setState('listening');
    }, 1150);
  };

  const runNavigation = useCallback((command: string) => {
    const q = command.normalize('NFKC').toLocaleLowerCase();
    const map = [
      { words: ['თორას ai', 'torah ai', 'רב הבינה', 'רב ai', 'בינה מלאכותית'], keys: ['Torah AI', 'AI Rabbi', 'თორას AI'] },
      { words: ['ჩავრუთა', 'chavruta', 'חברותא', 'בית מדרש'], keys: ['Chavruta', 'ჩავრუთა', 'חברותא'] },
      { words: ['კალენდარ', 'calendar', 'לוח שנה', 'יומן'], keys: ['Calendar', 'კალენდარი'] },
      { words: ['ბიბლიოთეკ', 'library', 'ספרייה', 'ספרים'], keys: ['Library', 'ბიბლიოთეკა'] },
      { words: ['დაფა', 'დაფზე', 'dashboard', 'בית', 'לוח בקרה'], keys: ['Dashboard', 'דף הבית', 'დაფა'] },
    ];
    const match = map.find(item => item.words.some(word => q.includes(word)));
    const keys = match?.keys ?? [command.replace(/^(გადამიყვანე|გადადი|გახსენი|פתח|פתחי|עבור|עברי|קח אותי אל|open|go to|navigate to)\s*/i, '').trim()];
    const candidates = Array.from(document.querySelectorAll('button,a,[role="button"]')) as HTMLElement[];
    const target = candidates.find(el => {
      const label = (el.innerText || el.getAttribute('aria-label') || '').toLocaleLowerCase();
      return label && keys.some(key => label.includes(key.toLocaleLowerCase()));
    });
    if (target) { target.click(); return lang === 'he' ? 'מעביר אותך למקטע המבוקש.' : lang === 'en' ? 'Opening the requested section.' : 'გადავდივარ მოთხოვნილ განყოფილებაში.'; }
    return '';
  }, [lang]);

  const ask = useCallback(async (question: string) => {
    const clean = question.trim();
    if (!clean) return;
    setTranscript(clean); setText(''); setAnswer(''); setError(''); setState('thinking');
    const nav = /^(გადამიყვანე|გადადი|გახსენი|פתח|פתחי|עבור|עברי|קח אותי אל|open|go to|navigate to)/i.test(clean);
    if (nav) {
      const result = runNavigation(clean);
      if (result) { setAnswer(result); setState('speaking'); speak(result, lang, () => setState('listening')); return; }
    }
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    let collected = '';
    try {
      const res = await fetch('/api/torah/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ question: clean, lang, scope: 'all', provider: 'auto', history: [], mode: 'qa', studyLevel: 'intermediate' }),
      });
      if (!res.ok) throw new Error('პასუხის მიღება ვერ მოხერხდა (' + res.status + ')');
      const reader = res.body?.getReader();
      if (!reader) throw new Error('პასუხის ნაკადი მიუწვდომელია.');
      const decoder = new TextDecoder(); let buffer = '';
      while (true) {
        const part = await reader.read(); if (part.done) break;
        buffer += decoder.decode(part.value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/); buffer = blocks.pop() || '';
        for (const block of blocks) {
          const line = block.split(/\r?\n/).find(x => x.startsWith('data:'));
          if (!line) continue;
          try {
            const event = JSON.parse(line.slice(5).trim());
            const delta = event.delta || event.text || event.content || event.answer || event.answerKa || '';
            if (typeof delta === 'string' && delta) collected += delta;
            if (event.type === 'done' && typeof event.answer === 'string') collected = event.answer;
            if (event.type === 'error') throw new Error(event.message || 'AI შეცდომა');
          } catch (e) { if (e instanceof Error && e.message !== 'Unexpected end of JSON input') throw e; }
        }
      }
      if (controller.signal.aborted || stateRef.current === 'idle') return;
      if (!collected.trim()) collected = lang === 'he' ? 'התשובה ריקה. אנא נסו לשאול שוב.' : lang === 'en' ? 'The answer was empty. Please ask again.' : 'პასუხი ცარიელია. გთხოვთ, კითხვა კიდევ ერთხელ დამისვათ.';
      setAnswer(collected); setState('speaking');
      speak(collected, lang, () => { if (stateRef.current !== 'idle') setState('listening'); });
    } catch (e: any) {
      if (controller.signal.aborted || e?.name === 'AbortError') return;
      const message = e?.message || (lang === 'he' ? 'אירעה שגיאה.' : lang === 'en' ? 'Something went wrong.' : 'დაფიქსირდა შეცდომა.');
      setError(message); setState('listening');
    } finally {
      if (requestController.current === controller) requestController.current = null;
    }
  }, [lang, runNavigation]);

  const startListening = () => {
    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setError('ამ ბრაუზერში ხმოვანი ამოცნობა მიუწვდომელია. გამოიყენეთ Chrome ან Edge.'); return; }
    recognition.current?.stop?.();
    const rec = new Ctor(); recognition.current = rec;
    rec.lang = lang === 'he' ? 'he-IL' : lang === 'en' ? 'en-US' : 'ka-GE';
    rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      let finalText = ''; let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const part = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalText += part; else interim += part;
      }
      setText(finalText || interim);
      if (finalText.trim()) void ask(finalText);
    };
    rec.onerror = (event: any) => { if (event.error !== 'no-speech') setError('მიკროფონის შეცდომა: ' + event.error); setState('listening'); };
    rec.onend = () => { if (stateRef.current !== 'thinking' && stateRef.current !== 'speaking' && stateRef.current !== 'idle') setState('listening'); };
    try { rec.start(); setError(''); setState('listening'); } catch { setError('მიკროფონი ვერ ჩაირთო.'); }
  };

  useEffect(() => {
    const handleOpenRequest = () => openAgent();
    window.addEventListener('smart-kacuna:open', handleOpenRequest);
    return () => window.removeEventListener('smart-kacuna:open', handleOpenRequest);
  }, []);

  const close = () => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    recognition.current?.stop?.();
    requestController.current?.abort();
    requestController.current = null;
    window.speechSynthesis?.cancel?.();
    setOpen(false);
    setState('idle');
  };
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return <>
    {open && <div className="fixed inset-0 z-[130] flex items-center justify-center overflow-hidden bg-transparent" role="dialog" aria-modal="true" aria-label="ჭკვიანი კაცუნა">
      <div className="h-[min(82vh,760px)] w-full max-w-[560px]">
        <GenieScene state={state}/>
      </div>
      <span className="sr-only" aria-live="polite">{state === 'thinking' ? copy.thinking : state === 'speaking' ? copy.speaking : copy.listen}</span>
    </div>}
  </>;
}
