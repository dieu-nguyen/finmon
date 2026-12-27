import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./layouts/AppShell";
import { RequireAuth } from "./RequireAuth";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { Settings } from "./pages/Settings";
import { AdminMonitoring } from "./pages/admin/Monitoring";
import { Gallery } from "./pages/Gallery";
import { Market } from "./pages/Market";
import { Alerts } from "./pages/Alerts";
import { Compare } from "./pages/Compare";
import { PatternLesson } from "./pages/PatternLesson";
import { Patterns } from "./pages/Patterns";
import { Scans } from "./pages/Scans";
import { SymbolPage } from "./pages/Symbol";
import { Trade } from "./pages/Trade";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/market" replace />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/admin/monitoring" element={<AdminMonitoring />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/market" element={<Market />} />
          <Route path="/trade" element={<Trade />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/patterns" element={<Patterns />} />
          <Route path="/patterns/:patternId" element={<PatternLesson />} />
          <Route path="/scans" element={<Scans />} />
          <Route path="/scans/:patternId/compare/:ticker" element={<Compare />} />
          <Route path="/symbol/:ticker" element={<SymbolPage />} />
        </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
