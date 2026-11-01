import { useEffect, useRef, useState } from "react";
import { Bot, Send } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { API, getLocalId } from "@/lib/api";

export const GuardSheet = ({ open, onOpenChange, lang, t }) => {
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  const sessionId = getLocalId("rg_guard_session");

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);

  const ask = async (text) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);
    setMsgs((m) => [...m, { role: "visitor", text: q }, { role: "guard", text: "" }]);
    const append = (s) => setMsgs((m) => {
      const c = [...m];
      c[c.length - 1] = { ...c[c.length - 1], text: c[c.length - 1].text + s };
      return c;
    });
    try {
      const res = await fetch(`${API}/public/guard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, message: q, lang }),
      });
      if (!res.ok || !res.body) throw new Error("bad");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let got = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop();
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const ev = JSON.parse(p.slice(6));
          if (ev.delta) { got = true; append(ev.delta); }
          if (ev.error && !got) append(t("guard_err"));
        }
      }
      if (!got) append("");
    } catch {
      append(t("guard_err"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[88vh] flex flex-col rounded-t-3xl p-0" data-testid="guard-ai-sheet">
        <div className="max-w-md w-full mx-auto flex flex-col h-full">
          <SheetHeader className="text-start p-5 pb-3 border-b">
            <SheetTitle className="font-display text-xl flex items-center gap-2"><Bot className="h-6 w-6 text-[#0B1B3A]" /> {t("guard_title")}</SheetTitle>
            <SheetDescription className="text-xs">{t("guard_note")}</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4 space-y-3" data-testid="guard-ai-messages">
            <div className="bg-slate-100 rounded-2xl rounded-tl-sm p-3 text-sm">{t("guard_intro")}</div>
            {msgs.length === 0 && (
              <div className="flex flex-col gap-2">
                {["guard_q1", "guard_q2"].map((k) => (
                  <button key={k} data-testid={`guard-suggestion-${k}`} onClick={() => ask(t(k))} className="text-start text-sm font-semibold rounded-xl border-2 border-slate-300 px-3 py-3">
                    {t(k)}
                  </button>
                ))}
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} data-testid={`guard-msg-${m.role}-${i}`}
                className={`p-3 text-sm rounded-2xl whitespace-pre-line max-w-[88%] ${m.role === "visitor" ? "ms-auto bg-[#0B1B3A] text-white rounded-tr-sm" : "bg-slate-100 rounded-tl-sm"}`}>
                {m.text || <span className="rg-blink">…</span>}
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <form className="p-3 border-t flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
            <input data-testid="guard-ai-chat-input" value={input} onChange={(e) => setInput(e.target.value)} maxLength={500}
              placeholder={t("guard_ph")} className="flex-1 h-12 rounded-xl border-2 border-slate-300 px-3 text-base" />
            <button data-testid="guard-ai-chat-submit" disabled={busy || !input.trim()} aria-label={t("guard_send")} className="h-12 w-12 rounded-xl bg-[#0B1B3A] text-white grid place-items-center disabled:opacity-50">
              <Send className="h-5 w-5" />
            </button>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  );
};
