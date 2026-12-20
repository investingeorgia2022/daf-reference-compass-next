// @ts-nocheck
import React, { useEffect, useState } from 'react';
import { KeyRound, Check, Loader2, Eye, EyeOff, Trash2 } from 'lucide-react';
import {
  DEFAULT_OPENAI,
  OPENAI_BYOK_HEADER_NAME,
  OPENAI_MODEL_CHOICES,
  OPENAI_MODEL_HEADER_NAME,
  clearOpenAiByokKey,
  loadOpenAiSettings,
  saveOpenAiSettings,
} from '../utils/openaiSettings';
import { SearchableSelect } from './SearchableSelect';

export const OpenAiSettingsSection: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [s, setS] = useState(DEFAULT_OPENAI);
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saved' | 'cleared' | 'testing' | 'ok' | 'fail'>('idle');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => setS(loadOpenAiSettings()), []);

  const update = (patch) => {
    const next = { ...s, ...patch };
    setS(next);
    saveOpenAiSettings(next);
    setStatus('saved');
    setStatusMessage('');
  };

  const handleClearKey = () => {
    clearOpenAiByokKey();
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
      saveOpenAiSettings(enabled);
    }
    setStatus('testing');
    setStatusMessage('');
    try {
      const r = await fetch('/api/talmud/openai-ask', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [OPENAI_BYOK_HEADER_NAME]: trimmed,
          [OPENAI_MODEL_HEADER_NAME]: s.model || DEFAULT_OPENAI.model,
        },
        body: JSON.stringify({ test: true, model: s.model || DEFAULT_OPENAI.model }),
      });
      if (!r.ok) {
        let code = '';
        let detail = '';
        try {
          const payload = await r.json();
          code = typeof payload?.code === 'string' ? payload.code : typeof payload?.error === 'string' ? payload.error : '';
          detail =
            typeof payload?.message === 'string'
              ? payload.message
                  .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[დამალული]')
                  .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [დამალული]')
                  .trim()
                  .slice(0, 180)
              : '';
        } catch {
          code = '';
          detail = '';
        }

        let msg = 'გასაღები ვერ შემოწმდა';
        if (code === 'byok_disabled' || r.status === 503) {
          msg = 'BYOK სერვერზე გამორთულია (ALLOW_BYOK=false)';
        } else if (code === 'missing_openai_key') {
          msg = 'OpenAI API გასაღები არ გაიგზავნა ან ცარიელია';
        } else if (code === 'forbidden_origin') {
          msg = 'ამ დომენიდან BYOK მოთხოვნა დაბლოკილია (403)';
        } else if (code === 'byok_invalid_key' || r.status === 401) {
          msg = 'OpenAI-მ უარყო გასაღები — შეამოწმეთ ან შექმენით ახალი sk-... გასაღები (401)';
        } else if (code === 'byok_forbidden' || r.status === 403) {
          msg = 'ამ გასაღებს არჩეულ მოდელზე წვდომა არ აქვს (403)';
        } else if (code === 'model_not_found' || r.status === 404) {
          msg = 'არჩეული OpenAI მოდელი ამ გასაღებისთვის მიუწვდომელია (404)';
        } else if (code === 'byok_quota_exceeded' || r.status === 429) {
          msg = 'თქვენი OpenAI ანგარიშის ბალანსი ან კვოტა ამოიწურა (429)';
        } else if (detail) {
          msg = `${msg} (${r.status}): ${detail}`;
        }
        if (
          detail &&
          (code === 'byok_invalid_key' ||
            code === 'byok_forbidden' ||
            code === 'model_not_found' ||
            code === 'byok_quota_exceeded')
        ) {
          msg = `${msg} — ${detail}`;
        }
        setStatusMessage(msg);
        setStatus('fail');
        return;
      }
      setStatus('ok');
    } catch {
      setStatusMessage('გასაღები ვერ შემოწმდა');
      setStatus('fail');
    }
  };

  const hasKey = Boolean(s.apiKey.trim());
  const field = `w-full h-9 px-3 rounded-xl border text-xs font-semibold ${isDark ? 'bg-black/30 border-white/15 text-amber-50' : 'bg-white border-stone-300 text-stone-900'}`;
  const modelOptions = OPENAI_MODEL_CHOICES.map((m) => ({
    value: m.id,
    label: m.label,
    badgeHe: 'GPT',
  }));

  return (
    <div className={`p-4 rounded-2xl border space-y-3 w-full ${isDark ? 'bg-white/5 border-white/10' : 'bg-white/70 border-stone-200'}`}>
      <div className="flex items-center gap-2 text-sm font-black">
        <KeyRound className="w-4 h-4 text-emerald-400" />
        ChatGPT / OpenAI API Key (არასავალდებულო BYOK)
      </div>
      <p className="text-[11px] opacity-75 leading-snug">
        გასაღები ინახება მხოლოდ ამ ტაბის სესიაში (sessionStorage / მეხსიერება) და არასოდეს იწერება localStorage-ში ან URL-ში. გამოიყენება ხავრუთას <strong>ტექსტური კითხვებისა და ღრმა ჰალახური გადამოწმებისთვის</strong> (ცოცხალი Sefaria ძიებით). ცოცხალი ხმოვანი/ვიდეო დიალოგი მუშაობს Gemini Live-ზე. ჩვეულებრივი ChatGPT Plus გამოწერა API გასაღებს არ მოიცავს — საჭიროა OpenAI Platform-ის <code>sk-...</code> გასაღები.
      </p>
      <label className="flex items-center gap-2 text-[11.5px] font-bold cursor-pointer select-none">
        <input
          type="checkbox"
          data-testid="openai-byok-enabled-checkbox"
          checked={Boolean(s.byokEnabled)}
          onChange={(e) => update({ byokEnabled: e.target.checked })}
          className="rounded accent-emerald-500"
        />
        გამოვიყენო ჩემი OpenAI / ChatGPT API გასაღები (BYOK)
      </label>
      <div className="flex gap-2">
        <input
          type={show ? 'text' : 'password'}
          data-testid="openai-byok-key-input"
          value={s.apiKey}
          placeholder="sk-..."
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            const nextVal = e.target.value;
            const autoEnable = nextVal.trim().length > 0 && !s.apiKey.trim();
            update({ apiKey: nextVal, ...(autoEnable ? { byokEnabled: true } : {}) });
          }}
          className={field}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="px-2 rounded-xl border border-stone-300/50"
          aria-label="OpenAI გასაღების ჩვენება"
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
        <button
          type="button"
          disabled={!hasKey && !s.byokEnabled}
          onClick={handleClearKey}
          className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap disabled:opacity-40 ${isDark ? 'border-red-400/35 text-red-300 hover:bg-red-500/15' : 'border-red-300 text-red-700 hover:bg-red-50'}`}
          aria-label="Clear OpenAI Key"
        >
          <Trash2 className="w-3.5 h-3.5" /> გასუფთავება
        </button>
      </div>
      <SearchableSelect
        label="OpenAI მოდელის არჩევა"
        ariaLabel="OpenAI მოდელის არჩევა"
        variant="crystal"
        compact
        isDark={isDark}
        options={modelOptions}
        value={s.model || DEFAULT_OPENAI.model}
        onChange={(nextVal) => update({ model: nextVal })}
        searchPlaceholder="მოდელის ძიება..."
      />
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          data-testid="openai-byok-test-btn"
          disabled={!hasKey || status === 'testing'}
          onClick={test}
          className="h-8 px-3 rounded-xl bg-emerald-500 text-stone-950 text-xs font-black disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
        >
          {status === 'testing' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          ტესტი
        </button>
        <span className="text-[11px] font-bold">
          {status === 'saved' && (
            <span className="inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              შენახულია (სესია)
            </span>
          )}
          {status === 'cleared' && 'OpenAI გასაღები წაიშალა'}
          {status === 'ok' && '✓ OpenAI გასაღები მუშაობს'}
          {status === 'fail' && `✗ ${statusMessage || 'გასაღები ვერ შემოწმდა'}`}
        </span>
      </div>
    </div>
  );
};
