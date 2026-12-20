/** Current Stitch token values. Used only when the page token is missing. */
const TOKEN_FALLBACK: Record<string, string> = {
  "--up": "#004e2d",
  "--down": "#ba1a1a",
  "--border": "#c9c4d7",
  "--text-faint": "#797586",
  "--bg-elev": "#ffffff",
  "--text": "#1a1c1c",
  "--accent": "#5b3fd4",
  "--warn": "#8a5a00",
};

export function cssVar(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || TOKEN_FALLBACK[name] || "#1a1c1c";
}
