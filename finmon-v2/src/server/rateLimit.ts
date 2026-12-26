const buckets = new Map<string, { tokens: number; updated: number }>();

export function takeToken(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.updated > windowMs) {
    bucket = { tokens: limit, updated: now };
    buckets.set(key, bucket);
  }
  if (bucket.tokens <= 0) return false;
  bucket.tokens -= 1;
  return true;
}