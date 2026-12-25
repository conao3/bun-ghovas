// Browsers do not apply the same-origin policy to WebSocket handshakes or simple POST requests.
// Scripts cannot set Host or X-Forwarded-Host on either, so a matching value is trustworthy.
export function isAllowedOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (origin === null) return true;
  if (!URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  const forwarded = headers.get("x-forwarded-host")?.split(",") ?? [];
  return host !== "" && [headers.get("host") ?? "", ...forwarded].some((h) => h.trim() === host);
}
