import "./lookalike";
import "./named";

export { methodFor, register, type Method, type MethodResultLike, type ScanSpec } from "./registry";
export { type Hit, type MethodResult, pearson, scoreLookalike } from "./lookalike";
export {
  CUP_LOOKBACK,
  detect,
  findSwings,
  HIT_CAP,
  LOOKBACK,
  matchAll,
  PATTERN_LABELS,
  PATTERNS,
  patternLookback,
  scoreNamed,
  SCORE_FLOOR,
  type NamedHit,
  type PatternId,
  type Swing,
} from "./named";
export { detectStructure } from "./structures";
export type { Window } from "./windows";