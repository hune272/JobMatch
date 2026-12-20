/** Reads a streamed Ollama chat answer (one JSON object per line) and joins the message parts. */
export async function readChatStream(body: AsyncIterable<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  const take = (line: string) => {
    if (!line.trim()) return;
    const part = JSON.parse(line) as { message?: { content?: string }; error?: string };
    if (part.error) throw new Error(`Ollama /api/chat: ${part.error}`);
    content += part.message?.content ?? '';
  };
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    lines.forEach(take);
  }
  take(buffer + decoder.decode());
  return content;
}
