import { OFFICE_VERSION } from '@shared/version'
import { bearer, clearedCookie, readCookie, safeEqual, sessionCookie, verifySession } from './auth'
import type { Env } from './env'

export { Office } from './office'

const MEMBER_ROUTES = new Set(['/api/live', '/api/chat', '/api/chat/retry', '/api/onboarding/start', '/api/connect/start'])
const BOT_ROUTES = new Set(['/api/report', '/api/customers'])

const isBot = async (req: Request, env: Env) => {
  const key = bearer(req)
  return key !== null && (await safeEqual(key, env.BOT_KEY))
}
const isMember = async (req: Request, env: Env) => {
  const token = readCookie(req, 'office_session')
  return token !== null && (await verifySession(env.SESSION_SECRET, token, Date.now()))
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    const path = url.pathname
    const office = env.OFFICE.get(env.OFFICE.idFromName('office'))

    if (path === '/api/version' && req.method === 'GET') return Response.json({ version: OFFICE_VERSION })

    if (path === '/api/login' && req.method === 'POST') {
      const res = await office.fetch('https://office/login', {
        method: 'POST',
        headers: { 'x-ip': req.headers.get('cf-connecting-ip') ?? 'unknown', 'content-type': 'application/json' },
        body: await req.text(),
      })
      if (!res.ok) return new Response(null, { status: res.status })
      const { token } = (await res.json()) as { token: string }
      return new Response(null, { status: 204, headers: { 'set-cookie': sessionCookie(token) } })
    }

    if (path === '/api/logout' && req.method === 'POST') {
      return new Response(null, { status: 204, headers: { 'set-cookie': clearedCookie } })
    }

    let actor: 'member' | 'bot' | null = null
    if (path === '/api/card' || path === '/api/hooks' || path === '/api/grok-links') actor = (await isBot(req, env)) ? 'bot' : (await isMember(req, env)) ? 'member' : null
    else if (path.startsWith('/api/bots/') && req.method === 'DELETE') actor = (await isMember(req, env)) ? 'member' : null
    else if (MEMBER_ROUTES.has(path)) actor = (await isMember(req, env)) ? 'member' : null
    else if (BOT_ROUTES.has(path)) actor = (await isBot(req, env)) ? 'bot' : null
    else return new Response(null, { status: 404 })
    if (!actor) return new Response(null, { status: 401 })

    const forward = new Request(new URL(path.slice('/api'.length) + url.search, 'https://office'), req)
    forward.headers.set('x-actor', actor)
    forward.headers.set('x-origin', url.origin)
    return office.fetch(forward)
  },
} satisfies ExportedHandler<Env>
