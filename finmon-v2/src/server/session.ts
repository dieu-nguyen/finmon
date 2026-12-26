import type { FastifyRequest } from "fastify";
import type { Auth } from "./auth.js";

export type SessionUser = {
  id: string;
  email: string;
  role: string;
  status: string;
};

export async function getSessionUser(auth: Auth, request: FastifyRequest): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers: request.headers as HeadersInit });
  if (!session?.user) return null;
  const u = session.user as SessionUser & { role?: string; status?: string };
  if (u.status === "deactivated") return null;
  return {
    id: u.id,
    email: u.email,
    role: u.role ?? "user",
    status: u.status ?? "active",
  };
}

export async function requireUser(auth: Auth, request: FastifyRequest): Promise<SessionUser> {
  const user = await getSessionUser(auth, request);
  if (!user) throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
  return user;
}

export async function requireAdmin(auth: Auth, request: FastifyRequest): Promise<SessionUser> {
  const user = await requireUser(auth, request);
  if (user.role !== "admin") throw Object.assign(new Error("forbidden"), { statusCode: 403 });
  return user;
}