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
  historyNote: "One forming match and one confirmed match from stored daily bars, when both exist. Each is the highest score, then the average volume of the 3 sessions at that match.",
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
  historyNote: "Một lần đang hình thành và một lần đã xác nhận từ nến ngày đã lưu, khi có đủ cả hai. Mỗi lần là điểm cao nhất, rồi khối lượng trung bình 3 phiên tại lần khớp đó.",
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

export function lessonCopy(lang: PatternLang, patternId: string): LessonCopy {
  if (lang === "vi" && patternId === "double_bottom") return VI;
  return EN;
}

export type DoubleBottomVi = {
  name: string;
  shape: string;
  reading: string;
  meaning: string;
  trend: string;
  when: string;
};

export const DOUBLE_BOTTOM_VI: DoubleBottomVi = {
  name: "Hai đáy",
  shape: "Hai đáy gần cùng một mức giá, có một nhịp hồi ở giữa.",
  reading:
    "Đường cổ là đỉnh giữa hai đáy. Đang hình thành nghĩa là cả hai đáy đã có và giá chưa đóng cửa vượt đỉnh đó. Đóng cửa vượt đường cổ nghĩa là nến đã kết thúc phía trên đường đó.",
  meaning:
    "Hai đáy là hình chữ W. Giá giảm về một đáy, hồi lên, rồi quay lại gần cùng mức đáy đó và giữ được. Đỉnh giữa hai đáy là đường cổ.",
  trend:
    "Mẫu này đi sau một nhịp giảm. Đây là mẫu đảo chiều: đà giảm đã chậm lại, và một lần đóng cửa trên đường cổ là dấu hiệu xu hướng tăng có thể bắt đầu. Khi đáy thứ hai đã có mà giá vẫn dưới đường cổ, mẫu này chưa báo lần đảo chiều đó.",
  when:
    "Dùng sau một nhịp giảm rõ, khi hai đáy nằm gần nhau và nhịp hồi ở giữa nhìn thấy được. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đường cổ. Đáy thứ hai thủng sâu dưới đáy thứ nhất thì không phải mẫu này. Ứng dụng này khớp hai đáy trong biên 3%.",
};
