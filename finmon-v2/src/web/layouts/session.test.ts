import { describe, expect, it } from "vitest";
import { sessionPhase } from "./session";

describe("HOSE session phase", () => {
  const friday = "2026-10-23";
  const at = (time: string) => sessionPhase(new Date(`${friday}T${time}:00Z`));

  it("follows the Ho Chi Minh clock", () => {
    expect(at("01:59")).toBe("Closed");
    expect(at("02:00")).toBe("Auction");
    expect(at("02:14")).toBe("Auction");
    expect(at("02:15")).toBe("Open");
    expect(at("04:29")).toBe("Open");
    expect(at("04:30")).toBe("Lunch");
    expect(at("05:59")).toBe("Lunch");
    expect(at("06:00")).toBe("Open");
    expect(at("07:29")).toBe("Open");
    expect(at("07:30")).toBe("Auction");
    expect(at("07:44")).toBe("Auction");
    expect(at("07:45")).toBe("Closed");
  });

  it("stays closed on the weekend", () => {
    expect(sessionPhase(new Date("2026-10-24T03:00:00Z"))).toBe("Closed");
    expect(sessionPhase(new Date("2026-10-25T03:00:00Z"))).toBe("Closed");
  });
});
