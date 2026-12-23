export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  blockDurationMs?: number;
}

export class RateLimiter {
  private requests: Map<string, number[]> = new Map();
  private blockedUntil: Map<string, number> = new Map();

  constructor(private options: RateLimiterOptions) {
    if (!Number.isSafeInteger(options.windowMs) || options.windowMs <= 0 ||
        !Number.isSafeInteger(options.maxRequests) || options.maxRequests <= 0) {
      throw new Error("Window and maxRequests must be positive integers");
    }
    if (options.blockDurationMs !== undefined &&
        (!Number.isSafeInteger(options.blockDurationMs) || options.blockDurationMs <= 0)) {
      throw new Error("Block duration must be a positive integer");
    }
  }

  public checkLimit(clientId: string): { allowed: boolean; remainingRequests: number; resetTimeMs: number; blocked: boolean } {
    if (typeof clientId !== 'string' || clientId.trim().length === 0) {
      throw new Error("Valid client ID is required");
    }

    const now = Date.now();

    // Check if client is currently blocked
    const blockExpiry = this.blockedUntil.get(clientId);
    if (blockExpiry !== undefined && now < blockExpiry) {
      return {
        allowed: false,
        remainingRequests: 0,
        resetTimeMs: blockExpiry - now,
        blocked: true
      };
    } else if (blockExpiry !== undefined && now >= blockExpiry) {
      this.blockedUntil.delete(clientId);
    }

    let timestamps = this.requests.get(clientId) || [];
    const windowStart = now - this.options.windowMs;

    // Filter out old timestamps
    timestamps = timestamps.filter(t => t > windowStart);

    if (timestamps.length >= this.options.maxRequests) {
      if (this.options.blockDurationMs) {
        const blockTime = now + this.options.blockDurationMs;
        this.blockedUntil.set(clientId, blockTime);
        return {
          allowed: false,
          remainingRequests: 0,
          resetTimeMs: this.options.blockDurationMs,
          blocked: true
        };
      }

      return {
        allowed: false,
        remainingRequests: 0,
        resetTimeMs: (timestamps[0] ?? now) + this.options.windowMs - now,
        blocked: false
      };
    }

    timestamps.push(now);
    this.requests.set(clientId, timestamps);

    const remaining = this.options.maxRequests - timestamps.length;
    const resetTime = (timestamps[0] ?? now) + this.options.windowMs - now;

    return {
      allowed: true,
      remainingRequests: remaining,
      resetTimeMs: resetTime,
      blocked: false
    };
  }

  public resetClient(clientId: string): void {
    this.requests.delete(clientId);
    this.blockedUntil.delete(clientId);
  }
}
