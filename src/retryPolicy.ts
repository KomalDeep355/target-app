export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs?: number;
  backoffFactor?: number;
  jitter?: boolean;
}

export class RetryPolicy {
  constructor(private options: RetryOptions) {
    if (!Number.isSafeInteger(options.maxRetries) || options.maxRetries < 0 ||
        !Number.isFinite(options.baseDelayMs) || options.baseDelayMs < 0) {
      throw new Error("Invalid retry options: retries must be a non-negative integer and delay must be non-negative");
    }
    if (options.maxDelayMs !== undefined &&
        (!Number.isFinite(options.maxDelayMs) || options.maxDelayMs < 0)) {
      throw new Error("Maximum delay must be a non-negative finite number");
    }
    if (options.backoffFactor !== undefined &&
        (!Number.isFinite(options.backoffFactor) || options.backoffFactor <= 0)) {
      throw new Error("Backoff factor must be a positive finite number");
    }
    if (options.jitter !== undefined && typeof options.jitter !== 'boolean') {
      throw new Error("Jitter must be a boolean");
    }
  }

  public async execute<T>(fn: () => Promise<T>, shouldRetry?: (error: unknown) => boolean): Promise<T> {
    if (typeof fn !== 'function') {
      throw new Error("Retry operation must be a function");
    }
    if (shouldRetry !== undefined && typeof shouldRetry !== 'function') {
      throw new Error("Retry predicate must be a function");
    }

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
