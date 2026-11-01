import { useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download, Printer } from "lucide-react";

export const QrView = () => {
  const ref = useRef(null);
  const visitorUrl = `${window.location.origin}/`;
  const download = () => {
    const canvas = ref.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "rockguard-visitor-qr.png";
    a.click();
  };
  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <div className="bg-white rounded-2xl border shadow-sm p-8 flex flex-col items-center text-center" data-testid="qr-card">
        <p className="font-display text-2xl font-bold text-[#0B1B3A]">Scan for live safety status</p>
        <p className="text-sm text-slate-500 mt-1">Courtallam Waterfalls · RockGuard AI</p>
        <div ref={ref} className="mt-6 p-4 rounded-2xl border-4 border-[#0B1B3A]" data-testid="qr-code">
          <QRCodeCanvas value={visitorUrl} size={240} level="M" includeMargin />
        </div>
        <p className="mt-4 font-mono-num text-sm break-all" data-testid="qr-visitor-url">{visitorUrl}</p>
        <div className="flex gap-2 mt-4">
          <button data-testid="qr-download-btn" onClick={download} className="h-10 px-4 rounded-lg bg-[#0B1B3A] text-white font-bold text-sm inline-flex items-center gap-2"><Download className="h-4 w-4" /> Download PNG</button>
          <button data-testid="qr-print-btn" onClick={() => window.print()} className="h-10 px-4 rounded-lg border-2 font-bold text-sm inline-flex items-center gap-2"><Printer className="h-4 w-4" /> Print</button>
        </div>
      </div>
      <div className="bg-white rounded-2xl border shadow-sm p-6 space-y-3 text-sm">
        <h2 className="font-display font-bold text-lg text-[#0B1B3A]">Links</h2>
        <p><b>Visitor app (public, read-only):</b> <span className="font-mono-num break-all">{visitorUrl}</span></p>
        <p><b>Authority console (sign-in required):</b> <span className="font-mono-num break-all">{window.location.origin}/authority</span></p>
        <p className="text-slate-500">Visitors need no installation or login. They can view statuses, report hazards and ask Guard, but cannot change any official status.</p>
      </div>
    </div>
  );
};
