import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Agent, fetch } from 'undici';
import type { AiProvider, GenerateJsonRequest } from './ai-provider';
import { readChatStream } from './ndjson';
import { OLLAMA_RETRY_DELAYS, isTransientOllamaError } from './ollama-retry';

const TWENTY_MINUTES = 20 * 60 * 1000;

/**
 * On CPU, Ollama may first have to load a model (other model unloaded, RAM busy) and only then
 * answer, which can take longer than the 5 minutes Node's fetch waits for response headers
 * ("fetch failed"). This agent has no header or body timeout; the request's own signal limits it.
 */
const slowAgent = new Agent({ headersTimeout: 0, bodyTimeout: 0 });

@Injectable()
export class OllamaProvider implements AiProvider {
  private readonly log = new Logger(OllamaProvider.name);
  constructor(private readonly cfg: ConfigService) {}

  private get url() {
    return this.cfg.get<string>('OLLAMA_URL', 'http://127.0.0.1:11434').replace(/\/$/, '');
  }

  private async send(
    path: string,
    body: object,
    delays = OLLAMA_RETRY_DELAYS,
  ): Promise<Awaited<ReturnType<typeof fetch>>> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.sendOnce(path, body);
      } catch (err) {
        const wait = delays[attempt];
        if (wait === undefined || !isTransientOllamaError((err as Error).message ?? '')) throw err;
        this.log.warn(
          `Ollama ${path} failed (${(err as Error).message.slice(0, 120)}), retrying in ${wait / 1000}s`,
        );
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  private async sendOnce(path: string, body: object) {
    const res = await fetch(`${this.url}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TWENTY_MINUTES),
      dispatcher: slowAgent,
    });
    if (!res.ok) {
      throw new Error(`Ollama ${path} → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    return res;
  }

  private async post<T>(path: string, body: object): Promise<T> {
    return (await (await this.send(path, body)).json()) as T;
  }

  /** Chat is streamed, so a long answer never sits on an idle connection. */
  private async chat(body: object): Promise<string> {
    const res = await this.send('/api/chat', { ...body, stream: true });
    return res.body ? readChatStream(res.body) : '';
  }

  async generateJson({ messages, schema, temperature = 0.1 }: GenerateJsonRequest) {
    return this.chat({
      model: this.cfg.get<string>('OLLAMA_LLM_MODEL', 'qwen2.5:7b'),
      messages,
      format: schema,
      keep_alive: this.cfg.get<string>('OLLAMA_LLM_KEEP_ALIVE', '5m'),
      options: { temperature, num_ctx: Number(this.cfg.get('OLLAMA_NUM_CTX', 8192)) },
    });
  }

  async embed(text: string) {
    const [vector] = await this.embedMany([text]);
    return vector;
  }

  async embedMany(texts: string[]) {
    if (!texts.length) return [];
    const data = await this.post<{ embeddings?: number[][] }>('/api/embed', {
      model: this.cfg.get<string>('OLLAMA_EMBED_MODEL', 'bge-m3'),
      input: texts,
      // Short: with one model slot (OLLAMA_MAX_LOADED_MODELS=1) Ollama waits for this to expire
      // before it loads the LLM.
      keep_alive: this.cfg.get<string>('OLLAMA_EMBED_KEEP_ALIVE', '30s'),
    });
    const vectors = data.embeddings ?? [];
    if (vectors.length !== texts.length || vectors.some((v) => !v?.length)) {
      throw new Error('Ollama /api/embed returned no embedding');
    }
    return vectors;
  }
}
