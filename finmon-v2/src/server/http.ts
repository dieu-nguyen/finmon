import type { FastifyRequest } from "fastify";
import type { SessionUser } from "./session.js";

export function httpError(statusCode: number, message: string): Error {
  return Object.assign(new Error(message), { statusCode });
}

export function userOf(request: FastifyRequest): SessionUser {
  const user = (request as FastifyRequest & { finmonUser?: SessionUser }).finmonUser;
  if (!user) throw httpError(401, "unauthorized");
  return user;
}

export function tickerParam(request: FastifyRequest): string {
  return String((request.params as { ticker?: string }).ticker ?? "")
    .trim()
    .toUpperCase();
}

export function queryOf(request: FastifyRequest): Record<string, string | undefined> {
  return request.query as Record<string, string | undefined>;
}

export function optionalInt(raw: string | undefined, name: string, min = 0): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) throw httpError(400, `invalid ${name}`);
  return n;
}

export function optionalDay(raw: string | undefined, name: string): string | null {
  if (raw == null || raw === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw httpError(400, `invalid ${name}`);
  return raw;
}
