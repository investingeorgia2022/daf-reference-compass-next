import React, { useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { hasBrowserSupabaseConfig } from './supabaseAuthSafe';
import type { TorahAiStrings } from './torahAiI18n';

interface TorahAuthModalProps {
  open: boolean;
  strings: TorahAiStrings;
  isRtl: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const TorahAuthModal: React.FC<TorahAuthModalProps> = ({
  open,
  strings,
  isRtl,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) return;
    if (!hasBrowserSupabaseConfig()) {
      setError('Authentication is unavailable until Supabase is configured.');
      return;
    }
    setBusy(true);
    try {
      const res =
        mode === 'signin'
          ? await supabase.auth.signInWithPassword({ email: cleanEmail, password })
          : await supabase.auth.signUp({ email: cleanEmail, password });
      if (res.error) {
        setError(res.error.message);
      } else {
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleMagicLink = async () => {
    setError(null);
    setMessage(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError(strings.emailPlaceholder);
      return;
    }
    if (!hasBrowserSupabaseConfig()) {
      setError('Authentication is unavailable until Supabase is configured.');
      return;
    }
    setBusy(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
      });
      if (otpErr) setError(otpErr.message);
      else setMessage(strings.magicLinkSent);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[190] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      data-testid="torah-auth-modal"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">{strings.signInPromptTitle}</h3>
            <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
              {strings.signInPromptBody}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={strings.close}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <div>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={strings.emailPlaceholder}
              autoComplete="email"
              className="w-full min-h-[44px] rounded-lg border border-input bg-background px-3 text-[16px] sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={strings.passwordPlaceholder}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              className="w-full min-h-[44px] rounded-lg border border-input bg-background px-3 text-[16px] sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {error && (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="text-xs text-foreground/85" role="status">
              {message}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {mode === 'signin' ? strings.signIn : strings.signUp}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleMagicLink}
              className="w-full min-h-[44px] rounded-lg border border-border bg-transparent px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              {strings.sendMagicLink}
            </button>
          </div>
        </form>

        <div className="mt-4 border-t border-border pt-3 text-center">
          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
              setError(null);
              setMessage(null);
            }}
            className="text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {mode === 'signin' ? strings.signUp : strings.signIn}
          </button>
        </div>
      </div>
    </div>
  );
};
