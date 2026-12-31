import { createHmac } from "node:crypto";

const DEV_SALT = "bukakelas-dev-lokal";

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT?.trim();

  if (!salt) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("IP_HASH_SALT wajib diisi di produksi.");
    }
    return createHmac("sha256", DEV_SALT).update(ip).digest("hex");
  }

  return createHmac("sha256", salt).update(ip).digest("hex");
}
