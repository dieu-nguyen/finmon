import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { NavIcon, PanelIcon, UserIcon } from "../design-system/icons";
import { HeaderSearch } from "./HeaderSearch";
import { IndexTape, SessionMark, useMarketSummary } from "./MarketStrip";
import logo from "../assets/logo.png";

const NAV: { to: string; label: string; icon: "market" | "trade" | "alerts" | "patterns" | "scans" }[] = [
  { to: "/market", label: "Market", icon: "market" },
  { to: "/scans", label: "Scan", icon: "scans" },
  { to: "/trade", label: "Trade", icon: "trade" },
  { to: "/alerts", label: "Alert", icon: "alerts" },
  { to: "/patterns", label: "Pattern", icon: "patterns" },
];

export function AppShell() {
  const { summary, failed } = useMarketSummary();
  const path = useLocation().pathname;
  const [navOpen, setNavOpen] = useState(true);
  return (
    <div className="app">
      <header className="app-header">
        {navOpen ? null : (
          <button type="button" className="nav-toggle" aria-label="Open navigation" onClick={() => setNavOpen(true)}>
            <PanelIcon direction="right" />
          </button>
        )}
        <div className="brand">
          <img className="brand-mark" src={logo} alt="finmon" />
        </div>
        <IndexTape summary={summary} failed={failed} />
        <div className="header-side">
          <SessionMark asOf={summary?.as_of ?? null} />
          <HeaderSearch />
          <span className="header-rule" aria-hidden="true" />
          <button type="button" className="user-placeholder" aria-label="Account">
            <UserIcon />
          </button>
        </div>
      </header>
      <div className={navOpen ? "app-body" : "app-body nav-closed"}>
        {navOpen ? (
          <nav className="nav">
            <div className="nav-tools">
              <button type="button" className="nav-toggle" aria-label="Close navigation" onClick={() => setNavOpen(false)}>
                <PanelIcon direction="left" />
              </button>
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
        ) : null}
        <main className="shell-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
