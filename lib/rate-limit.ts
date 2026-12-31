import type { Db } from "./db";

export type RateLimitResult = {
  count: number;
  retryAfter: number;
};

/**
 * Fixed window per jam. Upsert atomik: count sudah termasuk permintaan ini.
 * retryAfter adalah sisa detik sampai awal jam berikutnya.
 */
export async function incrementRateLimit(
  db: Db,
  ipHash: string,
): Promise<RateLimitResult> {
  const rows = await db.query<{ request_count: number; retry_after: number }>(
    `insert into rate_limits (ip_hash, window_start, request_count)
     values ($1, date_trunc('hour', now()), 1)
     on conflict (ip_hash, window_start)
     do update set request_count = rate_limits.request_count + 1
     returning request_count,
       greatest(1, ceil(extract(epoch from (
         date_trunc('hour', now()) + interval '1 hour' - now()
       ))))::int as retry_after`,
    [ipHash],
  );

  const row = rows[0];
  if (!row) throw new Error("Gagal memperbarui rate limit.");

  return {
    count: Number(row.request_count),
    retryAfter: Math.max(1, Number(row.retry_after)),
  };
}
