import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  Loader2,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { TorahAiLang, TorahStudyLevel, TorahTopicScope } from './torahAiTypes';
import { TORAH_STUDY_LEVELS, TORAH_TOPIC_SCOPES } from './torahAiTypes';
import { getTorahAiStrings } from './torahAiI18n';
import type {
  TorahSubscriptionRecord,
  TorahUsageCounterSummary,
  TorahUserPreferences,
} from './torahPlatformTypes';

export interface TorahAccountPanelProps {
  lang: TorahAiLang;
  userEmail: string | null;
  accessToken: string | null;
  currentLevel: TorahStudyLevel;
  currentScope: TorahTopicScope;
  onUpdatePreferences: (prefs: { uiLang: TorahAiLang; studyLevel: TorahStudyLevel; defaultScope: TorahTopicScope }) => void;
  onDataDeleted: () => void;
  onSignIn: () => void;
  onClose: () => void;
}

const TXT = {
  ka: {
    title: 'ანგარიში, გამოწერა და კონფიდენციალურობა',
    subtitle: 'პროფილის პარამეტრები, რეალური გამოყენების კვოტები და მონაცემთა მართვა',
    guestMsg: 'გთხოვთ შეხვიდეთ ანგარიშში პარამეტრების, კვოტებისა და მონაცემთა ექსპორტის სანახავად.',
    signIn: 'შესვლა',
    planLabel: 'მიმდინარე პაკეტი',
    paymentsNote: 'ონლაინ გადახდების სერვისი ჯერ არ არის მიერთებული — პაკეტები იმართება სერვერის მხარეს.',
    usageTitle: 'გამოყენების კვოტები',
    daily: 'დღიური კითხვები',
    monthly: 'თვიური კითხვები',
    prefsTitle: 'სწავლის პარამეტრები',
    savePrefs: 'პარამეტრების შენახვა',
    saved: 'შენახულია',
    deleted: 'მონაცემები წაიშალა.',
    close: 'დახურვა',
    authenticatedFallback: 'ავტორიზებული მომხმარებელი',
    plans: {
      free: 'უფასო',
      plus: 'პლუსი',
      pro: 'პრო',
      scholar: 'მკვლევარი',
    } as Record<string, string>,
    enforcementScopes: {
      user: 'მომხმარებლის კვოტა',
      global: 'საერთო კვოტა',
      guest: 'სტუმრის კვოტა',
    } as Record<string, string>,
    exportBtn: 'მონაცემების ექსპორტი (JSON)',
    deleteBtn: 'ჩემი სასწავლო მონაცემების წაშლა',
    deleteConfirm: 'დასადასტურებლად ჩაწერეთ: DELETE_MY_DATA',
    privacyTitle: 'კონფიდენციალურობა და პირობები',
    privacyBody:
      'AI რაბის პასუხები სასწავლო ხასიათისაა და არ წარმოადგენს სავალდებულო ჰალახურ გადაწყვეტილებას. გასაღებები არ ინახება ბრაუზერში და მონაცემებზე წვდომა დაცულია მომხმარებლის მფლობელობის წესებით.',
  },
  he: {
    title: 'חשבון, מנוי ופרטיות',
    subtitle: 'העדפות לימוד, מכסות שימוש אמיתיות וניהול מידע אישי',
    guestMsg: 'יש להתחבר כדי לצפות בהעדפות, מכסות וייצוא מידע אישי.',
    signIn: 'התחברות',
    planLabel: 'מסלול נוכחי',
    paymentsNote: 'שער תשלומים אינו מחובר כעת — זכאות למסלולים נאכפת בצד השרת בלבד.',
    usageTitle: 'מכסות שימוש',
    daily: 'שאלות יומיות',
    monthly: 'שאלות חודשיות',
    prefsTitle: 'העדפות לימוד',
    savePrefs: 'שמירת העדפות',
    saved: 'נשמר',
    deleted: 'הנתונים נמחקו.',
    close: 'סגירה',
    authenticatedFallback: 'משתמש מחובר',
    plans: {
      free: 'חינמי',
      plus: 'פלוס',
      pro: 'פרו',
      scholar: 'חוקר',
    } as Record<string, string>,
    enforcementScopes: {
      user: 'מכסת משתמש',
      global: 'מכסה כללית',
      guest: 'מכסת אורח',
    } as Record<string, string>,
    exportBtn: 'ייצוא הנתונים שלי (JSON)',
    deleteBtn: 'מחיקת נתוני הלימוד שלי',
    deleteConfirm: 'לאישור הקלידו: DELETE_MY_DATA',
    privacyTitle: 'פרטיות ותנאי שימוש',
    privacyBody:
      'תשובות הרב ה-AI נועדו ללימוד בלבד ואינן פסק הלכה מחייב. מפתחות אינם נחשפים לדפדפן וכל הנתונים מוגנים בהרשאות בעלות המשתמש.',
  },
  en: {
    title: 'Account, Subscription & Privacy',
    subtitle: 'Learning preferences, live usage quotas, and personal data controls',
    guestMsg: 'Sign in to view your preferences, usage quotas, and data export controls.',
    signIn: 'Sign in',
    planLabel: 'Active Plan',
    paymentsNote: 'Payment billing provider is not connected yet — entitlements are enforced server-side only.',
    usageTitle: 'Usage Quotas',
    daily: 'Daily Questions',
    monthly: 'Monthly Questions',
    prefsTitle: 'Learning Preferences',
    savePrefs: 'Save Preferences',
    saved: 'Saved',
    deleted: 'Deleted.',
    close: 'Close',
    authenticatedFallback: 'Authenticated',
    plans: {
      free: 'Free',
      plus: 'Plus',
      pro: 'Pro',
      scholar: 'Scholar',
    } as Record<string, string>,
    enforcementScopes: {
      user: 'Per-user quota',
      global: 'Global quota',
      guest: 'Guest quota',
    } as Record<string, string>,
    exportBtn: 'Export My Data (JSON)',
    deleteBtn: 'Delete My Learning Data',
    deleteConfirm: 'Type DELETE_MY_DATA to confirm',
    privacyTitle: 'Privacy & Terms',
    privacyBody:
      'AI Rabbi responses are educational study aids and never binding halachic rulings. API keys remain server-side and all user records are protected by per-user RLS ownership policies.',
  },
} as const;

export const TorahAccountPanel: React.FC<TorahAccountPanelProps> = ({
  lang,
  userEmail,
  accessToken,
  currentLevel,
  currentScope,
  onUpdatePreferences,
  onDataDeleted,
  onSignIn,
  onClose,
}) => {
  const s = TXT[lang];
  const i18n = getTorahAiStrings(lang);
  const [loading, setLoading] = useState(false);
  const [subscription, setSubscription] = useState<TorahSubscriptionRecord | null>(null);
  const [usage, setUsage] = useState<TorahUsageCounterSummary | null>(null);
  const [uiLang, setUiLang] = useState<TorahAiLang>(lang);
  const [studyLevel, setStudyLevel] = useState<TorahStudyLevel>(currentLevel);
  const [defaultScope, setDefaultScope] = useState<TorahTopicScope>(currentScope);
  const [deleteText, setDeleteText] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/torah/sessions?include=account', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        subscription?: TorahSubscriptionRecord;
        usage?: TorahUsageCounterSummary;
        preferences?: TorahUserPreferences | null;
      };
      setSubscription(data.subscription ?? null);
      setUsage(data.usage ?? null);
      if (data.preferences) {
        setUiLang(data.preferences.uiLang);
        setStudyLevel(data.preferences.studyLevel);
        setDefaultScope(data.preferences.defaultScope);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const handleSavePrefs = async () => {
    if (!accessToken) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      await fetch('/api/torah/sessions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'update_preferences',
          uiLang,
          studyLevel,
          defaultScope,
        }),
      });
      onUpdatePreferences({ uiLang, studyLevel, defaultScope });
      setStatusMsg(s.saved);
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/torah/sessions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: 'export_user_data' }),
      });
      if (!res.ok) return;
      const payload = await res.text();
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `torah-ai-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAll = async () => {
    if (!accessToken || deleteText.trim() !== 'DELETE_MY_DATA') return;
    setLoading(true);
    try {
      const res = await fetch('/api/torah/sessions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action: 'delete_user_data', confirm: 'DELETE_MY_DATA' }),
      });
      if (res.ok) {
        setDeleteText('');
        onDataDeleted();
        setStatusMsg(s.deleted);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="torah-account-panel"
      className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6 text-[#F6EFE0]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-[#C69E4B]/24 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-serif font-semibold text-[#FFF6DC]">{s.title}</h2>
          <p className="mt-1 text-xs sm:text-sm text-[#B7B0A1]">{s.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={s.close}
          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-[#C69E4B]/25 bg-[#151923] text-[#E4CFA3] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {!accessToken ? (
        <div className="rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-6 text-center space-y-3">
          <p className="text-xs sm:text-sm text-[#B7B0A1]">{s.guestMsg}</p>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex min-h-[38px] items-center rounded-full bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-5 text-xs font-semibold text-[#0B0D12] cursor-pointer"
          >
            {s.signIn}
          </button>
        </div>
      ) : (
        <>
          {statusMsg && (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              {statusMsg}
            </p>
          )}

          {/* Profile & Subscription Status */}
          <div className="rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#E4CFA3]">
                <UserCheck className="h-3.5 w-3.5 text-[#C69E4B]" />
                {userEmail || s.authenticatedFallback}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#DFC27C]/45 bg-[#C69E4B]/18 px-3 py-0.5 font-semibold text-[#FFF6DC]">
                <CreditCard className="h-3 w-3" />
                {s.planLabel}:{' '}
                {s.plans[subscription?.entitlements.plan ?? 'free'] ??
                  subscription?.entitlements.plan ??
                  s.plans.free}
              </span>
            </div>
            {!subscription?.paymentsConfigured && (
              <p className="text-[11px] text-[#B7B0A1]">{s.paymentsNote}</p>
            )}
          </div>

          {/* Real Usage Counters */}
          {usage && (
            <div className="rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#E4CFA3]">{s.usageTitle}</span>
                <span className="text-[10.5px] text-[#B7B0A1]">
                  {s.enforcementScopes[usage.enforcementScope] ?? usage.enforcementScope}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between tabular-nums text-[#F6EFE0]">
                    <span>{s.daily}</span>
                    <span>
                      {usage.dailyQuestions} / {usage.limits.dailyQuestions}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-[#1C2230] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#C69E4B] to-[#DFC27C]"
                      style={{
                        width: `${Math.min(100, (usage.dailyQuestions / Math.max(1, usage.limits.dailyQuestions)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between tabular-nums text-[#F6EFE0]">
                    <span>{s.monthly}</span>
                    <span>
                      {usage.monthlyQuestions} / {usage.limits.monthlyQuestions}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-[#1C2230] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#C69E4B] to-[#DFC27C]"
                      style={{
                        width: `${Math.min(100, (usage.monthlyQuestions / Math.max(1, usage.limits.monthlyQuestions)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Learning Preferences */}
          <div className="rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4 space-y-3 text-xs">
            <p className="font-semibold text-[#E4CFA3]">{s.prefsTitle}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={uiLang}
                onChange={(e) => setUiLang(e.target.value as TorahAiLang)}
                className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
              >
                <option value="ka">ქართული</option>
                <option value="he">עברית</option>
                <option value="en">English</option>
              </select>
              <select
                value={studyLevel}
                onChange={(e) => setStudyLevel(e.target.value as TorahStudyLevel)}
                className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
              >
                {TORAH_STUDY_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {i18n.levelLabels[l]}
                  </option>
                ))}
              </select>
              <select
                value={defaultScope}
                onChange={(e) => setDefaultScope(e.target.value as TorahTopicScope)}
                className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
              >
                {TORAH_TOPIC_SCOPES.map((sc) => (
                  <option key={sc} value={sc}>
                    {i18n.scopes[sc]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSavePrefs()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-4 font-semibold text-[#0B0D12] cursor-pointer"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>{s.savePrefs}</span>
            </button>
          </div>

          {/* Data Export & Delete */}
          <div className="rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4 space-y-3 text-xs">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleExport()}
              data-testid="account-export-btn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C69E4B]/40 bg-[#151923] px-4 font-medium text-[#E4CFA3] hover:border-[#DFC27C] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{s.exportBtn}</span>
            </button>
            <div className="border-t border-[#C69E4B]/18 pt-3 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                placeholder={s.deleteConfirm}
                className="h-9 flex-1 min-w-[200px] rounded-full border border-rose-500/35 bg-[#0B0E14] px-3 text-xs text-[#F6EFE0]"
              />
              <button
                type="button"
                disabled={loading || deleteText.trim() !== 'DELETE_MY_DATA'}
                onClick={() => void handleDeleteAll()}
                data-testid="account-delete-btn"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-rose-500/45 bg-rose-500/15 px-4 font-semibold text-rose-200 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{s.deleteBtn}</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Privacy & Terms summary */}
      <footer className="rounded-2xl border border-[#C69E4B]/18 bg-[#0B0E14] p-4 text-xs text-[#B7B0A1] space-y-1">
        <p className="inline-flex items-center gap-1.5 font-semibold text-[#E4CFA3]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#C69E4B]" />
          <span>{s.privacyTitle}</span>
        </p>
        <p className="leading-relaxed">{s.privacyBody}</p>
      </footer>
    </div>
  );
};
