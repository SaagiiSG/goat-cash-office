import type { Office } from './office'

export interface Env {
  OFFICE: DurableObjectNamespace<Office>
  ASSETS?: Fetcher
  OFFICE_PASSWORD: string
  BOT_KEY: string
  SESSION_SECRET: string
  GROK_WEBHOOK_URL: string
  GROK_WEBHOOK_KEY: string
}
