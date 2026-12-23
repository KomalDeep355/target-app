export interface SanitizerOptions {
  trimWhitespace?: boolean;
  stripHtmlTags?: boolean;
  allowedTags?: string[];
  maxLength?: number;
  escapeSql?: boolean;
}

export class InputSanitizer {
  constructor(private defaultOptions: SanitizerOptions = { trimWhitespace: true, stripHtmlTags: true }) {}

  public sanitizeString(input: string, options?: SanitizerOptions): string {
    if (input === null || input === undefined) {
      return '';
    }

    if (typeof input !== 'string') {
      input = String(input);
    }

    const opts = { ...this.defaultOptions, ...options };

    let result = input;

    if (opts.trimWhitespace) {
      result = result.trim();
    }

    if (opts.stripHtmlTags) {
      if (opts.allowedTags && opts.allowedTags.length > 0) {
        // Basic tag filter simulation
        const tagRegex = /<\/?([a-zA-Z0-9]+)[^>]*>/g;
        result = result.replace(tagRegex, (match, tagName) => {
          return opts.allowedTags!.includes(tagName.toLowerCase()) ? match : '';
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

    if (opts.maxLength !== undefined && opts.maxLength >= 0) {
      if (result.length > opts.maxLength) {
        result = result.substring(0, opts.maxLength);
      }
    }

    return result;
  }

  public sanitizeEmail(email: string): string {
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

  public sanitizeObject<T extends Record<string, any>>(obj: T, options?: SanitizerOptions): T {
    if (!obj || typeof obj !== 'object') {
      return obj;
    }

    const sanitizedObj: Record<string, any> = Array.isArray(obj) ? [] : {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (typeof val === 'string') {
        sanitizedObj[key] = this.sanitizeString(val, options);
      } else if (typeof val === 'object' && val !== null) {
        sanitizedObj[key] = this.sanitizeObject(val, options);
      } else {
        sanitizedObj[key] = val;
      }
    }
    return sanitizedObj as T;
  }
}
