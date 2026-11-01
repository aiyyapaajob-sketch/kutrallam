import { ShieldCheck, TriangleAlert, OctagonX, HelpCircle } from "lucide-react";

export const STATUS_STYLE = {
  GREEN: { solid: "bg-[#0E9F6E] text-white", soft: "bg-emerald-50 border-emerald-300 text-emerald-900", icon: ShieldCheck, label: "SAFE" },
  CAUTION: { solid: "bg-[#FACC15] text-[#422006]", soft: "bg-amber-50 border-amber-300 text-amber-950", icon: TriangleAlert, label: "CAUTION" },
  CLOSED: { solid: "bg-[#DC2626] text-white", soft: "bg-red-50 border-red-300 text-red-950", icon: OctagonX, label: "CLOSED" },
  UNKNOWN: { solid: "bg-slate-500 text-white", soft: "bg-slate-100 border-slate-300 text-slate-900", icon: HelpCircle, label: "UNKNOWN" },
};

export const styleFor = (status) => STATUS_STYLE[status] || STATUS_STYLE.UNKNOWN;

export const StatusPill = ({ status, label, size = "md", testId }) => {
  const s = styleFor(status);
  const Icon = s.icon;
  const sz = size === "lg" ? "px-4 py-2 text-base gap-2" : size === "sm" ? "px-2 py-0.5 text-[11px] gap-1" : "px-3 py-1 text-xs gap-1.5";
  return (
    <span data-testid={testId} data-status={status} className={`inline-flex items-center rounded-full font-bold tracking-wide font-display ${s.solid} ${sz}`}>
      <Icon className={size === "lg" ? "h-5 w-5" : "h-3.5 w-3.5"} strokeWidth={2.5} />
      {label || s.label}
    </span>
  );
};
