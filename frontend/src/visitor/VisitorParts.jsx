import { Phone, Radio, WifiOff, Mountain, Waves, AlertOctagon, Megaphone, ShieldAlert, Clock } from "lucide-react";
import { LANGS, zoneName, hazardKey } from "@/lib/i18n";
import { fmtTime } from "@/lib/api";
import { styleFor } from "@/components/StatusPill";

export const VisitorHeader = ({ lang, setLang, t }) => (
  <header className="sticky top-0 z-30 bg-[#0B1B3A] text-white shadow-lg">
    <div className="max-w-md mx-auto px-4 py-3 flex items-center gap-3">
      <div className="h-10 w-10 rounded-xl bg-white/10 grid place-items-center shrink-0">
        <ShieldAlert className="h-6 w-6 text-[#FACC15]" />
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-base font-bold leading-tight truncate" data-testid="visitor-app-title">{t("app_title")}</h1>
        <p className="text-[11px] text-slate-300 truncate">{t("place")}</p>
      </div>
      <select
        aria-label={t("language")}
        data-testid="visitor-language-selector"
        value={lang}
        onChange={(e) => setLang(e.target.value)}
        className="h-10 max-w-[108px] rounded-lg bg-white/10 border border-white/20 text-sm px-1.5 text-white"
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code} className="text-slate-900">{l.label}</option>
        ))}
      </select>
      <a href="tel:112" data-testid="visitor-call-112" className="h-10 px-3 rounded-lg bg-[#DC2626] font-bold text-sm flex items-center gap-1 shrink-0">
        <Phone className="h-4 w-4" /> 112
      </a>
    </div>
  </header>
);

export const ConnectionBar = ({ live, syncTime, hasData, t }) => {
  if (live) {
    return (
      <div data-testid="visitor-connection-status" data-state="live" className="flex items-center gap-2 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
        <Radio className="h-4 w-4 rg-blink" /> {t("live")} · {t("updated")} <span className="font-mono-num">{fmtTime(new Date(syncTime).toISOString())}</span>
      </div>
    );
  }
  if (!hasData) {
    return (
      <div data-testid="visitor-connection-status" data-state="connecting" className="text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl px-3 py-3">
        {t("connecting")}
      </div>
    );
  }
  return (
    <div data-testid="visitor-connection-status" data-state="offline" role="alert" className="rounded-xl bg-[#7C2D12] text-white px-4 py-3">
      <p className="font-bold flex items-center gap-2"><WifiOff className="h-5 w-5" /> {t("offline_title")}</p>
      <p className="text-sm mt-1 text-orange-100">{t("offline_body", { time: syncTime ? fmtTime(new Date(syncTime).toISOString()) : "—" })}</p>
    </div>
  );
};

const HazardIcon = ({ hazard, className }) => (hazard === "flash_flood" ? <Waves className={className} /> : hazard === "rockfall" ? <Mountain className={className} /> : <AlertOctagon className={className} />);

export const EmergencyBanner = ({ zone, lang, t, isNew }) => {
  const h = hazardKey(zone.hazard_type);
  const steps = h === "other" ? [1, 2] : [1, 2, 3];
  return (
    <section
      data-testid={`emergency-closed-banner-${zone.id}`}
      data-hazard={h}
      role="alert"
      className={`rg-rise relative overflow-hidden rounded-2xl bg-[#B91C1C] text-white p-5 ${isNew ? "rg-pulse" : ""}`}
    >
      <div className="absolute inset-0 rg-stripes pointer-events-none" />
      <div className="relative">
        {isNew && (
          <span data-testid={`emergency-new-chip-${zone.id}`} className="inline-block mb-2 rounded-full bg-[#FACC15] text-[#422006] text-xs font-extrabold px-3 py-1 rg-blink">
            {t("new_alert")}
          </span>
        )}
        <div className="flex items-start gap-3">
          <HazardIcon hazard={h} className="h-10 w-10 shrink-0" />
          <div className="min-w-0">
            <p className="font-display text-2xl font-extrabold tracking-tight">{t("closed_banner")}</p>
            <p className="text-lg font-bold" data-testid={`emergency-zone-name-${zone.id}`}>{zoneName(zone, lang)}</p>
            <p className="font-semibold text-red-100">{t(`hazard_${h}`)}</p>
            <p className="text-sm text-red-100 flex items-center gap-1 mt-1"><Clock className="h-4 w-4" /> {t("since")} {fmtTime(zone.status_changed_at)}</p>
          </div>
        </div>
        {zone.note && <p className="mt-3 bg-black/20 rounded-lg p-3 text-sm" data-testid={`emergency-note-${zone.id}`}>{zone.note}</p>}
        <ol className="mt-4 space-y-2" data-testid={`emergency-instructions-${zone.id}`}>
          {steps.map((n) => (
            <li key={n} className="flex gap-3 items-start bg-white text-red-950 rounded-xl p-3 font-semibold text-base">
              <span className="h-7 w-7 rounded-full bg-[#B91C1C] text-white grid place-items-center text-sm shrink-0">{n}</span>
              {t(`instr_${h}_${n}`)}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};

export const WarningCard = ({ alert, zone, lang, t }) => {
  const critical = alert.severity === "critical";
  return (
    <div data-testid={`visitor-sensor-warning-${alert.id}`} data-type={alert.type}
      className={`rounded-2xl border-2 p-4 ${critical ? "border-red-500 bg-red-50 text-red-950" : "border-amber-400 bg-amber-50 text-amber-950"}`}>
      <div className="flex items-center gap-2">
        <HazardIcon hazard={alert.type} className="h-6 w-6" />
        <span className={`text-[11px] font-extrabold rounded-full px-2 py-0.5 ${critical ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950"}`}>{t(`sev_${alert.severity}`)}</span>
      </div>
      <p className="font-display font-bold text-lg mt-2">{t(`alert_${alert.type}`)}</p>
      <p className="text-sm"><b>{t("affected_zone")}:</b> {zone ? zoneName(zone, lang) : alert.zone_name}</p>
      <p className="text-sm"><b>{t("warning_time")}:</b> <span className="font-mono-num">{fmtTime(alert.last_triggered_at)}</span></p>
      <p className="text-sm mt-2 font-semibold">{t(alert.status === "acknowledged" ? "alert_acknowledged" : "alert_active")}</p>
    </div>
  );
};

export const AnnouncementCard = ({ a }) => (
  <div data-testid={`visitor-announcement-${a.id}`} className={`rounded-2xl p-4 border-l-8 bg-white shadow-sm ${a.severity === "emergency" ? "border-red-600" : a.severity === "warning" ? "border-amber-400" : "border-sky-500"}`}>
    <p className="font-display font-bold text-base flex items-center gap-2"><Megaphone className="h-5 w-5 shrink-0" /> {a.title}</p>
    <p className="text-sm mt-1 whitespace-pre-line text-slate-700">{a.message}</p>
    <p className="text-xs mt-2 text-slate-500 font-mono-num">{fmtTime(a.created_at)}</p>
  </div>
);

export const ZoneCard = ({ zone, lang, t, live }) => {
  const st = ["GREEN", "CAUTION", "CLOSED"].includes(zone.status) ? zone.status : "UNKNOWN";
  const s = styleFor(st);
  const Icon = s.icon;
  return (
    <div data-testid={`zone-status-card-${zone.id}`} data-status={st} className={`rounded-2xl border-2 overflow-hidden flex ${s.soft}`}>
      <div className={`w-28 shrink-0 flex flex-col items-center justify-center gap-1 py-4 ${s.solid}`}>
        <Icon className="h-8 w-8" strokeWidth={2.5} />
        <span className="text-[11px] font-extrabold text-center leading-tight px-1 break-words max-w-full" data-testid={`zone-status-label-${zone.id}`}>{t(`status_${st}`)}</span>
      </div>
      <div className="p-3 min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="font-display font-bold text-base leading-snug">{zoneName(zone, lang)}</p>
          {!live && <span data-testid={`zone-not-live-${zone.id}`} className="text-[10px] font-bold bg-slate-800 text-white rounded px-1.5 py-0.5 shrink-0">{t("not_live")}</span>}
        </div>
        <p className="text-sm mt-1">{t(`desc_${st}`)}</p>
        {st !== "GREEN" && zone.hazard_type && zone.hazard_type !== "none" && <p className="text-xs font-semibold mt-1">{t(`hazard_${hazardKey(zone.hazard_type)}`)}</p>}
        {zone.note && st !== "CLOSED" && <p className="text-xs mt-1 opacity-80">{zone.note}</p>}
        <p className="text-[11px] mt-1 opacity-70 font-mono-num">{t("since")} {fmtTime(zone.status_changed_at)}</p>
      </div>
    </div>
  );
};
