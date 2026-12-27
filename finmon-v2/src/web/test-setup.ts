import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

vi.mock("./session", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    user: { id: "test-user", email: "test@example.com", role: "admin" },
    features: {
      market: true,
      symbols: true,
      scans: true,
      trade: true,
      alerts: true,
      patterns: true,
      gallery: true,
      admin: true,
    },
    loading: false,
    refresh: async () => {},
    signOut: async () => {},
  }),
}));

afterEach(() => {
  cleanup();
});
