function addCivilDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function todayYmd(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Default window when bounds are omitted: one year ending today (ICT calendar day). */
export function resolveWindow(from: string | null | undefined, to: string | null | undefined): [string, string] {
  const end = to ?? todayYmd();
  const start = from ?? addCivilDays(end, -365);
  return [start, end];
}