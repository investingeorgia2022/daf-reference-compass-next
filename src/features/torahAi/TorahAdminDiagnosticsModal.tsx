import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Loader2,
  Lock,
  Radio,
  RefreshCw,
  Server,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import type { TorahAiLang } from './torahAiTypes';
import type {
  TorahAdminDiagnosticsReport,
  TorahDiagnosticHealth,
} from './torahPlatformTypes';

export interface TorahAdminDiagnosticsModalProps {
  lang: TorahAiLang;
  open: boolean;
  authHeaders: () => Record<string, string>;
  onClose: () => void;
}

const COPY = {
  ka: {
    title: 'უსაფრთხო დიაგნოსტიკის ანგარიში',
    subtitle: 'გარემოს, მონაცემთა ბაზის, AI პროვაიდერების, რეალურ დროში კავშირისა და ავტორიზაციის მხოლოდ-წაკითხვის შემოწმება',
    readOnlyNote: 'მხოლოდ წაკითხვა: საიდუმლო გასაღებები, ტოკენები და პირადი მონაცემები არასოდეს ჩანს.',
    refresh: 'განახლება',
    close: 'დახურვა',
    loading: 'მიმდინარეობს დიაგნოსტიკა...',
    checkedAt: 'შემოწმდა:',
    accessDenied: 'ადმინისტრატორის ავტორიზაცია ვერ დადასტურდა.',
    loadError: 'დიაგნოსტიკის ჩატვირთვა ვერ მოხერხდა.',
    statuses: {
      healthy: 'გამართულია',
      warning: 'გაფრთხილება',
      blocked: 'დაბლოკილია',
      unavailable: 'მიუწვდომელია',
    },
    classifications: {
      production: 'პროდაქშენი',
      preview: 'პრევიუ',
      unknown: 'უცნობი',
    },
    sections: {
      environment: 'გარემო',
      database: 'მონაცემთა ბაზა',
      aiProviders: 'AI პროვაიდერები',
      realtime: 'ხავრუთა / LiveKit / TTS',
      auth: 'ავტორიზაცია',
    },
    env: {
      projectRef: 'პროექტის ID',
      url: 'Supabase URL',
      classification: 'კლასიფიკაცია',
      runtime: 'გაშვების გარემო',
      vars: 'ცვლადების არსებობა (მნიშვნელობების გარეშე)',
      present: 'არის',
      missing: 'აკლია',
      required: 'სავალდებულო',
      optional: 'არასავალდებულო',
    },
    db: {
      rpc: 'match_torah_sources RPC',
      available: 'ხელმისაწვდომია',
      unavailable: 'მიუწვდომელია',
      rlsSummary: 'RLS დაცვა (პრივატული ცხრილები)',
      table: 'ცხრილი',
      visibility: 'ტიპი',
      rls: 'RLS',
      rows: 'ჩანაწერი',
      status: 'სტატუსი',
      publicLabel: 'საჯარო',
      privateLabel: 'პრივატული',
      rlsYes: 'ჩართულია',
      rlsNo: 'შემოწმება საჭიროა',
      rlsUnknown: '—',
    },
    ai: {
      defaultProvider: 'ძირითადი პროვაიდერი',
      fallbackProvider: 'სარეზერვო პროვაიდერი',
      model: 'მოდელი',
      enabled: 'ჩართულია',
      disabled: 'გამორთულია',
      missingKey: 'გასაღები აკლია',
      noneError: 'შეცდომის გარეშე',
    },
    rt: {
      livekit: 'LiveKit კონფიგურაცია',
      tts: 'TTS კონფიგურაცია',
      rooms: 'ხავრუთას ოთახების სერვისი',
      activeRooms: 'აქტიური ოთახები',
      configured: 'გამართულია',
      missing: 'აკლია',
    },
    auth: {
      adminStatus: 'ადმინისტრატორის სტატუსი',
      authorized: 'ავტორიზებულია',
      unauthorized: 'უარი ეთქვა',
      mode: 'ავტორიზაციის რეჟიმი',
      adminEndpoint: 'Admin API სტატუსი',
      sessionEndpoint: 'Session API დაცვა',
    },
  },
  he: {
    title: 'דוח אבחון מאובטח',
    subtitle: 'בדיקת קריאה בלבד של הסביבה, בסיס הנתונים, ספקי AI, תקשורת בזמן אמת ואימות',
    readOnlyNote: 'קריאה בלבד: מפתחות סודיים, טוקנים ומידע אישי אינם מוצגים לעולם.',
    refresh: 'רענון',
    close: 'סגירה',
    loading: 'מבצע אבחון...',
    checkedAt: 'נבדק בתאריך:',
    accessDenied: 'אימות המנהל נכשל או נדחה.',
    loadError: 'טעינת דוח האבחון נכשלה.',
    statuses: {
      healthy: 'תקין',
      warning: 'אזהרה',
      blocked: 'חסום',
      unavailable: 'לא זמין',
    },
    classifications: {
      production: 'ייצור',
      preview: 'תצוגה מקדימה',
      unknown: 'לא ידוע',
    },
    sections: {
      environment: 'סביבה',
      database: 'בסיס נתונים',
      aiProviders: 'ספקי AI',
      realtime: 'חברותא / LiveKit / TTS',
      auth: 'אימות והרשאות',
    },
    env: {
      projectRef: 'מזהה פרויקט',
      url: 'כתובת Supabase',
      classification: 'סיווג סביבה',
      runtime: 'סביבת הרצה',
      vars: 'נוכחות משתני סביבה (ללא ערכים)',
      present: 'קיים',
      missing: 'חסר',
      required: 'חובה',
      optional: 'אופציונלי',
    },
    db: {
      rpc: 'match_torah_sources RPC',
      available: 'זמין',
      unavailable: 'לא זמין',
      rlsSummary: 'הגנת RLS (טבלאות פרטיות)',
      table: 'טבלה',
      visibility: 'סוג',
      rls: 'RLS',
      rows: 'שורות',
      status: 'סטטוס',
      publicLabel: 'ציבורית',
      privateLabel: 'פרטית',
      rlsYes: 'פעיל',
      rlsNo: 'דורש בדיקה',
      rlsUnknown: '—',
    },
    ai: {
      defaultProvider: 'ספק ברירת מחדל',
      fallbackProvider: 'ספק גיבוי',
      model: 'מודל',
      enabled: 'מופעל',
      disabled: 'כבוי',
      missingKey: 'מפתח חסר',
      noneError: 'תקין',
    },
    rt: {
      livekit: 'הגדרת LiveKit',
      tts: 'הגדרת TTS',
      rooms: 'שירות חדרי חברותא',
      activeRooms: 'חדרים פעילים',
      configured: 'מוגדר',
      missing: 'חסר',
    },
    auth: {
      adminStatus: 'סטטוס מנהל',
      authorized: 'מורשה',
      unauthorized: 'נדחה',
      mode: 'מצב אימות',
      adminEndpoint: 'סטטוס Admin API',
      sessionEndpoint: 'הגנת Session API',
    },
  },
  en: {
    title: 'Secure Diagnostics Report',
    subtitle: 'Read-only discovery for environment, database schema, AI providers, realtime services, and auth health',
    readOnlyNote: 'Strictly read-only: secrets, API keys, tokens, and private user records are never exposed.',
    refresh: 'Refresh',
    close: 'Close',
    loading: 'Running diagnostics...',
    checkedAt: 'Checked at:',
    accessDenied: 'Administrator authorization could not be verified.',
    loadError: 'Unable to load diagnostics report.',
    statuses: {
      healthy: 'Healthy',
      warning: 'Warning',
      blocked: 'Blocked',
      unavailable: 'Unavailable',
    },
    classifications: {
      production: 'Production',
      preview: 'Preview',
      unknown: 'Unknown',
    },
    sections: {
      environment: 'Environment',
      database: 'Database',
      aiProviders: 'AI Providers',
      realtime: 'Chavruta / LiveKit / TTS',
      auth: 'Authentication',
    },
    env: {
      projectRef: 'Project Ref',
      url: 'Supabase URL',
      classification: 'Classification',
      runtime: 'Hosting / Runtime',
      vars: 'Environment Variable Presence (no values)',
      present: 'Present',
      missing: 'Missing',
      required: 'Required',
      optional: 'Optional',
    },
    db: {
      rpc: 'match_torah_sources RPC',
      available: 'Available',
      unavailable: 'Unavailable',
      rlsSummary: 'RLS Protection (private tables)',
      table: 'Table',
      visibility: 'Access',
      rls: 'RLS',
      rows: 'Rows',
      status: 'Status',
      publicLabel: 'Public',
      privateLabel: 'Private',
      rlsYes: 'Enabled',
      rlsNo: 'Check',
      rlsUnknown: '—',
    },
    ai: {
      defaultProvider: 'Default Provider',
      fallbackProvider: 'Fallback Provider',
      model: 'Model',
      enabled: 'Enabled',
      disabled: 'Disabled',
      missingKey: 'Missing key',
      noneError: 'None',
    },
    rt: {
      livekit: 'LiveKit Configuration',
      tts: 'TTS Configuration',
      rooms: 'Chavruta Rooms Endpoint',
      activeRooms: 'Active Rooms',
      configured: 'Configured',
      missing: 'Missing',
    },
    auth: {
      adminStatus: 'Administrator Status',
      authorized: 'Authorized',
      unauthorized: 'Denied',
      mode: 'Auth Mode',
      adminEndpoint: 'Admin Endpoint',
      sessionEndpoint: 'Session Endpoint',
    },
  },
} as const;

function StatusIndicator({
  status,
  labels,
}: {
  status: TorahDiagnosticHealth;
  labels: Record<TorahDiagnosticHealth, string>;
}) {
  const tone =
    status === 'healthy'
      ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
      : status === 'warning'
        ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
        : status === 'blocked'
          ? 'border-rose-400/35 bg-rose-500/10 text-rose-200'
          : 'border-[#C69E4B]/24 bg-[#151923] text-[#B7B0A1]';
  const Icon =
    status === 'healthy'
      ? CheckCircle2
      : status === 'warning'
        ? AlertTriangle
        : status === 'blocked'
          ? Lock
          : XCircle;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${tone}`}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{labels[status]}</span>
    </span>
  );
}

export const TorahAdminDiagnosticsModal: React.FC<TorahAdminDiagnosticsModalProps> = ({
  lang,
  open,
  authHeaders,
  onClose,
}) => {
  const t = COPY[lang];
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<TorahAdminDiagnosticsReport | null>(null);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/torah/admin?include=diagnostics', {
        method: 'GET',
        headers: authHeaders(),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        diagnostics?: TorahAdminDiagnosticsReport;
        message?: string;
      };
      if (res.status === 401 || res.status === 403 || res.status === 503) {
        setReport(null);
        setErrorMsg(t.accessDenied);
        return;
      }
      if (!res.ok || !data.ok || !data.diagnostics) {
        setReport(null);
        setErrorMsg(t.loadError);
        return;
      }
      setReport(data.diagnostics);
    } catch {
      setReport(null);
      setErrorMsg(t.loadError);
    } finally {
      setLoading(false);
    }
  }, [authHeaders, t.accessDenied, t.loadError]);

  useEffect(() => {
    if (!open) return;
    void loadDiagnostics();
  }, [open, loadDiagnostics]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      data-testid="torah-admin-diagnostics-modal"
      dir={lang === 'he' ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="torah-admin-diagnostics-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#C69E4B]/35 bg-[#0B0E14] text-[#F6EFE0] shadow-2xl">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[#C69E4B]/24 bg-[#0F131B] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#DFC27C]">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === 'ka' ? 'ადმინი' : lang === 'he' ? 'ניהול' : 'Admin'}</span>
              </p>
              {report && <StatusIndicator status={report.overallStatus} labels={t.statuses} />}
            </div>
            <h3
              id="torah-admin-diagnostics-title"
              className="mt-1 text-lg sm:text-xl font-serif font-semibold text-[#FFF6DC]"
            >
              {t.title}
            </h3>
            <p className="mt-0.5 text-xs text-[#B7B0A1]">{t.subtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-testid="diagnostics-refresh-btn"
              disabled={loading}
              onClick={() => void loadDiagnostics()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#C69E4B]/30 bg-[#151923] px-3 text-xs font-medium text-[#E4CFA3] hover:border-[#DFC27C]/60 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">{t.refresh}</span>
            </button>
            <button
              type="button"
              data-testid="diagnostics-close-btn"
              aria-label={t.close}
              onClick={onClose}
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full border border-[#C69E4B]/25 bg-[#151923] text-[#E4CFA3] hover:border-[#DFC27C]/60 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C69E4B]/20 bg-[#121620] px-3.5 py-2 text-[11px] text-[#E4CFA3]">
            <span>{t.readOnlyNote}</span>
            {report && (
              <span data-testid="diagnostics-timestamp" className="text-[#B7B0A1] tabular-nums">
                {t.checkedAt} {new Date(report.generatedAt).toLocaleString()}
              </span>
            )}
          </div>

          {loading && !report && (
            <div className="flex items-center justify-center gap-2 py-12 text-[#DFC27C]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t.loading}</span>
            </div>
          )}

          {errorMsg && (
            <div
              data-testid="diagnostics-error"
              className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-[#121620] px-4 py-3 text-rose-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {report && (
            <>
              {/* 1. Environment */}
              <section
                data-testid="diagnostics-section-environment"
                className="rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px] text-[#DFC27C]">
                    <Server className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                    <span>{t.sections.environment}</span>
                  </h4>
                  <StatusIndicator status={report.environment.status} labels={t.statuses} />
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-[#C69E4B]/18 bg-[#121620] p-2.5">
                    <p className="text-[10.5px] text-[#B7B0A1]">{t.env.projectRef}</p>
                    <p className="mt-0.5 font-mono text-[#FFF6DC]">{report.environment.supabaseProjectRef ?? '—'}</p>
                  </div>
                  <div className="rounded-lg border border-[#C69E4B]/18 bg-[#121620] p-2.5">
                    <p className="text-[10.5px] text-[#B7B0A1]">{t.env.classification}</p>
                    <p className="mt-0.5 font-semibold text-[#FFF6DC]">
                      {t.classifications[report.environment.classification]}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#C69E4B]/18 bg-[#121620] p-2.5">
                    <p className="text-[10.5px] text-[#B7B0A1]">{t.env.runtime}</p>
                    <p className="mt-0.5 font-mono text-[#FFF6DC]">{report.environment.hostingRuntime}</p>
                  </div>
                  <div className="rounded-lg border border-[#C69E4B]/18 bg-[#121620] p-2.5">
                    <p className="text-[10.5px] text-[#B7B0A1]">{t.env.url}</p>
                    <p className="mt-0.5 truncate font-mono text-[#E4CFA3]">
                      {report.environment.supabaseUrl ?? '—'}
                    </p>
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-[10.5px] text-[#B7B0A1]">{t.env.vars}</p>
                  <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                    {report.environment.envPresence.map((v) => (
                      <div
                        key={v.name}
                        className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate font-mono text-[#E4CFA3]">{v.name}</span>
                        <span className={v.present ? 'font-semibold text-emerald-300' : 'text-[#B7B0A1]'}>
                          {v.present ? t.env.present : t.env.missing}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* 2. Database */}
              <section
                data-testid="diagnostics-section-database"
                className="rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px] text-[#DFC27C]">
                    <Database className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                    <span>{t.sections.database}</span>
                  </h4>
                  <StatusIndicator status={report.database.status} labels={t.statuses} />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/18 bg-[#121620] px-3 py-2">
                    <span className="text-[#E4CFA3]">{t.db.rpc}</span>
                    <span className="font-semibold text-[#FFF6DC]">
                      {report.database.matchTorahSourcesRpc.available ? t.db.available : t.db.unavailable}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/18 bg-[#121620] px-3 py-2">
                    <span className="text-[#E4CFA3]">{t.db.rlsSummary}</span>
                    <span className="font-semibold tabular-nums text-[#FFF6DC]">
                      {report.database.rlsSummary.verifiedBlockedCount} / {report.database.rlsSummary.privateTableCount}
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto rounded-lg border border-[#C69E4B]/16">
                  <table className="w-full text-start text-[11px]">
                    <thead className="bg-[#121620] text-[#B7B0A1]">
                      <tr>
                        <th className="px-3 py-2 text-start font-medium">{t.db.table}</th>
                        <th className="px-2 py-2 text-start font-medium">{t.db.visibility}</th>
                        <th className="px-2 py-2 text-start font-medium">{t.db.rls}</th>
                        <th className="px-2 py-2 text-start font-medium">{t.db.rows}</th>
                        <th className="px-3 py-2 text-end font-medium">{t.db.status}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#C69E4B]/12 bg-[#0B0E14]">
                      {report.database.tables.map((tbl) => (
                        <tr key={tbl.name}>
                          <td className="px-3 py-1.5 font-mono text-[#FFF6DC]">{tbl.name}</td>
                          <td className="px-2 py-1.5 text-[#B7B0A1]">
                            {tbl.visibility === 'public' ? t.db.publicLabel : t.db.privateLabel}
                          </td>
                          <td className="px-2 py-1.5 text-[#E4CFA3]">
                            {tbl.rlsEnabled === true
                              ? t.db.rlsYes
                              : tbl.rlsEnabled === false
                                ? t.db.rlsNo
                                : t.db.rlsUnknown}
                          </td>
                          <td className="px-2 py-1.5 tabular-nums text-[#E4CFA3]">
                            {tbl.visibility === 'public' && tbl.rowCount !== null ? tbl.rowCount : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-end">
                            <StatusIndicator status={tbl.health} labels={t.statuses} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 3. AI Providers */}
              <section
                data-testid="diagnostics-section-ai"
                className="rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px] text-[#DFC27C]">
                    <Cpu className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                    <span>{t.sections.aiProviders}</span>
                  </h4>
                  <StatusIndicator status={report.aiProviders.status} labels={t.statuses} />
                </div>
                <p className="text-[11px] text-[#B7B0A1]">
                  {t.ai.defaultProvider}:{' '}
                  <span className="font-semibold uppercase text-[#FFF6DC]">{report.aiProviders.defaultProvider}</span>
                  {' · '}
                  {t.ai.fallbackProvider}:{' '}
                  <span className="font-semibold uppercase text-[#FFF6DC]">{report.aiProviders.fallbackProvider}</span>
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {report.aiProviders.providers.map((p) => (
                    <div
                      key={p.provider}
                      className="rounded-lg border border-[#C69E4B]/18 bg-[#121620] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold uppercase text-[#FFF6DC]">{p.provider}</span>
                        <StatusIndicator status={p.status} labels={t.statuses} />
                      </div>
                      <p className="text-[11px] text-[#B7B0A1]">
                        {t.ai.model}: <span className="font-mono text-[#E4CFA3]">{p.model}</span>
                      </p>
                      <p className="text-[11px] text-[#B7B0A1]">
                        {p.enabled ? t.ai.enabled : t.ai.disabled} ·{' '}
                        {p.errorCategory === 'missing_key'
                          ? t.ai.missingKey
                          : p.errorCategory === 'disabled'
                            ? t.ai.disabled
                            : t.ai.noneError}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* 4. Realtime & 5. Auth */}
              <div className="grid gap-4 md:grid-cols-2">
                <section
                  data-testid="diagnostics-section-realtime"
                  className="rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px] text-[#DFC27C]">
                      <Radio className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                      <span>{t.sections.realtime}</span>
                    </h4>
                    <StatusIndicator status={report.realtime.status} labels={t.statuses} />
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.rt.livekit}</span>
                      <StatusIndicator status={report.realtime.livekitStatus} labels={t.statuses} />
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.rt.tts}</span>
                      <StatusIndicator status={report.realtime.ttsStatus} labels={t.statuses} />
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.rt.rooms}</span>
                      <StatusIndicator status={report.realtime.chavrutaRoomsStatus} labels={t.statuses} />
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.rt.activeRooms}</span>
                      <span className="font-semibold tabular-nums text-[#FFF6DC]">
                        {report.realtime.chavrutaRoomsActive !== null ? report.realtime.chavrutaRoomsActive : '—'}
                      </span>
                    </div>
                  </div>
                </section>

                <section
                  data-testid="diagnostics-section-auth"
                  className="rounded-xl border border-[#C69E4B]/22 bg-[#0F131B] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px] text-[#DFC27C]">
                      <Lock className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                      <span>{t.sections.auth}</span>
                    </h4>
                    <StatusIndicator status={report.auth.status} labels={t.statuses} />
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.auth.adminStatus}</span>
                      <span className="font-semibold text-emerald-300">
                        {report.auth.adminAuthorized ? t.auth.authorized : t.auth.unauthorized}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.auth.mode}</span>
                      <span className="font-mono text-[#FFF6DC]">{report.auth.authMode}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.auth.adminEndpoint}</span>
                      <StatusIndicator status={report.auth.adminEndpointStatus} labels={t.statuses} />
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#C69E4B]/15 bg-[#121620] px-3 py-2">
                      <span className="text-[#E4CFA3]">{t.auth.sessionEndpoint}</span>
                      <StatusIndicator status={report.auth.sessionEndpointStatus} labels={t.statuses} />
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
