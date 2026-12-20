// @ts-nocheck
import React, { useEffect, useState } from 'react';
import { KeyRound, Check, Loader2, Eye, EyeOff, Trash2 } from 'lucide-react';
import {
  BYOK_HEADER_NAME,
  GEMINI_MODEL_CHOICES,
  clearByokKey,
  loadGeminiSettings,
  saveGeminiSettings,
  DEFAULT_GEMINI,
} from '../utils/geminiSettings';
import { SearchableSelect } from './SearchableSelect';
import { OpenAiSettingsSection } from './OpenAiSettingsSection';

export const GeminiSettingsSection: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [s, setS] = useState(DEFAULT_GEMINI);
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saved' | 'cleared' | 'testing' | 'ok' | 'fail'>('idle');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => setS(loadGeminiSettings()), []);

  const update = (patch) => {
    const next = { ...s, ...patch };
    setS(next);
    saveGeminiSettings(next);
    setStatus('saved');
    setStatusMessage('');
  };

  const handleClearKey = () => {
    clearByokKey();
    setS((prev) => ({ ...prev, apiKey: '', byokEnabled: false }));
    setShow(false);
    setStatus('cleared');
    setStatusMessage('');
  };

  const test = async () => {
    const trimmed = s.apiKey.trim();
    if (!trimmed) return;
    if (!s.byokEnabled) {
      const enabled = { ...s, apiKey: trimmed, byokEnabled: true };
      setS(enabled);
      saveGeminiSettings(enabled);
    }
    setStatus('testing');
    setStatusMessage('');
    try {
      const r = await fetch('/api/talmud/tts', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [BYOK_HEADER_NAME]: trimmed,
        },
        body: JSON.stringify({ text: 'შალომ! გასაღები მუშაობს.' }),
      });
      if (!r.ok) {
        let msg = 'გასაღები ვერ შემოწმდა';
        if (r.status === 401) msg = 'თქვენი Gemini API გასაღები უარყოფილია (401)';
        else if (r.status === 403) msg = 'წვდომა აკრძალულია ამ გასაღებისთვის (403)';
        else if (r.status === 429) msg = 'თქვენი გასაღების კვოტა ამოიწურა (429)';
        else if (r.status === 424 || r.status === 502) msg = 'ხმოვანი ტესტი დროებით მიუწვდომელია — შეამოწმეთ გასაღების უფლებები';
        else if (r.status === 503) msg = 'BYOK გამორთულია სერვერზე ან გასაღები ვერ მოიძებნა (503)';
        setStatusMessage(msg);
        setStatus('fail');
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      new Audio(url).play().catch(() => {});
      setStatus('ok');
    } catch {
      setStatusMessage('გასაღები ვერ შემოწმდა');
      setStatus('fail');
    }
  };

  const hasKey = Boolean(s.apiKey.trim());
  const field = `w-full h-9 px-3 rounded-xl border text-xs font-semibold ${isDark ? 'bg-black/30 border-white/15 text-amber-50' : 'bg-white border-stone-300 text-stone-900'}`;
  const modelOptions = [
    { value: 'auto', label: 'ჭკვიანი ავტო-განაწილება (რეკომენდებული)', badgeHe: 'AUTO' },
    ...GEMINI_MODEL_CHOICES.map((m) => ({ value: m.id, label: m.label })),
  ];

  return (
    <div className="space-y-3 w-full">
    <div className={`p-4 rounded-2xl border space-y-3 w-full ${isDark ? 'bg-white/5 border-white/10' : 'bg-white/70 border-stone-200'}`}>
      <div className="flex items-center gap-2 text-sm font-black"><KeyRound className="w-4 h-4 text-amber-500" /> Gemini API Key (არასავალდებულო BYOK)</div>
      <p className="text-[11px] opacity-75 leading-snug">
        გასაღები ინახება მხოლოდ ამ ტაბის სესიაში (sessionStorage / მეხსიერება) და არასოდეს იწერება localStorage-ში ან URL-ში. იგზავნება მხოლოდ მაშინ, როცა BYOK ჩართულია და სერვერზეც დაშვებულია.
      </p>
      <label className="flex items-center gap-2 text-[11.5px] font-bold cursor-pointer select-none">
        <input
          type="checkbox"
          checked={Boolean(s.byokEnabled)}
          onChange={(e) => update({ byokEnabled: e.target.checked })}
          className="rounded accent-amber-500"
        />
        გამოვიყენო ჩემი Gemini API გასაღები (BYOK)
      </label>
      <div className="flex gap-2">
        <input
          type={show ? 'text' : 'password'}
          data-testid="gemini-byok-key-input"
          value={s.apiKey}
          placeholder="AIza..."
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            const nextVal = e.target.value;
            const autoEnable = nextVal.trim().length > 0 && !s.apiKey.trim();
            update({ apiKey: nextVal, ...(autoEnable ? { byokEnabled: true } : {}) });
          }}
          className={field}
        />
        <button type="button" onClick={() => setShow((v) => !v)} className="px-2 rounded-xl border border-stone-300/50" aria-label="ჩვენება">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
        <button
          type="button"
          disabled={!hasKey && !s.byokEnabled}
          onClick={handleClearKey}
          className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap disabled:opacity-40 ${isDark ? 'border-red-400/35 text-red-300 hover:bg-red-500/15' : 'border-red-300 text-red-700 hover:bg-red-50'}`}
          aria-label="Clear Key"
        >
          <Trash2 className="w-3.5 h-3.5" /> Clear Key
        </button>
      </div>
      <SearchableSelect
        label="მოდელის არჩევა"
        ariaLabel="მოდელის არჩევა"
        variant="crystal"
        compact
        isDark={isDark}
        options={modelOptions}
        value={s.mode === 'auto' ? 'auto' : s.fixedModel}
        onChange={(nextVal) =>
          nextVal === 'auto'
            ? update({ mode: 'auto' })
            : update({ mode: 'fixed', fixedModel: nextVal })
        }
        searchPlaceholder="მოდელის ძიება..."
      />
      {s.mode === 'auto' && (
        <p className="text-[10.5px] opacity-70 leading-snug">სიტყვის განმარტება → Flash-Lite · ასისტენტი/თარგმანი → Flash · წყაროები → Pro · ჰალახა/მიშნა → კომპლექსური მოდელი. შეფერხებისას ავტომატურად Flash-ზე გადადის.</p>
      )}
      <label className="block text-[11px] font-bold">კომპლექსური ამოცანების მოდელი (არასავალდებულო, მაგ. Argon-ის ზუსტი სახელი)</label>
      <input value={s.complexModel} placeholder="gemini-pro-latest" onChange={(e) => update({ complexModel: e.target.value })} className={field} />
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          data-testid="gemini-byok-test-btn"
          disabled={!hasKey || status === 'testing'}
          onClick={test}
          className="h-8 px-3 rounded-xl bg-amber-500 text-stone-950 text-xs font-black disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
        >
          {status === 'testing' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null} ტესტი
        </button>
        <span className="text-[11px] font-bold">
          {status === 'saved' && <span className="inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" />შენახულია (სესია)</span>}
          {status === 'cleared' && 'გასაღები წაიშალა'}
          {status === 'ok' && '✓ გასაღები მუშაობს'}
          {status === 'fail' && `✗ ${statusMessage || 'გასაღები ვერ შემოწმდა'}`}
        </span>
      </div>
    </div>
    <OpenAiSettingsSection isDark={isDark} />
    </div>
  );
};
