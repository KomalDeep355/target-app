export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs?: number;
  backoffFactor?: number;
  jitter?: boolean;
}

export class RetryPolicy {
  constructor(private options: RetryOptions) {
    if (options.maxRetries < 0 || options.baseDelayMs < 0) {
      throw new Error("Invalid retry options: retries and base delay must be non-negative");
    }
  }

  public async execute<T>(fn: () => Promise<T>, shouldRetry?: (error: any) => boolean): Promise<T> {
    let attempts = 0;
    const factor = this.options.backoffFactor ?? 2;
    const maxDelay = this.options.maxDelayMs ?? 30000;

    while (true) {
      try {
        attempts++;
        return await fn();
      } catch (error) {
        if (attempts > this.options.maxRetries) {
          throw error;
        }

        if (shouldRetry && !shouldRetry(error)) {
          throw error;
        }

        let delay = this.options.baseDelayMs * Math.pow(factor, attempts - 1);
        if (delay > maxDelay) {
          delay = maxDelay;
        }

        if (this.options.jitter) {
          const jitterFactor = Math.random() * 0.4 + 0.8; // 80% to 120%
          delay = delay * jitterFactor;
        }

        await new Promise(resolve => setTimeout(resolve, Math.floor(delay)));
      }
    }
  }
}
