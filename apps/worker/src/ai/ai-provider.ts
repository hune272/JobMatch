/**
 * The only door to an LLM / embedding model. OllamaProvider is the default; a paid API can be
 * added later as another implementation without touching the callers.
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GenerateJsonRequest {
  messages: ChatMessage[];
  /** JSON Schema the answer must follow (structured output). */
  schema: object;
  temperature?: number;
}

export interface AiProvider {
  /** Returns the raw text of the model's answer (expected to be JSON). */
  generateJson(req: GenerateJsonRequest): Promise<string>;
  embed(text: string): Promise<number[]>;
  /** Several texts in one call (one model load). */
  embedMany(texts: string[]): Promise<number[][]>;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');
