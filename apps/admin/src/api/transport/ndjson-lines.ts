import { ApiError } from '../api-error'

/**
 * Hands a streamed response body over one whole line at a time, as it arrives.
 *
 * A chunk need not end on a newline, so the tail waits for the chunk that
 * completes it, and a last line without its newline is still delivered. A
 * throw from `onLine` stops the read and cancels the body.
 */
export class NdjsonLines {
  static readonly ContentType = 'application/x-ndjson'

  static async read(response: Response, onLine: (line: string) => void): Promise<void> {
    const reader = response.body?.getReader()
    if (!reader) throw new ApiError(502, 'invalid_response', 'the server sent no stream')

    const decoder = new TextDecoder()
    let buffered = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffered += decoder.decode(value, { stream: true })
        const lines = buffered.split('\n')
        buffered = lines.pop() ?? ''
        for (const line of lines) if (line) onLine(line)
      }
      buffered += decoder.decode()
      if (buffered) onLine(buffered)
    } catch (caught) {
      await reader.cancel().catch(() => {})
      throw caught
    }
  }
}
