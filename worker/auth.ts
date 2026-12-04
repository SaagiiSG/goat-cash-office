const enc = new TextEncoder()
export const SESSION_MAX_AGE_S = 30 * 24 * 60 * 60

function b64url(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)))
}

export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))])
  return crypto.subtle.timingSafeEqual(da, db)
}

// Token = "<expiry ms>.<HMAC of expiry>"; nothing else is trusted from the cookie.
export async function signSession(secret: string, now: number): Promise<string> {
  const exp = now + SESSION_MAX_AGE_S * 1000
  return `${exp}.${await hmac(secret, String(exp))}`
}

export async function verifySession(secret: string, token: string, now: number): Promise<boolean> {
  const parts = token.split('.')
  if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || Number(parts[0]) <= now) return false
  return safeEqual(parts[1], await hmac(secret, parts[0]))
}

export function bearer(req: Request): string | null {
  const m = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)
  return m ? m[1].trim() : null
}

export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=')
  }
  return null
}

export const sessionCookie = (token: string) =>
  `office_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_S}`
export const clearedCookie = 'office_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'
