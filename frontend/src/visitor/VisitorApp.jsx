import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { Flag, Bot, Info, ShieldCheck } from "lucide-react";
import { API } from "@/lib/api";
import { translate, langDir, zoneName } from "@/lib/i18n";
import { useLiveState } from "@/hooks/useLiveState";
import { VisitorHeader, ConnectionBar, EmergencyBanner, WarningCard, AnnouncementCard, ZoneCard } from "./VisitorParts";
import { ReportSheet } from "./ReportSheet";
import { GuardSheet } from "./GuardSheet";

const readCache = () => {
  try {
    return JSON.parse(localStorage.getItem("rg_state") || "null");
  } catch {
    return null;
  }
};

function useLang() {
  const [lang, setLang] = useState(() => localStorage.getItem("rg_lang") || "en");
  useEffect(() => {
    localStorage.setItem("rg_lang", lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = langDir(lang);
    return () => { document.documentElement.dir = "ltr"; };
  }, [lang]);
  const t = useCallback((k, v) => translate(lang, k, v), [lang]);
  return { lang, setLang, t };
}

// Flags zones that became CLOSED while this page was open.
function useNewClosures(data, t, lang) {
  const prev = useRef(null);
  const [fresh, setFresh] = useState({});
  useEffect(() => {
    if (!data) return;
    const cur = Object.fromEntries(data.zones.map((z) => [z.id, z.status]));
    if (prev.current) {
      const newly = data.zones.filter((z) => z.status === "CLOSED" && prev.current[z.id] !== "CLOSED");
      if (newly.length) {
        setFresh((f) => ({ ...f, ...Object.fromEntries(newly.map((z) => [z.id, Date.now()])) }));
        newly.forEach((z) => toast.error(`${t("closed_banner")}: ${zoneName(z, lang)}`, { duration: 10000 }));
        if (navigator.vibrate) navigator.vibrate([300, 120, 300]);
      }
    }
    prev.current = cur;
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  return fresh;
}

export default function VisitorApp() {
  const { lang, setLang, t } = useLang();
  const [cached] = useState(readCache);
  const [sheet, setSheet] = useState(null);
  const fetcher = useCallback(() => axios.get(`${API}/public/state`, { timeout: 8000 }).then((r) => r.data), []);
  const { data, lastSync, live } = useLiveState(fetcher, { pollMs: 8000, staleMs: 20000, streamUrl: `${API}/public/stream` });

  useEffect(() => {
    if (data) localStorage.setItem("rg_state", JSON.stringify({ data, savedAt: Date.now() }));
  }, [data]);

  const state = data || cached?.data;
  const syncTime = lastSync || cached?.savedAt;
  const fresh = useNewClosures(data, t, lang);
  const zones = useMemo(() => state?.zones || [], [state]);
  const zoneMap = useMemo(() => Object.fromEntries(zones.map((z) => [z.id, z])), [zones]);
  const closed = zones.filter((z) => z.status === "CLOSED");
  const alerts = (state?.alerts || []).filter((a) => a.severity === "critical" || a.severity === "high");

  return (
    <div className="min-h-screen bg-[#F1F5F9]" data-testid="visitor-app">
      <VisitorHeader lang={lang} setLang={setLang} t={t} />
      <main className="max-w-md mx-auto px-4 pt-4 pb-32 space-y-5">
        <ConnectionBar live={live} syncTime={syncTime} hasData={Boolean(state)} t={t} />

        {closed.length > 0 && (
          <div className="space-y-3" data-testid="emergency-alert-banner">
            {closed.map((z) => <EmergencyBanner key={z.id} zone={z} lang={lang} t={t} isNew={Boolean(fresh[z.id])} />)}
          </div>
        )}

        {alerts.length > 0 && (
          <section className="space-y-3" data-testid="visitor-warnings-section">
            <h2 className="font-display font-bold text-lg text-[#0B1B3A]">{t("warnings_title")}</h2>
            {alerts.map((a) => <WarningCard key={a.id} alert={a} zone={zoneMap[a.zone_id]} lang={lang} t={t} />)}
          </section>
        )}

        {state?.announcements?.length > 0 && (
          <section className="space-y-3" data-testid="visitor-announcements-section">
            <h2 className="font-display font-bold text-lg text-[#0B1B3A]">{t("announcements_title")}</h2>
            {state.announcements.map((a) => <AnnouncementCard key={a.id} a={a} />)}
          </section>
        )}

        <section className="space-y-3" data-testid="visitor-zones-section">
          <div className="flex items-end justify-between">
            <h2 className="font-display font-bold text-lg text-[#0B1B3A]">{t("zones_title")}</h2>
            {closed.length === 0 && state && <span className="text-xs text-emerald-800 font-semibold" data-testid="visitor-all-open">{t("all_open")}</span>}
          </div>
          {!state && [1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-slate-200 animate-pulse" />)}
          {zones.map((z) => <ZoneCard key={z.id} zone={z} lang={lang} t={t} live={live} />)}
          <p className="text-xs text-slate-600 flex items-center gap-1" data-testid="visitor-read-only-note"><ShieldCheck className="h-4 w-4" /> {t("read_only")}</p>
        </section>

        <section className="rounded-2xl bg-[#0B1B3A] text-white p-5">
          <h2 className="font-display font-bold text-lg">{t("tips_title")}</h2>
          <ul className="mt-2 space-y-2 text-sm text-slate-200 list-disc ps-5">
            {["tip_1", "tip_2", "tip_3"].map((k) => <li key={k}>{t(k)}</li>)}
          </ul>
        </section>

        <p className="text-xs text-slate-600 flex gap-2" data-testid="visitor-disclaimer"><Info className="h-4 w-4 shrink-0 mt-0.5" /> {t("disclaimer")}</p>
        <div className="text-center">
          <Link to="/authority" className="text-xs text-slate-500 underline" data-testid="visitor-staff-link">{t("staff_link")}</Link>
        </div>
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t shadow-[0_-6px_20px_rgba(0,0,0,0.08)]">
        <div className="max-w-md mx-auto grid grid-cols-2 gap-3 p-3">
          <button data-testid="hazard-report-button" onClick={() => setSheet("report")} className="h-14 rounded-2xl bg-[#DC2626] text-white font-display font-bold text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
            <Flag className="h-5 w-5" /> {t("report_btn")}
          </button>
          <button data-testid="guard-ai-trigger-button" onClick={() => setSheet("guard")} className="h-14 rounded-2xl bg-[#0B1B3A] text-white font-display font-bold text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
            <Bot className="h-5 w-5" /> {t("guard_btn")}
          </button>
        </div>
      </nav>

      <ReportSheet open={sheet === "report"} onOpenChange={(o) => setSheet(o ? "report" : null)} zones={zones} lang={lang} t={t} />
      <GuardSheet open={sheet === "guard"} onOpenChange={(o) => setSheet(o ? "guard" : null)} lang={lang} t={t} />
    </div>
  );
}
