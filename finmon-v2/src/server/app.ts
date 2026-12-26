import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { join } from "node:path";
import type { Env } from "../config/env.js";
import { createAuth } from "./auth.js";
import { registerRoutes } from "./registerRoutes.js";

export async function buildApp(env: Env) {
  const app = Fastify({ logger: env.NODE_ENV !== "test" });
  await app.register(cookie);
  const auth = createAuth(env);
  await registerRoutes(app, auth, env);

  const webRoot = join(process.cwd(), env.WEB_ROOT);
  await app.register(fastifyStatic, {
    root: webRoot,
    prefix: "/",
    wildcard: false,
  });

  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.status(404).send({ error: "not found" });
    }
    return reply.sendFile("index.html");
  });

  app.setErrorHandler((err, _request, reply) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    reply.status(status).send({ error: err.message });
  });

  return app;
}