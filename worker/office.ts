import { DurableObject } from 'cloudflare:workers'
import { safeEqual, signSession } from './auth'
import type { Env } from './env'

const LOGIN_WINDOW_MS = 60_000
const LOGIN_MAX_FAILS = 5

export class Office extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname
    if (path === '/login' && req.method === 'POST') return this.login(req)
    return new Response(null, { status: 404 })
  }

  private async login(req: Request): Promise<Response> {
    const key = `login-fails:${req.headers.get('x-ip') ?? 'unknown'}`
    const now = Date.now()
    const fails = ((await this.ctx.storage.get<number[]>(key)) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS)
    if (fails.length >= LOGIN_MAX_FAILS) return new Response(null, { status: 429 })
    const body = (await req.json().catch(() => ({}))) as { password?: unknown }
    if (typeof body.password === 'string' && (await safeEqual(body.password, this.env.OFFICE_PASSWORD))) {
      await this.ctx.storage.delete(key)
      return Response.json({ token: await signSession(this.env.SESSION_SECRET, now) })
    }
    await this.ctx.storage.put(key, [...fails, now])
    return new Response(null, { status: 401 })
  }
}
