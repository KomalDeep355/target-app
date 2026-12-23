export interface SanitizerOptions {
  trimWhitespace?: boolean;
  stripHtmlTags?: boolean;
  allowedTags?: string[];
  maxLength?: number;
  escapeSql?: boolean;
}

export class InputSanitizer {
  constructor(private defaultOptions: SanitizerOptions = { trimWhitespace: true, stripHtmlTags: true }) {
    this.validateOptions(defaultOptions);
  }

  public sanitizeString(input: unknown, options?: SanitizerOptions): string {
    if (input === null || input === undefined) {
      return '';
    }

    if (typeof input !== 'string') {
      input = String(input);
    }

    const opts = { ...this.defaultOptions, ...options };
    this.validateOptions(opts);

    let result = input as string;

    if (opts.trimWhitespace) {
      result = result.trim();
    }

    if (opts.stripHtmlTags) {
      if (opts.allowedTags && opts.allowedTags.length > 0) {
        const tagRegex = /<\/?([a-zA-Z0-9]+)[^>]*>/g;
        result = result.replace(tagRegex, (match, tagName) => {
          return opts.allowedTags!.some(tag => tag.toLowerCase() === tagName.toLowerCase()) ? match : '';
        });
      } else {
        result = result.replace(/<[^>]*>?/gm, '');
      }
    }

    if (opts.escapeSql) {
      result = result
        .replace(/'/g, "''")
        .replace(/;/g, '')
        .replace(/--/g, '');
    }

    if (opts.maxLength !== undefined) {
      if (result.length > opts.maxLength) {
        result = result.substring(0, opts.maxLength);
      }
    }

    return result;
  }

  public sanitizeEmail(email: unknown): string {
    if (!email || typeof email !== 'string') {
      return '';
    }
    const sanitized = this.sanitizeString(email, { trimWhitespace: true, stripHtmlTags: true });
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(sanitized)) {
      throw new Error("Invalid email format after sanitization");
    }
    return sanitized.toLowerCase();
  }

  public sanitizeObject<T>(obj: T, options?: SanitizerOptions): T {
    if (!obj || typeof obj !== 'object') {
      return obj;
    }

    this.validateOptions({ ...this.defaultOptions, ...options });
    const ancestors = new WeakSet<object>();

    const sanitizeValue = (value: unknown): unknown => {
      if (typeof value === 'string') {
        return this.sanitizeString(value, options);
      }
      if (!value || typeof value !== 'object') {
        return value;
      }
      if (ancestors.has(value)) {
        throw new Error("Cannot sanitize circular object references");
      }

      ancestors.add(value);
      if (Array.isArray(value)) {
        const sanitizedArray = value.map(sanitizeValue);
        ancestors.delete(value);
        return sanitizedArray;
      }

      const sanitizedObject: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
        sanitizedObject[key] = sanitizeValue((value as Record<string, unknown>)[key]);
      }
      ancestors.delete(value);
      return sanitizedObject;
    };

    return sanitizeValue(obj) as T;
  }

  private validateOptions(options: SanitizerOptions): void {
    for (const key of ['trimWhitespace', 'stripHtmlTags', 'escapeSql'] as const) {
      if (options[key] !== undefined && typeof options[key] !== 'boolean') {
        throw new Error(`${key} must be a boolean`);
      }
    }
    if (options.allowedTags !== undefined &&
        (!Array.isArray(options.allowedTags) || options.allowedTags.some(tag => typeof tag !== 'string'))) {
      throw new Error("allowedTags must be an array of strings");
    }
    if (options.maxLength !== undefined &&
        (!Number.isSafeInteger(options.maxLength) || options.maxLength < 0)) {
      throw new Error("maxLength must be a non-negative safe integer");
    }
  }
}
