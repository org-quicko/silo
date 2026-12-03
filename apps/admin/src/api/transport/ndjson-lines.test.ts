import { describe, expect, test } from 'bun:test'
import { NdjsonLines } from './ndjson-lines'

/** A response delivered in the given chunks, which need not end on a line. */
const stream = (...chunks: string[]) => {
  const encoder = new TextEncoder()
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    }),
  )
}

describe('NdjsonLines', () => {
  test('hands over whole lines across chunk boundaries, the last one without its newline too', async () => {
    const seen: string[] = []
    await NdjsonLines.read(stream('{"a":1}\n{"b"', ':2}\n\n{"c":3}'), (line) => seen.push(line))
    expect(seen).toEqual(['{"a":1}', '{"b":2}', '{"c":3}'])
  })

  test('keeps a multi-byte character split across chunks whole', async () => {
    const bytes = new TextEncoder().encode('"café"\n')
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, 4))
          controller.enqueue(bytes.slice(4))
          controller.close()
        },
      }),
    )
    const seen: string[] = []
    await NdjsonLines.read(response, (line) => seen.push(line))
    expect(seen).toEqual(['"café"'])
  })

  test('a throw from the handler stops the read and reaches the caller', async () => {
    const failure = await NdjsonLines.read(stream('one\ntwo\n'), () => {
      throw new Error('stop here')
    }).catch((caught: unknown) => caught)
    expect((failure as Error).message).toBe('stop here')
  })
})
