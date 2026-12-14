import { expect, test } from 'bun:test'
import { Silo } from '@org-quicko/silo-client'
import { HttpTransport } from '../transport/http-transport'
import { EntriesApi } from './entries-api'

test('a filter-only list sends the builder expression through the client', async () => {
  const filter = { op: 'eq', path: '$.data.name', value: 'Ada' }
  const received: (string | null)[] = []
  const transport = new HttpTransport()
  transport.silo = (url) => new Silo({
    url,
    fetch: async (input) => {
      received.push(new URL(input instanceof Request ? input.url : input).searchParams.get('filter'))
      return Response.json({ items: [], total: 0, limit: 10, offset: 0 })
    },
  })
  await new EntriesApi(transport).list('https://example.test', 'key', { project: 'demo', env: 'prod' }, 'users', { filter })
  expect(received).toEqual([JSON.stringify(filter)])
})
