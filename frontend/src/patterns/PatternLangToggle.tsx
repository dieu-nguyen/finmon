import { Button } from "../design-system";
import type { PatternLang } from "./patternLang";

export function PatternLangToggle({ lang, onLang }: { lang: PatternLang; onLang: (lang: PatternLang) => void }) {
  const next = lang === "vi" ? "en" : "vi";
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={lang === "vi" ? "Switch to English" : "Chuyển sang tiếng Việt"}
      aria-pressed={lang === "vi"}
      onClick={() => onLang(next)}
    >
      {lang === "vi" ? "English" : "Tiếng Việt"}
    </Button>
  );
}
