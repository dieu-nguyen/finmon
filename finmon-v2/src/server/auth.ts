import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import type { Env } from "../config/env.js";
import { getDb } from "../db/client.js";
import * as schema from "../db/schema.js";

export function createAuth(env: Env) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
        }
      : undefined;

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "mysql",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    socialProviders: google ? { google } : {},
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      // Role changes and deactivation must apply on the next request, so sessions are read from the database every time.
      cookieCache: { enabled: false },
    },
    plugins: [
      admin({
        impersonationSessionDuration: 60 * 60,
      }),
    ],
    user: {
      additionalFields: {
        role: { type: "string", defaultValue: "user", input: false },
        status: { type: "string", defaultValue: "active", input: false },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;