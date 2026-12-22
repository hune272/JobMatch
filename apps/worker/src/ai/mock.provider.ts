import { hashEmbedding, mockJsonAnswer } from '@jobmatch/shared';
import type { AiProvider, GenerateJsonRequest } from './ai-provider';

/** AI_PROVIDER=mock: instant, deterministic answers instead of Ollama (e2e tests, quick demo). */
export class MockAiProvider implements AiProvider {
  async generateJson({ messages, schema }: GenerateJsonRequest) {
    return mockJsonAnswer(schema, messages);
  }
  async embed(text: string) {
    return hashEmbedding(text);
  }
  async embedMany(texts: string[]) {
    return texts.map((t) => hashEmbedding(t));
  }
}
