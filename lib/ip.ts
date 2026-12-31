import { createHmac, randomBytes } from "node:crypto";

// Tanpa IP_HASH_SALT, salt acak per proses: hash tidak bisa dibalik, cukup untuk rate limit in-memory.
const fallbackSalt = randomBytes(32).toString("hex");

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT?.trim() || fallbackSalt;
  return createHmac("sha256", salt).update(ip).digest("hex");
}
