import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Camera, X, CheckCircle2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { API, getLocalId, fmtTime } from "@/lib/api";
import { zoneName } from "@/lib/i18n";

const TYPES = ["rockfall", "flood", "slippery", "injury", "other"];
const MAX = 5 * 1024 * 1024;

async function compressImage(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.8));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export const ReportSheet = ({ open, onOpenChange, zones, lang, t }) => {
  const [zoneId, setZoneId] = useState("");
  const [type, setType] = useState("rockfall");
  const [desc, setDesc] = useState("");
  const [photo, setPhoto] = useState(null);
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [mine, setMine] = useState([]);
  const visitorId = getLocalId("rg_visitor_id");

  const loadMine = () => axios.get(`${API}/public/reports/mine`, { params: { visitor_id: visitorId }, timeout: 8000 }).then((r) => setMine(r.data)).catch(() => {});
  useEffect(() => {
    if (open) {
      setDone(false);
      loadMine();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickPhoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) return setErrors((x) => ({ ...x, photo: t("err_photo") }));
    const c = await compressImage(f);
    if (c.size > MAX) return setErrors((x) => ({ ...x, photo: t("err_photo") }));
    setErrors((x) => ({ ...x, photo: null }));
    setPhoto(c);
  };

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!zoneId) errs.zone = t("err_zone");
    if (desc.trim().length < 10) errs.desc = t("err_desc");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const fd = new FormData();
    fd.append("zone_id", zoneId);
    fd.append("hazard_type", type);
    fd.append("description", desc.trim());
    fd.append("visitor_id", visitorId);
    if (photo) fd.append("photo", photo);
    setSending(true);
    try {
      await axios.post(`${API}/public/reports`, fd, { timeout: 45000 });
      setDone(true);
      setDesc("");
      setPhoto(null);
      toast.success(t("report_ok"));
      loadMine();
    } catch (err) {
      const d = err?.response?.data?.detail;
      setErrors({ submit: typeof d === "string" ? `${t("report_fail")} (${d})` : t("report_fail") });
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-3xl" data-testid="hazard-report-sheet">
        <div className="max-w-md mx-auto">
          <SheetHeader className="text-start">
            <SheetTitle className="font-display text-xl">{t("report_title")}</SheetTitle>
            <SheetDescription>{t("report_intro")}</SheetDescription>
          </SheetHeader>
          {done && (
            <div data-testid="report-success" className="mt-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 p-3 flex gap-2 font-semibold">
              <CheckCircle2 className="h-5 w-5 shrink-0" /> {t("report_ok")}
            </div>
          )}
          <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
            <label className="block">
              <span className="font-semibold">{t("field_zone")} *</span>
              <select data-testid="report-zone-select" value={zoneId} onChange={(e) => setZoneId(e.target.value)} className="mt-1 w-full h-12 rounded-xl border-2 border-slate-300 px-3 text-base bg-white">
                <option value="">{t("choose_zone")}</option>
                {zones.map((z) => <option key={z.id} value={z.id}>{zoneName(z, lang)}</option>)}
              </select>
              {errors.zone && <span data-testid="report-error-zone" className="text-sm text-red-700 font-semibold">{errors.zone}</span>}
            </label>
            <div>
              <span className="font-semibold">{t("field_type")}</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {TYPES.map((ty) => (
                  <button type="button" key={ty} data-testid={`report-type-${ty}`} onClick={() => setType(ty)}
                    className={`h-12 rounded-xl border-2 font-semibold text-sm transition-colors ${type === ty ? "bg-[#0B1B3A] text-white border-[#0B1B3A]" : "bg-white border-slate-300"}`}>
                    {t(`type_${ty}`)}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="font-semibold">{t("field_desc")} *</span>
              <textarea data-testid="report-description-input" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={1000} rows={3}
                placeholder={t("desc_ph")} className="mt-1 w-full rounded-xl border-2 border-slate-300 p-3 text-base" />
              {errors.desc && <span data-testid="report-error-desc" className="text-sm text-red-700 font-semibold">{errors.desc}</span>}
            </label>
            <div>
              <span className="font-semibold">{t("field_photo")}</span>
              {photo ? (
                <div className="mt-2 flex items-center gap-3">
                  <img src={URL.createObjectURL(photo)} alt="" className="h-20 w-20 object-cover rounded-xl" data-testid="report-photo-preview" />
                  <button type="button" data-testid="report-photo-remove" onClick={() => setPhoto(null)} className="h-11 px-4 rounded-xl border-2 border-slate-300 flex items-center gap-1 font-semibold">
                    <X className="h-4 w-4" /> {t("photo_remove")}
                  </button>
                </div>
              ) : (
                <label className="mt-2 h-12 rounded-xl border-2 border-dashed border-slate-400 flex items-center justify-center gap-2 font-semibold cursor-pointer">
                  <Camera className="h-5 w-5" /> {t("photo_add")}
                  <input data-testid="report-photo-input" type="file" accept="image/*" capture="environment" className="sr-only" onChange={pickPhoto} />
                </label>
              )}
              {errors.photo && <span data-testid="report-error-photo" className="text-sm text-red-700 font-semibold">{errors.photo}</span>}
            </div>
            {errors.submit && <p data-testid="report-error" className="rounded-xl bg-red-50 border border-red-300 text-red-800 p-3 text-sm font-semibold">{errors.submit}</p>}
            <button type="submit" disabled={sending} data-testid="hazard-report-submit" className="w-full h-14 rounded-2xl bg-[#DC2626] text-white font-display text-lg font-bold disabled:opacity-60">
              {sending ? t("sending") : t("submit")}
            </button>
          </form>
          {mine.length > 0 && (
            <div className="mt-6 pb-4" data-testid="my-reports-list">
              <p className="font-semibold mb-2">{t("my_reports")}</p>
              {mine.map((r) => (
                <div key={r.id} className="flex justify-between text-sm py-2 border-b">
                  <span>{t(`type_${r.hazard_type}`)} · {r.zone_name}</span>
                  <span className="text-slate-500">{t(r.status === "reviewed" ? "rep_reviewed" : "rep_new")} · {fmtTime(r.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
