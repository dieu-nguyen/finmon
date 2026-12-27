import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseInstruments, parseOhlc, parseQuote, signHeaders } from "../src/clients/dnse.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../backend/tests/fixtures");

describe("dnse client", () => {
  it("signs requests with required headers", () => {
    const h = signHeaders("GET", "/instruments", "key", "secret");
    expect(h["x-api-key"]).toBe("key");
    expect(h.date).toBeTruthy();
    expect(h["X-Signature"]).toContain("keyId=");
  });

  it("parses instruments fixture", () => {
    const payload = JSON.parse(readFileSync(join(root, "dnse_instruments.json"), "utf8"));
    const items = parseInstruments(payload);
    expect(items.length).toBeGreaterThan(0);
    expect(items[0].ticker).toMatch(/^[A-Z0-9]+$/);
  });

  it("parses ohlc and quote fixtures", () => {
    const ohlc = JSON.parse(readFileSync(join(root, "dnse_ohlc.json"), "utf8"));
    const bars = parseOhlc(ohlc, "VHM");
    expect(bars.length).toBeGreaterThan(0);
    expect(bars[0].close).toBeGreaterThan(0);
    const quotePayload = JSON.parse(readFileSync(join(root, "dnse_quote.json"), "utf8"));
    const quote = parseQuote(quotePayload, "VHM");
    expect(quote.last).toBeGreaterThan(0);
  });
});