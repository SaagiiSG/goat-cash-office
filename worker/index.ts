export { Office } from './office'

// Routes arrive in Task 2.
export default {
  async fetch(): Promise<Response> {
    return new Response(null, { status: 404 })
  },
} satisfies ExportedHandler
