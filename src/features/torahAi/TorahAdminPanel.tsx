import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  FileText,
  Loader2,
  RefreshCw,
  Save,
  Shield,
  Sliders,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { TorahAdminDiagnosticsModal } from './TorahAdminDiagnosticsModal';
import type { TorahAiLang } from './torahAiTypes';
import type {
  TorahAdminAuditEntry,
  TorahAdminDashboardStats,
  TorahAdminDiagnosticKey,
  TorahAdminQueryStatus,
  TorahContentKind,
  TorahContentVerificationStatus,
  TorahCuratedContentItem,
  TorahPlanTier,
  TorahPlatformSettings,
  TorahQuotaExhaustionAction,
} from './torahPlatformTypes';

export interface TorahAdminPanelProps {
  lang: TorahAiLang;
  accessToken: string | null;
  onClose: () => void;
}

const LABELS = {
  ka: {
    title: 'ადმინისტრირების პანელი',
    subtitle: 'რეალური სტატისტიკა, AI პროვაიდერები, კვოტები და გადამოწმებული კონტენტი',
    tabs: { overview: 'მიმოხილვა', providers: 'პროვაიდერები', quotas: 'კვოტები', content: 'კონტენტი', audit: 'აუდიტი' },
    diagnosticsBtn: 'დიაგნოსტიკა',
    refresh: 'განახლება',
    save: 'შენახვა',
    saved: 'შენახულია',
    loading: 'იტვირთება...',
    accessDenied: 'ადმინისტრატორის უფლება საჭიროა.',
    adminKeyPlaceholder: 'არასავალდებულო ადმინ-გასაღები (თუ Supabase როლი არ გაქვთ)',
    adminKeyApply: 'შესვლა გასაღებით',
    noDataNotice: 'მონაცემი მიუწვდომელია (საჭიროა Supabase კონფიგურაცია / Stage 6 მიგრაცია).',
    isolateNotice: 'შენიშვნა: მიმდინარე კვოტების აღრიცხვა მუშაობს isolate მეხსიერებაში — სრული გლობალური ლიმიტებისთვის მიაერთეთ Supabase.',
    metrics: {
      users: 'რეგისტრირებული მომხმარებლები',
      active: 'აქტიური (24სთ)',
      guests: 'სტუმრის მოთხოვნები (24სთ)',
      ai: 'AI მოთხოვნები (24სთ)',
      teacher: 'მასწავლებლის გაკვეთილები',
      daily: '2 ჰალახა',
      deep: 'სიღრმისეული სწავლა',
      blocked: 'კვოტით შეჩერებული',
      learning: 'სწავლის მოვლენები',
      rooms: 'აქტიური ხავრუთას ოთახები',
      discussions: 'შენახული დისკუსიები',
      tokens: 'ტოკენები (შემავალი / გამავალი)',
    },
    health: {
      supabase: 'Supabase',
      serviceRole: 'Service Role',
      livekit: 'LiveKit',
      payments: 'გადახდები',
      configured: 'დაკონფიგურირებულია',
      missing: 'აკლია',
    },
    defaultProvider: 'ძირითადი პროვაიდერი',
    fallbackProvider: 'სარეზერვო პროვაიდერი',
    timeoutMs: 'ტაიმაუტი (ms)',
    maxRetries: 'განმეორებები',
    exhaustion: 'კვოტის ამოწურვისას',
    noKeysNotice: 'API გასაღებები ინახება მხოლოდ სერვერის გარემოში და არასოდეს იგზავნება ბრაუზერში.',
    contentTitle: 'კურირებული სასწავლო კონტენტი',
    contentGuard: 'სტატუსი „გადამოწმებულია“ ითხოვს მინიმუმ ერთ კანონიკურ წყაროს და აშკარა დადასტურებას.',
    confirmVerify: 'ვადასტურებ წყაროების გადამოწმებას',
    addContent: 'კონტენტის შენახვა',
    emptyAudit: 'აუდიტის ჩანაწერები ჯერ არ არის.',
    diagnosticsTitle: 'მონაცემთა წყაროების დიაგნოსტიკა',
    rowsLabel: 'ჩანაწერი',
    sources: {
      usageEvents: 'გამოყენების მოვლენები',
      auditLog: 'აუდიტის ჟურნალი',
      studyEvents: 'სწავლის მოვლენები',
      chavrutaDiscussions: 'შენახული დისკუსიები',
      chavrutaRooms: 'ხავრუთას ოთახები',
    },
    statuses: {
      ok: 'ჩაიტვირთა',
      empty: 'ცარიელია (0)',
      missing_table: 'ცხრილი აკლია',
      permission_error: 'უფლების შეცდომა',
      not_configured: 'არ არის გამართული',
      temporary_error: 'დროებითი შეცდომა',
    },
    banners: {
      missing_table: 'შემდეგი მონაცემთა წყაროების ცხრილები აკლია (საჭიროა შესაბამისი მიგრაცია):',
      permission_error: 'ზოგიერთ წყაროზე წვდომა შეიზღუდა უფლების ან ავტორიზაციის შეცდომის გამო:',
      not_configured: 'Supabase Service Role არ არის დაკონფიგურირებული — მონაცემთა ბაზის სტატისტიკა დროებით მიუწვდომელია.',
      temporary_error: 'მონაცემთა ბაზასთან დროებითი შეცდომა მოხდა შემდეგ წყაროებზე — სცადეთ განახლება:',
      all_empty: 'მონაცემთა ბაზა დაკავშირებულია. ზოგიერთი ცხრილი ამჟამად ცარიელია (0 ჩანაწერი).',
    },
    auditStates: {
      ok: 'აუდიტის ჩანაწერები ჩატვირთულია.',
      empty: 'აუდიტის ჩანაწერები ჯერ არ არის (0).',
      missing_table: 'აუდიტის ცხრილი ჯერ არ არის შექმნილი (საჭიროა შესაბამისი მიგრაცია).',
      permission_error: 'აუდიტის ჟურნალზე წვდომა აკრძალულია უფლების ან ავტორიზაციის შეცდომის გამო.',
      not_configured: 'აუდიტის ჟურნალი მიუწვდომელია — Supabase Service Role არ არის დაკონფიგურირებული.',
      temporary_error: 'აუდიტის ჟურნალის ჩატვირთვა დროებით ვერ მოხერხდა. სცადეთ განახლება.',
    },
  },
  he: {
    title: 'לוח ניהול',
    subtitle: 'נתונים אמיתיים, ספקי AI, מכסות ותוכן מאומת',
    tabs: { overview: 'סקירה', providers: 'ספקים', quotas: 'מכסות', content: 'תוכן', audit: 'ביקורת' },
    diagnosticsBtn: 'אבחון',
    refresh: 'רענון',
    save: 'שמירה',
    saved: 'נשמר',
    loading: 'טוען...',
    accessDenied: 'נדרשת הרשאת מנהל.',
    adminKeyPlaceholder: 'מפתח מנהל אופציונלי',
    adminKeyApply: 'כניסה עם מפתח',
    noDataNotice: 'חלק מנתוני בסיס הנתונים אינם זמינים.',
    isolateNotice: 'הערה: מגבלות מקומיות פועלות בזיכרון isolate בלבד. לאכיפה גלובלית חברו את Supabase.',
    metrics: {
      users: 'משתמשים רשומים',
      active: 'פעילים (24 שעות)',
      guests: 'בקשות אורח (24 שעות)',
      ai: 'בקשות AI (24 שעות)',
      teacher: 'שיעורי מורה',
      daily: '2 הלכות',
      deep: 'לימוד מעמיק',
      blocked: 'נחסמו ממכסה',
      learning: 'אירועי לימוד',
      rooms: 'חדרי חברותא',
      discussions: 'דיונים שמורים',
      tokens: 'טוקנים (קלט / פלט)',
    },
    health: {
      supabase: 'Supabase',
      serviceRole: 'Service Role',
      livekit: 'LiveKit',
      payments: 'תשלומים',
      configured: 'מוגדר',
      missing: 'חסר',
    },
    defaultProvider: 'ספק ברירת מחדל',
    fallbackProvider: 'ספק גיבוי',
    timeoutMs: 'זמן קצוב (ms)',
    maxRetries: 'ניסיונות חוזרים',
    exhaustion: 'בעת מיצוי מכסה',
    noKeysNotice: 'מפתחות API נשמרים בצד השרת בלבד ואינם נשלחים לדפדפן.',
    contentTitle: 'תוכן לימודי מאורגן',
    contentGuard: 'סימון ״מאומת״ דורש לפחות מקור קנוני אחד ואישור מפורש.',
    confirmVerify: 'אני מאשר בדיקת מקורות',
    addContent: 'שמירת תוכן',
    emptyAudit: 'אין רשומות ביקורת עדיין.',
    diagnosticsTitle: 'אבחון מקורות נתונים',
    rowsLabel: 'שורות',
    sources: {
      usageEvents: 'אירועי שימוש',
      auditLog: 'יומן ביקורת',
      studyEvents: 'אירועי לימוד',
      chavrutaDiscussions: 'דיונים שמורים',
      chavrutaRooms: 'חדרי חברותא',
    },
    statuses: {
      ok: 'נטען',
      empty: 'ריק (0)',
      missing_table: 'טבלה חסרה',
      permission_error: 'שגיאת הרשאה',
      not_configured: 'לא מוגדר',
      temporary_error: 'שגיאה זמנית',
    },
    banners: {
      missing_table: 'טבלאות חסרות במסד הנתונים (נדרשת מיגרציה מתאימה):',
      permission_error: 'הגישה נדחתה או שנכשל אימות עבור מקורות הנתונים הבאים:',
      not_configured: 'Supabase Service Role לא מוגדר — נתוני מסד הנתונים אינם זמינים כרגע.',
      temporary_error: 'אירעה שגיאה זמנית בשאילתה עבור המקורות הבאים — נסו לרענן:',
      all_empty: 'מסד הנתונים מחובר. חלק מהטבלאות ריקות כרגע (0 שורות).',
    },
    auditStates: {
      ok: 'יומן הביקורת נטען.',
      empty: 'אין רשומות ביקורת עדיין (0).',
      missing_table: 'טבלת יומן הביקורת עדיין לא קיימת (נדרשת מיגרציה מתאימה).',
      permission_error: 'הגישה ליומן הביקורת נחסמה עקב שגיאת הרשאה או הגדרה.',
      not_configured: 'יומן הביקורת אינו זמין — Supabase Service Role לא מוגדר.',
      temporary_error: 'טעינת יומן הביקורת נכשלה זמנית. נסו לרענן.',
    },
  },
  en: {
    title: 'Admin Dashboard',
    subtitle: 'Live platform metrics, hybrid AI providers, quotas, and curated source content',
    tabs: { overview: 'Overview', providers: 'Providers', quotas: 'Quotas', content: 'Content', audit: 'Audit' },
    diagnosticsBtn: 'Diagnostics',
    refresh: 'Refresh',
    save: 'Save',
    saved: 'Saved',
    loading: 'Loading...',
    accessDenied: 'Administrator authorization is required.',
    adminKeyPlaceholder: 'Optional admin key (if not using Supabase role)',
    adminKeyApply: 'Unlock with key',
    noDataNotice: 'Some live database metrics are currently unavailable.',
    isolateNotice: 'Quota counters are currently per-isolate in memory. Configure Supabase for shared global quotas.',
    metrics: {
      users: 'Registered Users',
      active: 'Active Users (24h)',
      guests: 'Guest Requests (24h)',
      ai: 'AI Requests (24h)',
      teacher: 'Teacher Lessons',
      daily: 'Daily Two Halachot',
      deep: 'Deep Study',
      blocked: 'Quota Blocked',
      learning: 'Learning Events',
      rooms: 'Chavruta Rooms',
      discussions: 'Saved Discussions',
      tokens: 'Tokens (In / Out)',
    },
    health: {
      supabase: 'Supabase',
      serviceRole: 'Service Role',
      livekit: 'LiveKit',
      payments: 'Payments',
      configured: 'Configured',
      missing: 'Missing',
    },
    defaultProvider: 'Default Provider',
    fallbackProvider: 'Fallback Provider',
    timeoutMs: 'Timeout (ms)',
    maxRetries: 'Max Retries',
    exhaustion: 'On Quota Exhaustion',
    noKeysNotice: 'API keys stay strictly server-side and are never returned to the browser.',
    contentTitle: 'Curated Educational Content',
    contentGuard: 'Verified status requires at least one canonical source reference and explicit confirmation.',
    confirmVerify: 'I confirm source verification',
    addContent: 'Save Content',
    emptyAudit: 'No audit log entries yet.',
    diagnosticsTitle: 'Data Source Diagnostics',
    rowsLabel: 'rows',
    sources: {
      usageEvents: 'Usage Events',
      auditLog: 'Audit Log',
      studyEvents: 'Study Events',
      chavrutaDiscussions: 'Saved Discussions',
      chavrutaRooms: 'Chavruta Rooms',
    },
    statuses: {
      ok: 'Loaded',
      empty: 'Empty (0)',
      missing_table: 'Missing table',
      permission_error: 'Permission error',
      not_configured: 'Not configured',
      temporary_error: 'Temporary error',
    },
    banners: {
      missing_table: 'Missing database tables detected (migration required for):',
      permission_error: 'Database permission or credential error prevented loading:',
      not_configured: 'Supabase service role is not configured — live database metrics are unavailable.',
      temporary_error: 'Temporary database or network failure affected:',
      all_empty: 'Connected to database. Selected tables returned zero rows (empty, no migration error).',
    },
    auditStates: {
      ok: 'Audit entries loaded.',
      empty: 'No audit log entries yet (0 rows).',
      missing_table: 'Audit log table is missing (migration required).',
      permission_error: 'Audit log could not be read due to a permission or credential error.',
      not_configured: 'Audit log is unavailable because Supabase service role is not configured.',
      temporary_error: 'Temporary failure while loading the audit log. Please refresh.',
    },
  },
} as const;

const DIAGNOSTIC_KEYS: TorahAdminDiagnosticKey[] = [
  'usageEvents',
  'studyEvents',
  'chavrutaRooms',
  'chavrutaDiscussions',
  'auditLog',
];

function diagnosticToneClass(status: TorahAdminQueryStatus): string {
  switch (status) {
    case 'ok':
      return 'text-emerald-300';
    case 'empty':
      return 'text-[#DFC27C]';
    case 'missing_table':
      return 'text-amber-300';
    case 'permission_error':
      return 'text-rose-300';
    case 'not_configured':
      return 'text-[#B7B0A1]';
    case 'temporary_error':
      return 'text-amber-200';
  }
}

const fmt = (val: number | null | undefined) => (typeof val === 'number' ? String(val) : '—');

export const TorahAdminPanel: React.FC<TorahAdminPanelProps> = ({
  lang,
  accessToken,
  onClose,
}) => {
  const s = LABELS[lang];
  const [tab, setTab] = useState<'overview' | 'providers' | 'quotas' | 'content' | 'audit'>('overview');
  const [adminKey, setAdminKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stats, setStats] = useState<TorahAdminDashboardStats | null>(null);
  const [settings, setSettings] = useState<TorahPlatformSettings | null>(null);
  const [contentItems, setContentItems] = useState<TorahCuratedContentItem[]>([]);
  const [auditLog, setAuditLog] = useState<TorahAdminAuditEntry[]>([]);

  const [draftKey, setDraftKey] = useState('');
  const [draftKind, setDraftKind] = useState<TorahContentKind>('daily_halacha');
  const [draftTitleEn, setDraftTitleEn] = useState('');
  const [draftTitleKa, setDraftTitleKa] = useState('');
  const [draftRefs, setDraftRefs] = useState('');
  const [draftStatus, setDraftStatus] = useState<TorahContentVerificationStatus>('pending_review');
  const [confirmVerified, setConfirmVerified] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {};
    if (accessToken) h['Authorization'] = `Bearer ${accessToken}`;
    if (adminKey.trim()) h['x-torah-admin-key'] = adminKey.trim();
    return h;
  }, [accessToken, adminKey]);

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/torah/admin', { headers: authHeaders() });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        stats?: TorahAdminDashboardStats;
        settings?: TorahPlatformSettings;
        curatedContent?: TorahCuratedContentItem[];
        auditLog?: TorahAdminAuditEntry[];
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || s.accessDenied);
        setStats(null);
        return;
      }
      setStats(data.stats ?? null);
      setSettings(data.settings ?? null);
      setContentItems(Array.isArray(data.curatedContent) ? data.curatedContent : []);
      setAuditLog(Array.isArray(data.auditLog) ? data.auditLog : []);
    } catch {
      setErrorMsg(s.accessDenied);
    } finally {
      setLoading(false);
    }
  }, [authHeaders, s.accessDenied]);

  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin]);

  const handleSaveSettings = async () => {
    if (!settings) return;
    setLoading(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/torah/admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ action: 'update_settings', settings }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; settings?: TorahPlatformSettings; migrationRequired?: boolean };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || s.accessDenied);
        return;
      }
      if (data.settings) setSettings(data.settings);
      setNotice(data.migrationRequired ? `${s.saved} (isolate cache — DB migration pending)` : s.saved);
    } catch {
      setErrorMsg('Failed to save settings.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/torah/admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          action: 'upsert_content',
          confirmVerified,
          content: {
            lessonKey: draftKey,
            kind: draftKind,
            titleEn: draftTitleEn,
            titleKa: draftTitleKa,
            canonicalRefs: draftRefs
              .split(',')
              .map((r) => r.trim())
              .filter(Boolean),
            verificationStatus: draftStatus,
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || 'Content validation failed.');
        return;
      }
      setDraftKey('');
      setDraftTitleEn('');
      setDraftTitleKa('');
      setDraftRefs('');
      setConfirmVerified(false);
      setNotice(s.saved);
      await loadAdmin();
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteContent = async (contentId: string) => {
    await fetch('/api/torah/admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ action: 'delete_content', contentId }),
    });
    await loadAdmin();
  };

  return (
    <div
      data-testid="torah-admin-panel"
      className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 text-[#F6EFE0]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-[#C69E4B]/24 pb-4">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#DFC27C]">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Admin</span>
          </p>
          <h2 className="mt-1 text-xl sm:text-2xl font-serif font-semibold text-[#FFF6DC]">{s.title}</h2>
          <p className="mt-1 text-xs sm:text-sm text-[#B7B0A1]">{s.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {stats && settings && (
            <button
              type="button"
              data-testid="torah-admin-diagnostics-button"
              onClick={() => setDiagnosticsOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C69E4B]/38 bg-[#121620] px-3 text-xs font-medium text-[#DFC27C] hover:border-[#DFC27C]/70 hover:text-[#FFF6DC] cursor-pointer"
            >
              <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{s.diagnosticsBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAdmin()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C69E4B]/30 bg-[#151923] px-3 text-xs font-medium text-[#E4CFA3] hover:border-[#DFC27C]/60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">{s.refresh}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-[#C69E4B]/25 bg-[#151923] text-[#E4CFA3] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {errorMsg && (
        <div
          data-testid="torah-admin-auth-gate"
          className="rounded-2xl border border-amber-500/35 bg-[#141720] p-4 space-y-3 text-xs"
        >
          <p className="flex items-center gap-2 text-amber-200 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
              placeholder={s.adminKeyPlaceholder}
              className="min-h-[36px] flex-1 min-w-[200px] rounded-full border border-[#C69E4B]/30 bg-[#0B0E14] px-3 text-xs text-[#F6EFE0]"
            />
            <button
              type="button"
              onClick={() => void loadAdmin()}
              className="min-h-[36px] rounded-full bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-4 text-xs font-semibold text-[#0B0D12] cursor-pointer"
            >
              {s.adminKeyApply}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {stats && settings && (
        <>
          {(() => {
            const entries = DIAGNOSTIC_KEYS.map((k) => stats.diagnostics[k]);
            const missingTables = entries.filter((e) => e.status === 'missing_table');
            const permissionErrors = entries.filter((e) => e.status === 'permission_error');
            const tempErrors = entries.filter((e) => e.status === 'temporary_error');
            const allNotConfigured = entries.every((e) => e.status === 'not_configured');
            const allHealthyWithEmpty =
              entries.every((e) => e.status === 'ok' || e.status === 'empty') &&
              entries.some((e) => e.status === 'empty');

            return (
              <div data-testid="admin-diagnostics-banners" className="space-y-2">
                {allNotConfigured && (
                  <p className="rounded-xl border border-[#C69E4B]/24 bg-[#121620] px-3.5 py-2.5 text-xs text-[#E4CFA3]">
                    {s.banners.not_configured}
                  </p>
                )}
                {missingTables.length > 0 && (
                  <p
                    data-testid="admin-banner-missing-table"
                    className="rounded-xl border border-[#C69E4B]/35 bg-[#121620] px-3.5 py-2.5 text-xs text-[#DFC27C]"
                  >
                    {s.banners.missing_table}{' '}
                    <span className="font-semibold text-[#FFF6DC]">
                      {missingTables.map((e) => s.sources[e.key]).join(', ')}
                    </span>
                  </p>
                )}
                {permissionErrors.length > 0 && (
                  <p
                    data-testid="admin-banner-permission-error"
                    className="rounded-xl border border-rose-400/35 bg-[#121620] px-3.5 py-2.5 text-xs text-rose-200"
                  >
                    {s.banners.permission_error}{' '}
                    <span className="font-semibold text-[#FFF6DC]">
                      {permissionErrors.map((e) => s.sources[e.key]).join(', ')}
                    </span>
                  </p>
                )}
                {tempErrors.length > 0 && (
                  <p
                    data-testid="admin-banner-temporary-error"
                    className="rounded-xl border border-amber-400/30 bg-[#121620] px-3.5 py-2.5 text-xs text-amber-200"
                  >
                    {s.banners.temporary_error}{' '}
                    <span className="font-semibold text-[#FFF6DC]">
                      {tempErrors.map((e) => s.sources[e.key]).join(', ')}
                    </span>
                  </p>
                )}
                {allHealthyWithEmpty && (
                  <p
                    data-testid="admin-banner-empty-ok"
                    className="rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] px-3.5 py-2.5 text-xs text-[#B7B0A1]"
                  >
                    {s.banners.all_empty}
                  </p>
                )}
              </div>
            );
          })()}
          {stats.rateLimitScope === 'isolate_memory' && (
            <p className="text-[11.5px] text-[#B7B0A1]">{s.isolateNotice}</p>
          )}

          {/* Sub-tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {(['overview', 'providers', 'quotas', 'content', 'audit'] as const).map((t) => (
              <button
                key={t}
                type="button"
                data-testid={`admin-tab-${t}`}
                onClick={() => setTab(t)}
                className={`min-h-[34px] shrink-0 rounded-full border px-3.5 text-xs font-semibold cursor-pointer ${
                  tab === t
                    ? 'border-[#DFC27C] bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#0B0D12]'
                    : 'border-[#C69E4B]/25 bg-[#121620] text-[#B7B0A1] hover:text-[#FFF6DC]'
                }`}
              >
                {s.tabs[t]}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  [s.metrics.users, fmt(stats.registeredUsers)],
                  [s.metrics.active, fmt(stats.activeUsers24h)],
                  [s.metrics.guests, fmt(stats.guestRequests24h)],
                  [s.metrics.ai, fmt(stats.aiRequests24h)],
                  [s.metrics.teacher, fmt(stats.teacherLessons24h)],
                  [s.metrics.daily, fmt(stats.dailyHalachot24h)],
                  [s.metrics.deep, fmt(stats.deepStudy24h)],
                  [s.metrics.blocked, fmt(stats.quotaBlocked24h)],
                  [s.metrics.learning, fmt(stats.learningEvents24h)],
                  [s.metrics.rooms, fmt(stats.chavrutaRoomsActive)],
                  [s.metrics.discussions, fmt(stats.chavrutaDiscussionsSaved)],
                  [
                    s.metrics.tokens,
                    stats.promptTokens24h !== null || stats.completionTokens24h !== null
                      ? `${fmt(stats.promptTokens24h)} / ${fmt(stats.completionTokens24h)}`
                      : '—',
                  ],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] p-3.5"
                  >
                    <p className="text-[11px] text-[#B7B0A1]">{label}</p>
                    <p className="mt-1.5 text-xl font-semibold tabular-nums text-[#FFF6DC]">{val}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  [s.health.supabase, stats.supabaseConfigured],
                  [s.health.serviceRole, stats.serviceRoleConfigured],
                  [s.health.livekit, stats.livekitConfigured],
                  [s.health.payments, stats.paymentsConfigured],
                ].map(([label, ok]) => (
                  <div
                    key={String(label)}
                    className="flex items-center justify-between rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] px-3.5 py-2.5 text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[#E4CFA3]">
                      <Database className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                      {label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        ok ? 'text-emerald-300' : 'text-[#B7B0A1]'
                      }`}
                    >
                      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                      {ok ? s.health.configured : s.health.missing}
                    </span>
                  </div>
                ))}
              </div>

              <div
                data-testid="admin-diagnostics-grid"
                className="rounded-2xl border border-[#C69E4B]/22 bg-[#0F131B] p-3.5 space-y-2.5"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#DFC27C]">
                  {s.diagnosticsTitle}
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {DIAGNOSTIC_KEYS.map((key) => {
                    const entry = stats.diagnostics[key];
                    return (
                      <div
                        key={key}
                        data-testid={`admin-diagnostic-${key}`}
                        className="rounded-xl border border-[#C69E4B]/18 bg-[#121620] px-3 py-2 text-xs space-y-1"
                      >
                        <p className="text-[11px] text-[#B7B0A1] truncate">{s.sources[key]}</p>
                        <p className={`font-semibold ${diagnosticToneClass(entry.status)}`}>
                          {s.statuses[entry.status]}
                        </p>
                        <p className="text-[11px] text-[#E4CFA3] tabular-nums">
                          {entry.rowCount !== null ? `${entry.rowCount} ${s.rowsLabel}` : '—'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'providers' && (
            <div className="space-y-4 rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4">
              <p className="text-xs text-[#E4CFA3]">{s.noKeysNotice}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {stats.providers.map((p) => (
                  <div
                    key={p.provider}
                    className="rounded-xl border border-[#C69E4B]/20 bg-[#0B0E14] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold uppercase text-[#FFF6DC]">{p.provider}</span>
                      <span className={p.configured ? 'text-emerald-300' : 'text-amber-300'}>
                        {p.configured ? s.health.configured : s.health.missing}
                      </span>
                    </div>
                    <label className="flex items-center gap-2 text-[#E4CFA3]">
                      <input
                        type="checkbox"
                        checked={p.provider === 'gemini' ? settings.geminiEnabled : settings.openaiEnabled}
                        onChange={(e) =>
                          setSettings((prev) =>
                            prev
                              ? p.provider === 'gemini'
                                ? { ...prev, geminiEnabled: e.target.checked }
                                : { ...prev, openaiEnabled: e.target.checked }
                              : prev,
                          )
                        }
                      />
                      <span>Enabled</span>
                    </label>
                    <input
                      type="text"
                      value={p.provider === 'gemini' ? settings.geminiModel : settings.openaiModel}
                      onChange={(e) =>
                        setSettings((prev) =>
                          prev
                            ? p.provider === 'gemini'
                              ? { ...prev, geminiModel: e.target.value }
                              : { ...prev, openaiModel: e.target.value }
                            : prev,
                        )
                      }
                      className="h-9 w-full rounded-lg border border-[#C69E4B]/25 bg-[#121620] px-2.5 text-xs text-[#F6EFE0]"
                    />
                    <p className="text-[11px] text-[#B7B0A1] tabular-nums">
                      24h: {fmt(p.requests24h)} · err: {fmt(p.errors24h)} · timeout: {fmt(p.timeouts24h)} · avg: {p.avgLatencyMs !== null ? `${p.avgLatencyMs}ms` : '—'}
                    </p>
                  </div>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <label className="space-y-1">
                  <span className="text-[#B7B0A1]">{s.defaultProvider}</span>
                  <select
                    value={settings.defaultProvider}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultProvider: e.target.value as 'gemini' | 'openai' })
                    }
                    className="h-9 w-full rounded-lg border border-[#C69E4B]/25 bg-[#121620] px-2 text-[#F6EFE0]"
                  >
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#B7B0A1]">{s.fallbackProvider}</span>
                  <select
                    value={settings.fallbackProvider}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        fallbackProvider: e.target.value as 'none' | 'gemini' | 'openai',
                      })
                    }
                    className="h-9 w-full rounded-lg border border-[#C69E4B]/25 bg-[#121620] px-2 text-[#F6EFE0]"
                  >
                    <option value="none">None</option>
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#B7B0A1]">{s.timeoutMs}</span>
                  <input
                    type="number"
                    min={5000}
                    max={120000}
                    value={settings.requestTimeoutMs}
                    onChange={(e) =>
                      setSettings({ ...settings, requestTimeoutMs: Number(e.target.value) || 45000 })
                    }
                    className="h-9 w-full rounded-lg border border-[#C69E4B]/25 bg-[#121620] px-2.5 text-[#F6EFE0]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#B7B0A1]">{s.maxRetries}</span>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={settings.maxRetries}
                    onChange={(e) =>
                      setSettings({ ...settings, maxRetries: Number(e.target.value) || 0 })
                    }
                    className="h-9 w-full rounded-lg border border-[#C69E4B]/25 bg-[#121620] px-2.5 text-[#F6EFE0]"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSaveSettings()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-5 text-xs font-semibold text-[#0B0D12] cursor-pointer"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                <span>{s.save}</span>
              </button>
            </div>
          )}

          {tab === 'quotas' && (
            <div className="space-y-4 rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#E4CFA3]">
                  <Sliders className="h-3.5 w-3.5 text-[#C69E4B]" />
                  {s.tabs.quotas}
                </span>
                <label className="flex items-center gap-2">
                  <span className="text-[#B7B0A1]">{s.exhaustion}:</span>
                  <select
                    value={settings.exhaustionAction}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        exhaustionAction: e.target.value as TorahQuotaExhaustionAction,
                      })
                    }
                    className="h-8 rounded-lg border border-[#C69E4B]/25 bg-[#121620] px-2 text-[#F6EFE0]"
                  >
                    <option value="block">Block (429)</option>
                    <option value="fallback_lite">Fallback Lite</option>
                    <option value="notice">Notice Only</option>
                  </select>
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {(['guest', 'free', 'premium', 'scholar'] as TorahPlanTier[]).map((tier) => (
                  <div key={tier} className="rounded-xl border border-[#C69E4B]/18 bg-[#0B0E14] p-3 space-y-2">
                    <p className="font-semibold uppercase text-[#DFC27C]">{tier}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['dailyQuestions', 'Daily Q'],
                          ['monthlyQuestions', 'Monthly Q'],
                          ['dailyTeacherLessons', 'Teacher/day'],
                          ['dailyHalachot', 'Halachot/day'],
                          ['dailyDeepStudy', 'Deep/day'],
                        ] as const
                      ).map(([field, label]) => (
                        <label key={field} className="space-y-0.5">
                          <span className="text-[10.5px] text-[#B7B0A1]">{label}</span>
                          <input
                            type="number"
                            min={0}
                            value={settings.quotas[tier][field]}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                quotas: {
                                  ...settings.quotas,
                                  [tier]: {
                                    ...settings.quotas[tier],
                                    [field]: Math.max(0, Number(e.target.value) || 0),
                                  },
                                },
                              })
                            }
                            className="h-8 w-full rounded-lg border border-[#C69E4B]/25 bg-[#121620] px-2 text-[#F6EFE0]"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSaveSettings()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-5 text-xs font-semibold text-[#0B0D12] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{s.save}</span>
              </button>
            </div>
          )}

          {tab === 'content' && (
            <div className="space-y-4 rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4 text-xs">
              <p className="inline-flex items-center gap-1.5 font-semibold text-[#E4CFA3]">
                <FileText className="h-3.5 w-3.5 text-[#C69E4B]" />
                {s.contentTitle}
              </p>
              <p className="text-[11px] text-[#B7B0A1]">{s.contentGuard}</p>
              <form onSubmit={(e) => void handleSaveContent(e)} className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder="lesson-key (e.g. shabbat-253)"
                  className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
                />
                <select
                  value={draftKind}
                  onChange={(e) => setDraftKind(e.target.value as TorahContentKind)}
                  className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
                >
                  <option value="daily_halacha">Daily Halacha</option>
                  <option value="topic">Topic</option>
                  <option value="featured">Featured</option>
                  <option value="translation">Translation</option>
                </select>
                <input
                  type="text"
                  value={draftTitleEn}
                  onChange={(e) => setDraftTitleEn(e.target.value)}
                  placeholder="Title (EN)"
                  className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
                />
                <input
                  type="text"
                  value={draftTitleKa}
                  onChange={(e) => setDraftTitleKa(e.target.value)}
                  placeholder="სათაური (KA)"
                  className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
                />
                <input
                  type="text"
                  value={draftRefs}
                  onChange={(e) => setDraftRefs(e.target.value)}
                  placeholder="Canonical refs (comma-separated, e.g. Shulchan Arukh, Orach Chayim 253:1)"
                  className="h-9 sm:col-span-2 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
                />
                <select
                  value={draftStatus}
                  onChange={(e) => setDraftStatus(e.target.value as TorahContentVerificationStatus)}
                  className="h-9 rounded-lg border border-[#C69E4B]/25 bg-[#0B0E14] px-2.5 text-[#F6EFE0]"
                >
                  <option value="pending_review">Pending Review</option>
                  <option value="unverified">Unverified</option>
                  <option value="verified">Verified (requires ref + confirm)</option>
                </select>
                <label className="flex items-center gap-2 text-[#E4CFA3]">
                  <input
                    type="checkbox"
                    checked={confirmVerified}
                    onChange={(e) => setConfirmVerified(e.target.checked)}
                  />
                  <span>{s.confirmVerify}</span>
                </label>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[36px] w-fit rounded-full bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-5 font-semibold text-[#0B0D12] cursor-pointer"
                >
                  {s.addContent}
                </button>
              </form>

              {contentItems.length > 0 && (
                <div className="divide-y divide-[#C69E4B]/16 pt-2">
                  {contentItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#FFF6DC] truncate">
                          {item.titleEn || item.titleKa || item.lessonKey}{' '}
                          <span className="text-[10.5px] font-normal text-[#DFC27C]">
                            [{item.verificationStatus}]
                          </span>
                        </p>
                        <p className="text-[11px] text-[#B7B0A1] truncate">
                          {item.canonicalRefs.join(' · ') || 'No canonical refs'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteContent(item.id)}
                        className="text-rose-300/80 hover:text-rose-200 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'audit' && (
            <div className="rounded-2xl border border-[#C69E4B]/24 bg-[#0F131B] p-4 text-xs">
              {auditLog.length === 0 ? (
                <p
                  data-testid="admin-audit-empty-state"
                  className={`flex items-center gap-2 ${
                    stats.diagnostics.auditLog.status === 'permission_error'
                      ? 'text-rose-200'
                      : stats.diagnostics.auditLog.status === 'missing_table' ||
                          stats.diagnostics.auditLog.status === 'temporary_error'
                        ? 'text-amber-200'
                        : 'text-[#B7B0A1]'
                  }`}
                >
                  <Activity className="h-4 w-4 shrink-0" />
                  <span>{s.auditStates[stats.diagnostics.auditLog.status]}</span>
                </p>
              ) : (
                <div className="divide-y divide-[#C69E4B]/15">
                  {auditLog.map((entry) => (
                    <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-medium text-[#FFF6DC]">
                        {entry.action} · {entry.targetType}
                        {entry.targetId ? ` (${entry.targetId})` : ''}
                      </span>
                      <span className="text-[11px] text-[#B7B0A1]">{entry.actorLabel}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {stats && settings && (
        <TorahAdminDiagnosticsModal
          lang={lang}
          open={diagnosticsOpen}
          authHeaders={authHeaders}
          onClose={() => setDiagnosticsOpen(false)}
        />
      )}
    </div>
  );
};
