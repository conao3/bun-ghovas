// Browsers do not apply the same-origin policy to WebSocket handshakes or simple POST requests.
// Scripts cannot set Host or X-Forwarded-Host on either, so a matching value is trustworthy.
export function isAllowedOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (origin === null) return true;
  if (!URL.canParse(origin)) return false;
  const { host, protocol } = new URL(origin);
  const forwarded = headers.get("x-forwarded-host")?.split(",") ?? [];
  if (!host) return false;
  return [headers.get("host") ?? "", ...forwarded].some((value) => {
    const authority = value.trim();
    // URL also accepts credentials, paths and empty ports, which are invalid in Host.
    if (!/^(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d+)?$/i.test(authority)) return false;
    const url = protocol + "//" + authority;
    return URL.canParse(url) && new URL(url).host === host;
  });
}
