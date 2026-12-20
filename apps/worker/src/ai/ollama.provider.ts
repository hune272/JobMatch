import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiProvider, GenerateJsonRequest } from './ai-provider';

const TEN_MINUTES = 10 * 60 * 1000;

@Injectable()
export class OllamaProvider implements AiProvider {
  constructor(private readonly cfg: ConfigService) {}

  private get url() {
    return this.cfg.get<string>('OLLAMA_URL', 'http://127.0.0.1:11434').replace(/\/$/, '');
  }

  private async post<T>(path: string, body: object): Promise<T> {
    const res = await fetch(`${this.url}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TEN_MINUTES),
    });
    if (!res.ok) {
      throw new Error(`Ollama ${path} → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    return (await res.json()) as T;
  }

  async generateJson({ messages, schema, temperature = 0.1 }: GenerateJsonRequest) {
    const data = await this.post<{ message?: { content?: string } }>('/api/chat', {
      model: this.cfg.get<string>('OLLAMA_LLM_MODEL', 'qwen2.5:7b'),
      messages,
      format: schema,
      stream: false,
      keep_alive: '10m',
      options: { temperature, num_ctx: Number(this.cfg.get('OLLAMA_NUM_CTX', 8192)) },
    });
    return data.message?.content ?? '';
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
      keep_alive: '10m',
    });
    const vectors = data.embeddings ?? [];
    if (vectors.length !== texts.length || vectors.some((v) => !v?.length)) {
      throw new Error('Ollama /api/embed returned no embedding');
    }
    return vectors;
  }
}
