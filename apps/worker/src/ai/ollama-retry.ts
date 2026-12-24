/**
 * Errors worth one more try: Ollama could not load the model this time (RAM still held by the
 * other model, a container restart), or was not reachable yet.
 */
export function isTransientOllamaError(message: string): boolean {
  return /llama-server process has terminated|cannot allocate memory|model loading|out of memory|fetch failed|ECONNREFUSED|ECONNRESET|socket hang up|HTTP 503/i.test(
    message,
  );
}

/** Waits before the 2nd and 3rd try (ms). */
export const OLLAMA_RETRY_DELAYS = [15_000, 45_000];
