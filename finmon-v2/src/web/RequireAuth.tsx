import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Spinner } from "./design-system";
import { useSession } from "./session";

export function RequireAuth() {
  const { user, loading } = useSession();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}