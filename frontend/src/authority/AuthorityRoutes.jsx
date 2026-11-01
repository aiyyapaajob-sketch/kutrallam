import { useEffect, useState } from "react";
import { Routes, Route, Navigate, Link } from "react-router-dom";
import { Show, SignIn, SignUp, UserButton } from "@clerk/react";
import { ShieldAlert, Lock, Hourglass } from "lucide-react";
import { useAuthApi } from "./useAuthApi";
import { errMsg } from "@/lib/api";
import Dashboard from "./Dashboard";

const BrandPanel = () => (
  <div className="hidden lg:flex flex-col justify-between bg-[#0B1B3A] text-white p-12 rg-stripes">
    <div className="flex items-center gap-3">
      <ShieldAlert className="h-9 w-9 text-[#FACC15]" />
      <span className="font-display text-2xl font-bold">RockGuard AI</span>
    </div>
    <div>
      <h1 className="font-display text-4xl font-extrabold leading-tight">Authority Command Console</h1>
      <p className="mt-4 text-slate-300 max-w-md">Courtallam Waterfalls safety operations. Authorised personnel only. All actions are recorded in the audit history.</p>
    </div>
    <p className="text-xs text-slate-400">Prototype · sensor readings are simulated.</p>
  </div>
);

const AuthPage = ({ children }) => (
  <div className="min-h-screen grid lg:grid-cols-2">
    <BrandPanel />
    <div className="flex items-center justify-center p-6 bg-slate-50">{children}</div>
  </div>
);

const Landing = () => (
  <div className="min-h-screen bg-[#0B1B3A] text-white flex items-center justify-center p-6" data-testid="authority-landing">
    <div className="max-w-md w-full bg-white/5 border border-white/10 rounded-3xl p-8">
      <Lock className="h-10 w-10 text-[#FACC15]" />
      <h1 className="font-display text-3xl font-bold mt-4">Authority access only</h1>
      <p className="text-slate-300 mt-2">Sign in with an approved staff account to view sensors, manage alerts and change zone statuses.</p>
      <Link to="/sign-in" data-testid="authority-login-button" className="mt-6 h-12 rounded-xl bg-[#FACC15] text-[#0B1B3A] font-bold flex items-center justify-center">Sign in</Link>
      <Link to="/" data-testid="authority-back-visitor" className="mt-3 block text-center text-sm text-slate-300 underline">Go to the visitor safety page</Link>
    </div>
  </div>
);

const Gate = () => {
  const api = useAuthApi();
  const [me, setMe] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api.get("/me").then(setMe).catch((e) => setErr(errMsg(e, "Could not load your account")));
  }, [api]);
  if (err) return <div className="p-10" data-testid="authority-error">{err}</div>;
  if (!me) return <div className="min-h-screen grid place-items-center text-slate-500" data-testid="authority-loading">Loading console…</div>;
  if (me.role === "pending") {
    return (
      <div className="min-h-screen bg-slate-50 grid place-items-center p-6" data-testid="authority-pending">
        <div className="max-w-md bg-white rounded-3xl border p-8 text-center">
          <Hourglass className="h-10 w-10 mx-auto text-amber-500" />
          <h1 className="font-display text-2xl font-bold mt-3">Waiting for approval</h1>
          <p className="text-slate-600 mt-2">Your account ({me.email}) has no access yet. An admin must assign you a role before you can view the dashboard.</p>
          <div className="mt-6 flex justify-center"><UserButton /></div>
        </div>
      </div>
    );
  }
  return <Dashboard me={me} />;
};

export default function AuthorityRoutes() {
  return (
    <Routes>
      <Route path="/authority/*" element={<><Show when="signed-in"><Gate /></Show><Show when="signed-out"><Landing /></Show></>} />
      <Route path="/sign-in/*" element={<AuthPage><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp fallbackRedirectUrl="/authority" /></AuthPage>} />
      <Route path="/sign-up/*" element={<AuthPage><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/authority" /></AuthPage>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
