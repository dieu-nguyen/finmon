import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  STANDARD_BALANCE_MAP,
  STANDARD_CASHFLOW_MAP,
  STANDARD_INCOME_MAP,
  parseFixtureOverview,
  parseFixtureStatement,
} from "../src/clients/vietcap.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

function load(name: string): unknown {
  return JSON.parse(readFileSync(join(fixtureDir, name), "utf8"));
}

describe("vietcap mapping", () => {
  it("maps VHM overview fields", () => {
    const row = parseFixtureOverview(load("vietcap_vhm_company.json"));
    expect(row.organ_name).toContain("Vinhomes");
    expect(row.issue_share).toBe(8214824008);
    expect(row.sector).toBe("Real Estate");
    expect(row.listing_date).toBe("2018-05-17");
  });

  it("pivots income statement codes", () => {
    const rows = parseFixtureStatement(load("vietcap_vhm_income.json"), STANDARD_INCOME_MAP);
    const sales = rows.find((r) => r.item_id === "net_sales");
    expect(sales).toBeTruthy();
    expect(sales?.["2018"]).toBeGreaterThan(0);
    const eps = rows.find((r) => r.item_id === "eps_basic_vnd");
    expect(eps?.["2018"]).toBe(4503);
  });

  it("pivots balance and cashflow", () => {
    const balance = parseFixtureStatement(load("vietcap_vhm_balance.json"), STANDARD_BALANCE_MAP);
    expect(balance.some((r) => r.item_id === "total_assets")).toBe(true);
    const cash = parseFixtureStatement(load("vietcap_vhm_cashflow.json"), STANDARD_CASHFLOW_MAP);
    expect(cash.some((r) => r.item_id === "cash_and_cash_equivalents_at_the_end_of_period")).toBe(true);
  });
});