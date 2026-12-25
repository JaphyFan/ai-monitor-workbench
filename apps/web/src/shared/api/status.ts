import "server-only";
import type { components } from "./generated/schema";
import { matches } from "./validation";
export type Status = components["schemas"]["Status"];
export async function readStatus(): Promise<Status> {
  const base = process.env.BUSINESS_URL ?? "http://127.0.0.1:8080";
  if (!/^http:\/\/(127\.0\.0\.1|localhost|business):\d{1,5}$/.test(base))
    throw new Error("Invalid BUSINESS_URL");
  const id = crypto.randomUUID();
  const res = await fetch(new URL("/api/v1/status", base), {
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
    redirect: "error",
    headers: { "X-Request-ID": id },
  });
  if (!res.ok) throw new Error("Status unavailable");
  const result: Status = await res.json();
  if (
    !matches("Status", result) ||
    result.requestId !== id ||
    res.headers.get("x-request-id") !== id
  )
    throw new Error("Unexpected service response");
  return result;
}
