import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./layouts/AppShell";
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
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/market" replace />} />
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
      </Routes>
    </BrowserRouter>
  );
}
