export const LOCAL_SERVER_TOKEN = 'novelvoice-local-secret-2026';

export function isPrivateIpv4Host(hostname: string): boolean {
  if (hostname === 'localhost') return true;
  const parts = hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 || parts[0] === 127 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168);
}

export function isLocalNovelVoiceServerUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && url.port === '8787' && isPrivateIpv4Host(url.hostname);
  } catch {
    return false;
  }
}

export function normalizeLanServerOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/u, '');
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//iu.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname) return null;
    if (!url.port && url.protocol === 'http:' && isPrivateIpv4Host(url.hostname)) {
      url.port = '8787';
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function localNovelVoiceServerOrigin(value?: string): string {
  try {
    const url = new URL((value ?? '').trim());
    if (url.protocol === 'http:' && isPrivateIpv4Host(url.hostname)) return url.origin;
  } catch { /* use the local default */ }
  return 'http://127.0.0.1:8787';
}
