import type { Window } from "./windows";

export type ScanSpec = Record<string, unknown>;
export type MethodResultLike = {
  hits: unknown[];
  compared_count: number;
  reference_compared: boolean;
  errors: readonly (readonly [string, string, string])[];
};

export type Method = (spec: ScanSpec, windows: Record<string, Window>) => MethodResultLike;

const methods = new Map<string, Method>();

export function register(kind: string): (fn: Method) => Method {
  return (fn: Method) => {
    methods.set(kind, fn);
    return fn;
  };
}

export function methodFor(kind: string): Method {
  const fn = methods.get(kind);
  if (!fn) throw new Error(kind);
  return fn;
}