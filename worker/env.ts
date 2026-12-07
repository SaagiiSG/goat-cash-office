import type { Office } from './office'

export interface Env {
  OFFICE: DurableObjectNamespace<Office>
  ASSETS?: Fetcher
  OFFICE_PASSWORD: string
  BOT_KEY: string
  SESSION_SECRET: string
  /** Only offices set up before 5 Dec 2026 have these (the Lead's inbox); new offices register every inbox, the Lead's too, as `hook:<id>`. */
  GROK_WEBHOOK_URL?: string
  GROK_WEBHOOK_KEY?: string
}
