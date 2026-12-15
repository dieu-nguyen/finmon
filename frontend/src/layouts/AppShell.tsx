import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { NavIcon } from "../design-system/icons";
import { api, type Health } from "../api";
import { IndexTape, MarketStrip, SessionMark, useMarketSummary } from "./MarketStrip";
import logo from "../assets/logo.png";

const NAV: { to: string; label: string; icon: "market" | "trade" | "alerts" | "patterns" | "scans" }[] = [
  { to: "/market", label: "Market", icon: "market" },
  { to: "/trade", label: "Trade", icon: "trade" },
  { to: "/alerts", label: "Alerts", icon: "alerts" },
  { to: "/patterns", label: "Patterns", icon: "patterns" },
  { to: "/scans", label: "Scans", icon: "scans" },
];

export function AppShell() {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
  }, []);
  const status = health?.status ?? "error";
  const kind = status === "ok" ? "up" : status === "stale" || status === "unconfigured" ? "warn" : "down";
  const { summary, failed } = useMarketSummary();
  const path = useLocation().pathname;
  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <img className="brand-mark" src={logo} alt="" />
          <strong className="wordmark">finmon</strong>
        </div>
        <IndexTape summary={summary} />
        <div className="header-side">
          <SessionMark asOf={summary?.as_of ?? null} />
          <span className={`status-dot ${kind}`} title={status} aria-label={status} />
        </div>
      </header>
      <MarketStrip summary={summary} failed={failed} />
      <div className="app-body">
        <nav className="nav">
          <div className="nav-brand">
            <div className="nav-kicker">Terminal</div>
            <div className="nav-sub">Vietnam Market</div>
          </div>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => (isActive || (item.to === "/market" && path.startsWith("/symbol")) ? "nav-link active" : "nav-link")}
            >
              <NavIcon name={item.icon} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <main className="shell-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
