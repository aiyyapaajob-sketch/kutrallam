import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import VisitorApp from "@/visitor/VisitorApp";
import AuthorityRoutes from "@/authority/AuthorityRoutes";

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" richColors offset={88} />
      <Routes>
        <Route path="/" element={<VisitorApp />} />
        <Route path="/*" element={<ClerkAuthProvider><AuthorityRoutes /></ClerkAuthProvider>} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
