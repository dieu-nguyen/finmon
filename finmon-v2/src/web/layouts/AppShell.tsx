import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useSession } from "../session";
import { NavIcon, PanelIcon, UserIcon } from "../design-system/icons";
import { HeaderSearch } from "./HeaderSearch";
import { IndexTape, SessionMark, useMarketSummary } from "./MarketStrip";
import logo from "../assets/logo.png";

const NAV_MIN = 160;
const NAV_MAX = 360;
const NAV_DEFAULT = 224;
const NAV_WIDTH_KEY = "finmon-nav-width";

function clampNavWidth(width: number): number {
  return Math.min(NAV_MAX, Math.max(NAV_MIN, Math.round(width)));
}

function readNavWidth(): number {
  try {
    const stored = Number(localStorage.getItem(NAV_WIDTH_KEY));
    if (Number.isFinite(stored) && stored > 0) return clampNavWidth(stored);
  } catch {
    /* private mode */
  }
  return NAV_DEFAULT;
}

const NAV: { to: string; label: string; icon: "market" | "trade" | "alerts" | "patterns" | "scans" }[] = [
  { to: "/market", label: "Market", icon: "market" },
  { to: "/scans", label: "Scan", icon: "scans" },
  { to: "/trade", label: "Trade", icon: "trade" },
  { to: "/alerts", label: "Alert", icon: "alerts" },
  { to: "/patterns", label: "Pattern", icon: "patterns" },
];

const NAV_KEYS: Record<string, string> = {
  "/market": "market",
  "/scans": "scans",
  "/trade": "trade",
  "/alerts": "alerts",
  "/patterns": "patterns",
};

export function AppShell() {
  const { features, user, signOut } = useSession();
  const { summary, failed } = useMarketSummary();
  const path = useLocation().pathname;
  const [navOpen, setNavOpen] = useState(true);
  const [navWidth, setNavWidth] = useState(readNavWidth);
  const dragRef = useRef<(() => void) | null>(null);

  const resizeTo = (width: number) => {
    const next = clampNavWidth(width);
    setNavWidth(next);
    try {
      localStorage.setItem(NAV_WIDTH_KEY, String(next));
    } catch {
      /* private mode */
    }
  };

  useEffect(() => () => dragRef.current?.(), []);

  const onResizeMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!navOpen || event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = navWidth;
    const move = (ev: MouseEvent) => resizeTo(startWidth + ev.clientX - startX);
    const stop = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", stop);
      document.body.classList.remove("nav-resizing");
      dragRef.current = null;
    };
    dragRef.current?.();
    dragRef.current = stop;
    document.body.classList.add("nav-resizing");
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", stop);
  };

  const onResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!navOpen) return;
    const step = event.shiftKey ? 24 : 8;
    if (event.key === "ArrowLeft") resizeTo(navWidth - step);
    else if (event.key === "ArrowRight") resizeTo(navWidth + step);
    else return;
    event.preventDefault();
  };

  return (
    <div className="app">
      <header className="app-header">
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
      <div className={navOpen ? "app-body" : "app-body nav-collapsed"} style={{ "--nav-w": `${navWidth}px` } as CSSProperties}>
        <nav className="nav">
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={navOpen}
            aria-label={navOpen ? "Collapse navigation" : "Expand navigation"}
            onClick={() => setNavOpen((open) => !open)}
          >
            <PanelIcon direction={navOpen ? "left" : "right"} />
          </button>
          {navOpen ? (
            <div
              className="nav-resize"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize navigation"
              aria-valuemin={NAV_MIN}
              aria-valuemax={NAV_MAX}
              aria-valuenow={navWidth}
              tabIndex={0}
              onMouseDown={onResizeMouseDown}
              onKeyDown={onResizeKeyDown}
            />
          ) : null}
          {NAV.filter((item) => features[NAV_KEYS[item.to] ?? ""] !== false).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              title={item.label}
              className={({ isActive }) => (isActive || (item.to === "/market" && path.startsWith("/symbol")) ? "nav-link active" : "nav-link")}
            >
              <NavIcon name={item.icon} />
              <span className="nav-label">{item.label}</span>
            </NavLink>
          ))}
          {features.admin !== false && user?.role === "admin" ? (
            <NavLink to="/admin/monitoring" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
              <span className="nav-label">Admin</span>
            </NavLink>
          ) : null}
          <Link to="/settings" className="nav-link">
            <span className="nav-label">Settings</span>
          </Link>
          <button type="button" className="nav-link text-btn" onClick={() => signOut()}>
            <span className="nav-label">Sign out</span>
          </button>
        </nav>
        <main className="shell-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
