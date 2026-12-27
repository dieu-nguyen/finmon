export type SessionPhase = "Open" | "Lunch" | "Auction" | "Closed";

const WEEKEND = new Set(["Sat", "Sun"]);

/** HOSE clock in Asia/Ho_Chi_Minh. ATO and ATC are Auction. Continuous trading is Open. */
export function sessionPhase(now: Date): SessionPhase {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  if (WEEKEND.has(value("weekday"))) return "Closed";
  const minutes = Number(value("hour")) * 60 + Number(value("minute"));
  if (minutes >= 9 * 60 && minutes < 9 * 60 + 15) return "Auction";
  if (minutes >= 9 * 60 + 15 && minutes < 11 * 60 + 30) return "Open";
  if (minutes >= 11 * 60 + 30 && minutes < 13 * 60) return "Lunch";
  if (minutes >= 13 * 60 && minutes < 14 * 60 + 30) return "Open";
  if (minutes >= 14 * 60 + 30 && minutes < 14 * 60 + 45) return "Auction";
  return "Closed";
}
