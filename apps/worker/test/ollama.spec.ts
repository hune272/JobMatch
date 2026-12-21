import { readChatStream } from '../src/ai/ndjson';

async function* stream(parts: string[]) {
  for (const p of parts) yield new TextEncoder().encode(p);
}

describe('readChatStream', () => {
  it('joins the streamed parts, even when a line is split across chunks', async () => {
    const parts = [
      '{"message":{"content":"{\\"a\\":"}}\n{"mess',
      'age":{"content":"1}"}}\n',
      '{"done":true}',
    ];
    await expect(readChatStream(stream(parts))).resolves.toBe('{"a":1}');
  });

  it('turns an error line into an exception', async () => {
    await expect(readChatStream(stream(['{"error":"model not found"}\n']))).rejects.toThrow(
      'model not found',
    );
  });
});
