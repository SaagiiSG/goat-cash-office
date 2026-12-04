import { cloudflareTest } from '@cloudflare/vitest-plugin'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

const alias = {
  '@': path.resolve(import.meta.dirname, './src'),
  '@shared': path.resolve(import.meta.dirname, './shared'),
}

// Test-only secrets; real ones are set with `wrangler secret put`.
export const TEST_SECRETS = {
  OFFICE_PASSWORD: 'test-password',
  BOT_KEY: 'test-bot-key',
  SESSION_SECRET: 'test-session-secret',
  GROK_WEBHOOK_URL: 'https://grok.test/hook',
  GROK_WEBHOOK_KEY: 'test-grok-key',
}

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: { bindings: TEST_SECRETS },
          }),
        ],
        test: { name: 'worker', include: ['test/worker/**/*.test.ts'] },
      },
      {
        resolve: { alias },
        test: {
          name: 'app',
          environment: 'jsdom',
          include: ['test/app/**/*.test.{ts,tsx}'],
          setupFiles: ['./test/app/setup.ts'],
        },
      },
    ],
  },
})
