/**
 * CSRF defence for route handlers (OWASP A08). Server Actions already check Origin;
 * our /api/v1 routes call this for every POST/PUT/PATCH/DELETE. Webhooks use signatures instead.
 */
const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isSameOrigin(method: string, originHeader: string | null, appUrl: string): boolean {
  if (!UNSAFE.has(method.toUpperCase())) return true;
  if (!originHeader) return false;
  try {
    return new URL(originHeader).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}
