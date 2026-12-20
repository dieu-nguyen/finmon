export type PatternLang = "en" | "vi";

const LANG_KEY = "finmon.pattern-lang";

export function readPatternLang(): PatternLang {
  try {
    return localStorage.getItem(LANG_KEY) === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
}

export function writePatternLang(lang: PatternLang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // This browser can refuse storage. The in-memory choice still updates.
  }
}

export type LessonCopy = {
  back: string;
  howToRead: string;
  meaning: string;
  trend: string;
  when: string;
  history: string;
  historyNote: string;
  forming: string;
  confirmed: string;
  to: string;
  score: string;
  video: string;
  videoNote: string;
  scan: string;
  scanning: string;
  noExamples: string;
  noVideo: string;
  loadFailed: string;
  scanFailed: string;
  noBars: (ticker: string) => string;
  example: (ticker: string) => string;
  schematic: (name: string) => string;
  scanLabel: (name: string) => string;
};

const EN: LessonCopy = {
  back: "Patterns",
  howToRead: "How to read. ",
  meaning: "What it means",
  trend: "Trend",
  when: "When to use it",
  history: "History examples",
  historyNote: "The stored picks for this lesson. When both states exist, one is forming and one is confirmed. Those picks stay until the next history pick.",
  forming: "Forming",
  confirmed: "Confirmed",
  to: "to",
  score: "Score",
  video: "Video",
  videoNote: "The video is from YouTube and can use different rules from this app.",
  scan: "Scan",
  scanning: "Scanning",
  noExamples: "No history examples stored yet",
  noVideo: "No video chosen yet",
  loadFailed: "Could not load this lesson",
  scanFailed: "Scan failed",
  noBars: (ticker) => `No daily bars for ${ticker}`,
  example: (ticker) => `${ticker} example`,
  schematic: (name) => `${name} schematic`,
  scanLabel: (name) => `Scan ${name}`,
};

const VI: LessonCopy = {
  back: "Mẫu hình",
  howToRead: "Cách đọc. ",
  meaning: "Ý nghĩa",
  trend: "Xu hướng",
  when: "Khi nào dùng",
  history: "Ví dụ lịch sử",
  historyNote: "Các ví dụ đã chọn cho bài này. Khi có đủ cả hai, một lần đang hình thành và một lần đã xác nhận. Các ví dụ này giữ nguyên đến lần chọn tiếp theo.",
  forming: "Đang hình thành",
  confirmed: "Đã xác nhận",
  to: "đến",
  score: "Điểm",
  video: "Video",
  videoNote: "Video lấy từ YouTube và có thể dùng quy tắc khác với ứng dụng này.",
  scan: "Quét",
  scanning: "Đang quét",
  noExamples: "Chưa có ví dụ lịch sử",
  noVideo: "Chưa chọn video",
  loadFailed: "Không tải được bài này",
  scanFailed: "Quét thất bại",
  noBars: (ticker) => `Không có nến ngày cho ${ticker}`,
  example: (ticker) => `ví dụ ${ticker}`,
  schematic: (name) => `Sơ đồ ${name}`,
  scanLabel: (name) => `Quét ${name}`,
};

export function lessonCopy(lang: PatternLang, _patternId?: string): LessonCopy {
  if (lang === "vi") return VI;
  return EN;
}

export type CatalogCopy = {
  title: string;
  note: string;
  search: string;
  placeholder: string;
  rank: string;
  howToRead: string;
  favorite: string;
  favorited: string;
  scan: string;
  scanning: string;
  scanFailed: string;
  noMatch: string;
  unavailable: string;
  favoriteLabel: (name: string, on: boolean) => string;
  scanLabel: (name: string) => string;
  schematic: (name: string) => string;
};

const CATALOG_EN: CatalogCopy = {
  title: "Patterns",
  note: "Well-known chart shapes. Teaching rank is how often the pattern is taught in standard technical-analysis references.",
  search: "Search patterns",
  placeholder: "Search name or description",
  rank: "Teaching rank",
  howToRead: "How to read. ",
  favorite: "Favorite",
  favorited: "Favorited",
  scan: "Scan",
  scanning: "Scanning",
  scanFailed: "Scan failed",
  noMatch: "No patterns match",
  unavailable: "Not available yet",
  favoriteLabel: (name, on) => (on ? `Favorited ${name}` : `Favorite ${name}`),
  scanLabel: (name) => `Scan ${name}`,
  schematic: (name) => `${name} schematic`,
};

const CATALOG_VI: CatalogCopy = {
  title: "Mẫu hình",
  note: "Các mẫu hình quen thuộc trên biểu đồ. Thứ hạng giảng dạy cho biết mẫu đó được dạy sớm và thường xuyên thế nào trong các tài liệu phân tích kỹ thuật chuẩn.",
  search: "Tìm mẫu hình",
  placeholder: "Tìm theo tên hoặc mô tả",
  rank: "Thứ hạng giảng dạy",
  howToRead: "Cách đọc. ",
  favorite: "Yêu thích",
  favorited: "Đã yêu thích",
  scan: "Quét",
  scanning: "Đang quét",
  scanFailed: "Quét thất bại",
  noMatch: "Không có mẫu hình khớp",
  unavailable: "Chưa dùng được",
  favoriteLabel: (name, on) => (on ? `Đã yêu thích ${name}` : `Yêu thích ${name}`),
  scanLabel: (name) => `Quét ${name}`,
  schematic: (name) => `Sơ đồ ${name}`,
};

export function catalogCopy(lang: PatternLang): CatalogCopy {
  return lang === "vi" ? CATALOG_VI : CATALOG_EN;
}
