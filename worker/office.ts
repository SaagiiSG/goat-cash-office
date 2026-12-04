import { DurableObject } from 'cloudflare:workers'

// Filled in by Task 3.
export class Office extends DurableObject {
  async fetch(): Promise<Response> {
    return new Response(null, { status: 404 })
  }
}
