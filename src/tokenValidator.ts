import * as crypto from 'crypto';

export interface TokenPayload {
  sub: string;
  roles: string[];
  iat: number;
  exp: number;
  iss: string;
}

export interface TokenValidationResult {
  valid: boolean;
  payload?: TokenPayload;
  error?: string;
}

const isTokenPayload = (value: unknown): value is TokenPayload => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const claims = value as Record<string, unknown>;
  return typeof claims.sub === 'string' &&
    claims.sub.trim().length > 0 &&
    Array.isArray(claims.roles) &&
    claims.roles.every(role => typeof role === 'string' && role.trim().length > 0) &&
    Number.isSafeInteger(claims.iat) &&
    Number.isSafeInteger(claims.exp) &&
    typeof claims.iss === 'string';
};

export class TokenValidator {
  constructor(private secretKey: string, private expectedIssuer: string = 'auth-service') {
    if (typeof secretKey !== 'string' || secretKey.trim().length === 0) {
      throw new Error("A non-empty secret key is required for TokenValidator");
    }
    if (typeof expectedIssuer !== 'string' || expectedIssuer.trim().length === 0) {
      throw new Error("A non-empty expected issuer is required for TokenValidator");
    }
  }

  public generateToken(sub: string, roles: string[], expiresInSeconds: number = 3600): string {
    if (typeof sub !== 'string' || sub.trim().length === 0) {
      throw new Error("Token subject must be a non-empty string");
    }
    if (!Array.isArray(roles) || roles.some(role => typeof role !== 'string' || role.trim().length === 0)) {
      throw new Error("Token roles must be an array of non-empty strings");
    }
    if (!Number.isSafeInteger(expiresInSeconds) || expiresInSeconds < 0) {
      throw new Error("Token expiry must be a non-negative safe integer");
    }

    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const payload: TokenPayload = {
      sub,
      roles,
      iat: now,
      exp: now + expiresInSeconds,
      iss: this.expectedIssuer
    };
    const payloadStr = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.secretKey)
      .update(`${header}.${payloadStr}`)
      .digest('base64url');

    return `${header}.${payloadStr}.${signature}`;
  }

  public validateToken(token: string): TokenValidationResult {
    if (!token || typeof token !== 'string') {
      return { valid: false, error: 'Token must be a non-empty string' };
    }

    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => part.length === 0 || !/^[A-Za-z0-9_-]+$/.test(part))) {
      return { valid: false, error: 'Malformed token structure' };
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    if (headerB64 === undefined || payloadB64 === undefined || signatureB64 === undefined) {
      return { valid: false, error: 'Malformed token structure' };
    }

    const expectedSignature = crypto
      .createHmac('sha256', this.secretKey)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    const actualSignature = Buffer.from(signatureB64, 'base64url');
    const expectedSignatureBytes = Buffer.from(expectedSignature, 'base64url');
    if (actualSignature.length !== expectedSignatureBytes.length ||
        !crypto.timingSafeEqual(actualSignature, expectedSignatureBytes)) {
      return { valid: false, error: 'Invalid token signature' };
    }

    let header: unknown;
    let payload: unknown;
    try {
      header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
      payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
      return { valid: false, error: 'Failed to parse token data' };
    }

    if (!header || typeof header !== 'object' ||
        (header as Record<string, unknown>).alg !== 'HS256' ||
        (header as Record<string, unknown>).typ !== 'JWT') {
      return { valid: false, error: 'Invalid token header' };
    }

    if (!isTokenPayload(payload)) {
      return { valid: false, error: 'Token is missing valid required claims' };
    }

    const now = Math.floor(Date.now() / 1000);
    if (now >= payload.exp) {
      return { valid: false, error: 'Token has expired' };
    }

    if (payload.iss !== this.expectedIssuer) {
      return { valid: false, error: 'Invalid token issuer' };
    }

    return { valid: true, payload };
  }
}
