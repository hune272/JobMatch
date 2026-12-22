import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hashEmbedding } from '@jobmatch/shared';

export const EMBEDDER = Symbol('EMBEDDER');

export interface Embedder {
  embed(text: string): Promise<number[]>;
}

/** bge-m3 through Ollama, for the text of a semantic search (the same model as the jobs). */
@Injectable()
export class OllamaEmbedder implements Embedder {
  constructor(private readonly cfg: ConfigService) {}

  async embed(text: string): Promise<number[]> {
    const url = this.cfg.get<string>('OLLAMA_URL', 'http://127.0.0.1:11434').replace(/\/$/, '');
    const res = await fetch(`${url}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.cfg.get<string>('OLLAMA_EMBED_MODEL', 'bge-m3'),
        input: text,
        // Short, so the LLM is not kept waiting for the one model slot.
        keep_alive: this.cfg.get<string>('OLLAMA_EMBED_KEEP_ALIVE', '30s'),
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`Ollama /api/embed → HTTP ${res.status}`);
    const data = (await res.json()) as { embeddings?: number[][] };
    const vector = data.embeddings?.[0];
    if (!vector?.length) throw new Error('Ollama /api/embed returned no embedding');
    return vector;
  }
}

/** AI_PROVIDER=mock: the same deterministic vectors as the worker's mock (e2e tests, demo). */
export class MockEmbedder implements Embedder {
  async embed(text: string): Promise<number[]> {
    return hashEmbedding(text);
  }
}
