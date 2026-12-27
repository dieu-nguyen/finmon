/**
 * One catalog for the Patterns page. Add a row here to extend it.
 *
 * Teaching rank is a fixed 1–100 integer: higher means the pattern is taught
 * earlier and more often in standard technical-analysis references. There is
 * no credible public dataset of broker usage, so this is not a usage share.
 * Order: double bottom 100, double top 96, head and shoulders 92, inverse
 * head and shoulders 88, triple top 86, triple bottom 82, bull flag 80,
 * bear flag 76, bull pennant 74, ascending triangle 72, bear pennant 70,
 * descending triangle 68, symmetrical triangle 64, cup and handle 58,
 * rectangle 54, rounding bottom 50, rounding top 48, falling wedge 46,
 * rising wedge 42, broadening 40, ascending channel 36, descending channel 32,
 * volatility contraction 28.
 */
export type Point = { x: number; y: number };

export type PatternSchematic = {
  /** Ideal price path. y is price: larger is higher on the chart. */
  path: Point[];
  /** Neckline or boundary. Dashed on the schematic. */
  guides: Point[][];
  /** Round the path for cups and rounding bottoms. */
  smooth?: boolean;
  /** Pivot dots. Defaults to every path point. */
  marks?: Point[];
};

export type PatternGuide = {
  id: string;
  name: string;
  shape: string;
  reading: string;
  rank: number;
  scan: boolean;
  schematic: PatternSchematic;
  /** Lesson copy. Filled for the education page. */
  meaning?: string;
  trend?: string;
  when?: string;
};

/** Detectors that exist. A listed pattern with no detector keeps Scan disabled. */
export const BUILT_SCAN_IDS = [
  "double_bottom",
  "double_top",
  "head_and_shoulders",
  "inverse_head_and_shoulders",
  "triple_top",
  "triple_bottom",
  "bull_flag",
  "bear_flag",
  "bull_pennant",
  "bear_pennant",
  "ascending_triangle",
  "descending_triangle",
  "symmetrical_triangle",
  "cup_and_handle",
  "rectangle",
  "rounding_bottom",
  "rounding_top",
  "falling_wedge",
  "rising_wedge",
  "broadening",
  "ascending_channel",
  "descending_channel",
  "volatility_contraction",
] as const;

const SCAN_IDS = new Set<string>(BUILT_SCAN_IDS);

const FAVORITES_KEY = "finmon.pattern-favorites";

function guide(row: Omit<PatternGuide, "scan">): PatternGuide {
  return { ...row, scan: SCAN_IDS.has(row.id) };
}

export const PATTERN_GUIDE: PatternGuide[] = [
  guide({
    id: "double_bottom",
    name: "Double bottom",
    rank: 100,
    shape: "Two lows at nearly the same price, with a rally between them.",
    reading:
      "The neckline is the peak between the two lows. Forming means both lows are in place and price has not closed through that peak. A close through the neckline means the bar finished above it.",
    meaning:
      "A double bottom is a W. Price falls to a low, rallies, then comes back to about the same low and holds. The peak between those two lows is the neckline.",
    trend:
      "It follows a decline. It is a reversal: the drop has stalled, and a close above the neckline is the sign that an uptrend may be starting. While the second low is still in place and price is under the neckline, it has not called that turn.",
    when:
      "Use it after a clear drop, when the two lows sit close in price and the bounce between them is visible. Treat it as confirmed only after a close through the neckline. A second low that breaks well below the first is not this pattern. This app matches the two lows within 3%.",
    schematic: {
      path: [
        { x: 0, y: 42 },
        { x: 20, y: 16 },
        { x: 42, y: 64 },
        { x: 66, y: 14 },
        { x: 86, y: 80 },
        { x: 100, y: 92 },
      ],
      guides: [
        [
          { x: 42, y: 64 },
          { x: 92, y: 64 },
        ],
      ],
    },
  }),
  guide({
    id: "double_top",
    name: "Double top",
    rank: 96,
    shape: "Two highs at nearly the same price, with a decline between them.",
    reading:
      "The neckline is the trough between the two highs. Forming means both highs are in place and price has not closed through that trough. A close through the neckline means the bar finished below it.",
    schematic: {
      path: [
        { x: 0, y: 58 },
        { x: 20, y: 86 },
        { x: 42, y: 36 },
        { x: 66, y: 88 },
        { x: 86, y: 22 },
        { x: 100, y: 10 },
      ],
      guides: [
        [
          { x: 42, y: 36 },
          { x: 92, y: 36 },
        ],
      ],
    },
  }),
  guide({
    id: "head_and_shoulders",
    name: "Head and shoulders",
    rank: 92,
    shape: "Three highs. The middle one is clearly higher, and the two shoulders are close in price.",
    reading:
      "The neckline runs through the two troughs between the shoulders and the head. Forming means the right shoulder is in place and price has not closed through that line. A close through the neckline means the bar finished below it.",
    schematic: {
      path: [
        { x: 0, y: 48 },
        { x: 14, y: 68 },
        { x: 28, y: 42 },
        { x: 50, y: 92 },
        { x: 72, y: 40 },
        { x: 86, y: 66 },
        { x: 100, y: 18 },
      ],
      guides: [
        [
          { x: 28, y: 42 },
          { x: 72, y: 40 },
          { x: 94, y: 38 },
        ],
      ],
    },
  }),
  guide({
    id: "inverse_head_and_shoulders",
    name: "Inverse head and shoulders",
    rank: 88,
    shape: "Three lows. The middle one is clearly lower, and the two shoulders are close in price.",
    reading:
      "The neckline runs through the two peaks between the shoulders and the head. Forming means the right shoulder is in place and price has not closed through that line. A close through the neckline means the bar finished above it.",
    schematic: {
      path: [
        { x: 0, y: 52 },
        { x: 14, y: 32 },
        { x: 28, y: 58 },
        { x: 50, y: 10 },
        { x: 72, y: 60 },
        { x: 86, y: 34 },
        { x: 100, y: 84 },
      ],
      guides: [
        [
          { x: 28, y: 58 },
          { x: 72, y: 60 },
          { x: 94, y: 62 },
        ],
      ],
    },
  }),
  guide({
    id: "triple_top",
    name: "Triple top",
    rank: 86,
    shape: "Three highs at nearly the same price, with two declines between them.",
    reading:
      "The neckline runs through the two troughs. Forming means the third high is in place and price has not closed through that line. A close through the neckline means the bar finished below it. Wait for that close before treating the range as finished.",
    schematic: {
      path: [
        { x: 0, y: 48 },
        { x: 12, y: 78 },
        { x: 28, y: 36 },
        { x: 44, y: 80 },
        { x: 60, y: 34 },
        { x: 76, y: 78 },
        { x: 100, y: 16 },
      ],
      guides: [
        [
          { x: 28, y: 36 },
          { x: 60, y: 34 },
          { x: 96, y: 32 },
        ],
      ],
    },
  }),
  guide({
    id: "triple_bottom",
    name: "Triple bottom",
    rank: 82,
    shape: "Three lows at nearly the same price, with two rallies between them.",
    reading:
      "The neckline runs through the two peaks. Forming means the third low is in place and price has not closed through that line. A close through the neckline means the bar finished above it. Wait for that close before treating the range as finished.",
    schematic: {
      path: [
        { x: 0, y: 52 },
        { x: 12, y: 22 },
        { x: 28, y: 64 },
        { x: 44, y: 18 },
        { x: 60, y: 66 },
        { x: 76, y: 20 },
        { x: 100, y: 86 },
      ],
      guides: [
        [
          { x: 28, y: 64 },
          { x: 60, y: 66 },
          { x: 96, y: 68 },
        ],
      ],
    },
  }),
  guide({
    id: "bull_flag",
    name: "Bull flag",
    rank: 80,
    shape: "A sharp rise, then a short downward drift in a narrow channel.",
    reading:
      "The pole is the sharp rise. The flag is the short drift after it. Forming means price is still inside that channel. A close through the top of the channel means the bar finished above the drift. There is no horizontal neckline.",
    schematic: {
      path: [
        { x: 0, y: 12 },
        { x: 32, y: 82 },
        { x: 46, y: 68 },
        { x: 58, y: 76 },
        { x: 72, y: 62 },
        { x: 86, y: 70 },
        { x: 100, y: 94 },
      ],
      guides: [
        [
          { x: 32, y: 82 },
          { x: 86, y: 70 },
        ],
        [
          { x: 46, y: 68 },
          { x: 96, y: 56 },
        ],
      ],
    },
  }),
  guide({
    id: "bear_flag",
    name: "Bear flag",
    rank: 76,
    shape: "A sharp drop, then a short upward drift in a narrow channel.",
    reading:
      "The pole is the sharp drop. The flag is the short drift after it. Forming means price is still inside that channel. A close through the bottom of the channel means the bar finished below the drift.",
    schematic: {
      path: [
        { x: 0, y: 88 },
        { x: 32, y: 18 },
        { x: 46, y: 32 },
        { x: 58, y: 24 },
        { x: 72, y: 38 },
        { x: 86, y: 30 },
        { x: 100, y: 8 },
      ],
      guides: [
        [
          { x: 46, y: 32 },
          { x: 96, y: 44 },
        ],
        [
          { x: 32, y: 18 },
          { x: 86, y: 30 },
        ],
      ],
    },
  }),
  guide({
    id: "bull_pennant",
    name: "Bull pennant",
    rank: 74,
    shape: "A sharp rise, then a short triangle whose highs fall and whose lows rise.",
    reading:
      "The pole is the sharp rise. The pennant is the small triangle after it. Forming means price is still inside those two converging lines. A close through the upper line means the bar finished above the pennant.",
    schematic: {
      path: [
        { x: 0, y: 10 },
        { x: 28, y: 84 },
        { x: 42, y: 58 },
        { x: 56, y: 74 },
        { x: 70, y: 62 },
        { x: 84, y: 70 },
        { x: 100, y: 92 },
      ],
      guides: [
        [
          { x: 28, y: 84 },
          { x: 56, y: 74 },
          { x: 84, y: 70 },
        ],
        [
          { x: 42, y: 58 },
          { x: 70, y: 62 },
          { x: 96, y: 66 },
        ],
      ],
    },
  }),
  guide({
    id: "ascending_triangle",
    name: "Ascending triangle",
    rank: 72,
    shape: "Highs that stall near one price, and lows that rise toward that price.",
    reading:
      "The flat highs are the neckline. Forming means price is still inside the two lines. A close through the neckline means the bar finished above the flat highs.",
    schematic: {
      path: [
        { x: 0, y: 24 },
        { x: 18, y: 70 },
        { x: 36, y: 38 },
        { x: 54, y: 70 },
        { x: 72, y: 48 },
        { x: 90, y: 70 },
        { x: 100, y: 90 },
      ],
      guides: [
        [
          { x: 18, y: 70 },
          { x: 90, y: 70 },
        ],
        [
          { x: 0, y: 24 },
          { x: 36, y: 38 },
          { x: 72, y: 48 },
        ],
      ],
    },
  }),
  guide({
    id: "bear_pennant",
    name: "Bear pennant",
    rank: 70,
    shape: "A sharp drop, then a short triangle whose highs fall and whose lows rise.",
    reading:
      "The pole is the sharp drop. The pennant is the small triangle after it. Forming means price is still inside those two converging lines. A close through the lower line means the bar finished below the pennant.",
    schematic: {
      path: [
        { x: 0, y: 90 },
        { x: 28, y: 16 },
        { x: 42, y: 42 },
        { x: 56, y: 26 },
        { x: 70, y: 38 },
        { x: 84, y: 30 },
        { x: 100, y: 8 },
      ],
      guides: [
        [
          { x: 42, y: 42 },
          { x: 70, y: 38 },
          { x: 96, y: 34 },
        ],
        [
          { x: 28, y: 16 },
          { x: 56, y: 26 },
          { x: 84, y: 30 },
        ],
      ],
    },
  }),
  guide({
    id: "descending_triangle",
    name: "Descending triangle",
    rank: 68,
    shape: "Lows that stall near one price, and highs that fall toward that price.",
    reading:
      "The flat lows are the neckline. Forming means price is still inside the two lines. A close through the neckline means the bar finished below the flat lows.",
    schematic: {
      path: [
        { x: 0, y: 76 },
        { x: 18, y: 28 },
        { x: 36, y: 62 },
        { x: 54, y: 28 },
        { x: 72, y: 50 },
        { x: 90, y: 28 },
        { x: 100, y: 10 },
      ],
      guides: [
        [
          { x: 18, y: 28 },
          { x: 90, y: 28 },
        ],
        [
          { x: 0, y: 76 },
          { x: 36, y: 62 },
          { x: 72, y: 50 },
        ],
      ],
    },
  }),
  guide({
    id: "symmetrical_triangle",
    name: "Symmetrical triangle",
    rank: 64,
    shape: "Highs falling and lows rising, so the two lines converge.",
    reading:
      "There is no single flat neckline. The two converging lines bound the shape. Forming means price is still inside them. A close through either line means the bar finished outside the triangle.",
    schematic: {
      path: [
        { x: 0, y: 18 },
        { x: 16, y: 82 },
        { x: 34, y: 30 },
        { x: 52, y: 72 },
        { x: 70, y: 40 },
        { x: 88, y: 62 },
        { x: 100, y: 50 },
      ],
      guides: [
        [
          { x: 16, y: 82 },
          { x: 52, y: 72 },
          { x: 88, y: 62 },
        ],
        [
          { x: 0, y: 18 },
          { x: 34, y: 30 },
          { x: 70, y: 40 },
        ],
      ],
    },
  }),
  guide({
    id: "cup_and_handle",
    name: "Cup and handle",
    rank: 58,
    shape: "A rounded decline and recovery, then a small dip near the prior high.",
    reading:
      "The lip of the cup, along the prior high, is the line to watch. Forming means the handle is still a small dip and price has not closed through that lip. A close through the lip means the bar finished above it. The scan reads 180 sessions, and the cup from lip to lip spans at least 90.",
    schematic: {
      path: [
        { x: 0, y: 74 },
        { x: 12, y: 62 },
        { x: 24, y: 42 },
        { x: 38, y: 24 },
        { x: 50, y: 16 },
        { x: 62, y: 24 },
        { x: 76, y: 46 },
        { x: 86, y: 74 },
        { x: 92, y: 60 },
        { x: 100, y: 86 },
      ],
      guides: [
        [
          { x: 0, y: 74 },
          { x: 86, y: 74 },
        ],
      ],
      smooth: true,
      marks: [
        { x: 0, y: 74 },
        { x: 50, y: 16 },
        { x: 86, y: 74 },
        { x: 92, y: 60 },
        { x: 100, y: 86 },
      ],
    },
  }),
  guide({
    id: "rectangle",
    name: "Rectangle",
    rank: 54,
    shape: "Highs that stall near one price and lows that stall near a lower price.",
    reading:
      "The top and bottom of the range are the two boundaries. Forming means price is still inside the box. A close through either line means the bar finished outside the range. A range that is only a few percent tall is too flat to count.",
    schematic: {
      path: [
        { x: 0, y: 28 },
        { x: 16, y: 72 },
        { x: 34, y: 30 },
        { x: 52, y: 70 },
        { x: 70, y: 28 },
        { x: 88, y: 72 },
        { x: 100, y: 88 },
      ],
      guides: [
        [
          { x: 16, y: 72 },
          { x: 88, y: 72 },
        ],
        [
          { x: 0, y: 28 },
          { x: 70, y: 28 },
        ],
      ],
    },
  }),
  guide({
    id: "rounding_bottom",
    name: "Rounding bottom",
    rank: 50,
    shape: "A slow rounded decline that turns into a slow recovery, a wide U.",
    reading:
      "The left lip of the round is the line to watch. Forming means the recovery has not closed through that lip. A close through it means the bar finished above the left side of the round. There is no sharp neckline between two pivots.",
    schematic: {
      path: [
        { x: 0, y: 68 },
        { x: 16, y: 52 },
        { x: 32, y: 32 },
        { x: 50, y: 16 },
        { x: 68, y: 32 },
        { x: 84, y: 54 },
        { x: 100, y: 82 },
      ],
      guides: [
        [
          { x: 0, y: 68 },
          { x: 84, y: 68 },
        ],
      ],
      smooth: true,
      marks: [
        { x: 0, y: 68 },
        { x: 50, y: 16 },
        { x: 100, y: 82 },
      ],
    },
  }),
  guide({
    id: "rounding_top",
    name: "Rounding top",
    rank: 48,
    shape: "A slow rounded rise that turns into a slow decline, a wide dome.",
    reading:
      "The left lip of the dome is the line to watch. Forming means the decline has not closed through that lip. A close through it means the bar finished below the left side of the dome. A single spike is too sharp to count.",
    schematic: {
      path: [
        { x: 0, y: 32 },
        { x: 16, y: 48 },
        { x: 32, y: 68 },
        { x: 50, y: 84 },
        { x: 68, y: 68 },
        { x: 84, y: 46 },
        { x: 100, y: 18 },
      ],
      guides: [
        [
          { x: 0, y: 32 },
          { x: 84, y: 32 },
        ],
      ],
      smooth: true,
      marks: [
        { x: 0, y: 32 },
        { x: 50, y: 84 },
        { x: 100, y: 18 },
      ],
    },
  }),
  guide({
    id: "falling_wedge",
    name: "Falling wedge",
    rank: 46,
    shape: "Highs and lows both fall, and the two lines converge.",
    reading:
      "The upper and lower lines bound the wedge. Forming means price is still inside them. A close through the upper line means the bar finished above the wedge.",
    schematic: {
      path: [
        { x: 0, y: 84 },
        { x: 18, y: 56 },
        { x: 36, y: 74 },
        { x: 54, y: 48 },
        { x: 72, y: 62 },
        { x: 90, y: 42 },
        { x: 100, y: 70 },
      ],
      guides: [
        [
          { x: 0, y: 84 },
          { x: 36, y: 74 },
          { x: 72, y: 62 },
        ],
        [
          { x: 18, y: 56 },
          { x: 54, y: 48 },
          { x: 90, y: 42 },
        ],
      ],
    },
  }),
  guide({
    id: "rising_wedge",
    name: "Rising wedge",
    rank: 42,
    shape: "Highs and lows both rise, and the two lines converge.",
    reading:
      "The upper and lower lines bound the wedge. Forming means price is still inside them. A close through the lower line means the bar finished below the wedge.",
    schematic: {
      path: [
        { x: 0, y: 16 },
        { x: 20, y: 48 },
        { x: 36, y: 36 },
        { x: 54, y: 64 },
        { x: 70, y: 54 },
        { x: 88, y: 78 },
        { x: 100, y: 46 },
      ],
      guides: [
        [
          { x: 20, y: 48 },
          { x: 54, y: 64 },
          { x: 88, y: 78 },
        ],
        [
          { x: 0, y: 16 },
          { x: 36, y: 36 },
          { x: 70, y: 54 },
        ],
      ],
    },
  }),
  guide({
    id: "broadening",
    name: "Broadening",
    rank: 40,
    shape: "Highs that rise and lows that fall, so the range gets wider. A megaphone.",
    reading:
      "The upper and lower lines slope apart. Forming means price is still inside them. A close through either line means the bar finished outside the megaphone. Higher highs with flat lows are not this shape.",
    schematic: {
      path: [
        { x: 0, y: 42 },
        { x: 16, y: 62 },
        { x: 34, y: 34 },
        { x: 52, y: 74 },
        { x: 70, y: 24 },
        { x: 88, y: 86 },
        { x: 100, y: 12 },
      ],
      guides: [
        [
          { x: 16, y: 62 },
          { x: 52, y: 74 },
          { x: 88, y: 86 },
        ],
        [
          { x: 0, y: 42 },
          { x: 34, y: 34 },
          { x: 70, y: 24 },
        ],
      ],
    },
  }),
  guide({
    id: "ascending_channel",
    name: "Ascending channel",
    rank: 36,
    shape: "Highs and lows that both rise, with the two lines staying about parallel.",
    reading:
      "The upper and lower lines bound the channel. Forming means price is still inside them. A close through the upper line means the bar finished above the channel. When the lines converge, the shape is a rising wedge instead.",
    schematic: {
      path: [
        { x: 0, y: 18 },
        { x: 18, y: 46 },
        { x: 36, y: 32 },
        { x: 54, y: 60 },
        { x: 72, y: 46 },
        { x: 90, y: 74 },
        { x: 100, y: 88 },
      ],
      guides: [
        [
          { x: 18, y: 46 },
          { x: 54, y: 60 },
          { x: 90, y: 74 },
        ],
        [
          { x: 0, y: 18 },
          { x: 36, y: 32 },
          { x: 72, y: 46 },
        ],
      ],
    },
  }),
  guide({
    id: "descending_channel",
    name: "Descending channel",
    rank: 32,
    shape: "Highs and lows that both fall, with the two lines staying about parallel.",
    reading:
      "The upper and lower lines bound the channel. Forming means price is still inside them. A close through the lower line means the bar finished below the channel. When the lines converge, the shape is a falling wedge instead.",
    schematic: {
      path: [
        { x: 0, y: 82 },
        { x: 18, y: 54 },
        { x: 36, y: 68 },
        { x: 54, y: 40 },
        { x: 72, y: 54 },
        { x: 90, y: 26 },
        { x: 100, y: 12 },
      ],
      guides: [
        [
          { x: 0, y: 82 },
          { x: 36, y: 68 },
          { x: 72, y: 54 },
        ],
        [
          { x: 18, y: 54 },
          { x: 54, y: 40 },
          { x: 90, y: 26 },
        ],
      ],
    },
  }),
  guide({
    id: "volatility_contraction",
    name: "Volatility contraction",
    rank: 28,
    shape: "A rise into a base, then three pullbacks. Each pullback is shallower than the one before.",
    reading:
      "The pivot is the high of the last pullback. Forming means the pullbacks are in place and price has not closed through that high. A close through the pivot means the bar finished above it.",
    schematic: {
      path: [
        { x: 0, y: 18 },
        { x: 18, y: 84 },
        { x: 36, y: 40 },
        { x: 52, y: 72 },
        { x: 66, y: 56 },
        { x: 78, y: 68 },
        { x: 88, y: 62 },
        { x: 100, y: 94 },
      ],
      guides: [
        [
          { x: 78, y: 68 },
          { x: 96, y: 68 },
        ],
      ],
    },
  }),
];

export function readFavoriteIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const known = new Set(PATTERN_GUIDE.map((row) => row.id));
    return parsed.filter((id): id is string => typeof id === "string" && known.has(id));
  } catch {
    return [];
  }
}

export function writeFavoriteIds(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
  } catch {
    // This browser can refuse storage. The in-memory order still updates.
  }
}

export function orderPatterns(rows: PatternGuide[], favoriteIds: readonly string[]): PatternGuide[] {
  const favorites = new Set(favoriteIds);
  return [...rows].sort((a, b) => {
    const fav = Number(favorites.has(b.id)) - Number(favorites.has(a.id));
    if (fav !== 0) return fav;
    if (a.rank !== b.rank) return b.rank - a.rank;
    return a.name.localeCompare(b.name);
  });
}

export function visiblePatterns(
  query: string,
  favoriteIds: readonly string[],
  textOf: (row: PatternGuide) => string = (row) => `${row.name}\n${row.shape}\n${row.reading}`,
): PatternGuide[] {
  const q = query.trim().toLowerCase();
  const rows = q ? PATTERN_GUIDE.filter((row) => textOf(row).toLowerCase().includes(q)) : PATTERN_GUIDE;
  return orderPatterns(rows, favoriteIds);
}

/** Same catalog as the Patterns page, in teaching-rank order, for the scan filters. */
export function scannablePatternIds(): string[] {
  return PATTERN_GUIDE.filter((row) => row.scan).map((row) => row.id);
}

export function patternMenuOptions(): { id: string; label: string; disabled: boolean; reason?: string }[] {
  return orderPatterns(PATTERN_GUIDE, []).map((row) =>
    row.scan
      ? { id: row.id, label: row.name, disabled: false }
      : { id: row.id, label: row.name, disabled: true, reason: "Not available yet" },
  );
}
