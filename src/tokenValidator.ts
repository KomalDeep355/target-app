import * as crypto from 'crypto';

export interface TokenPayload {
  sub: string;
  roles: string[];
  iat: number;
  exp: number;
  iss?: string;
}

export class TokenValidator {
  constructor(private secretKey: string, private expectedIssuer: string = 'auth-service') {
    if (!secretKey) {
      throw new Error("Secret key is required for TokenValidator");
    }
  }

  public generateToken(sub: string, roles: string[], expiresInSeconds: number = 3600): string {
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

  public validateToken(token: string): { valid: boolean; payload?: TokenPayload; error?: string } {
    if (!token || typeof token !== 'string') {
      return { valid: false, error: 'Token must be a non-empty string' };
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      return { valid: false, error: 'Malformed token structure' };
    }

    const [header, payloadB64, signature] = parts;

    // Verify signature
    const expectedSig = crypto
      .createHmac('sha256', this.secretKey)
      .update(`${header}.${payloadB64}`)
      .digest('base64url');

    if (signature !== expectedSig) {
      return { valid: false, error: 'Invalid token signature' };
    }

    let payload: TokenPayload;
    try {
      payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch (err) {
      return { valid: false, error: 'Failed to parse token payload' };
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && now >= payload.exp) {
      return { valid: false, error: 'Token has expired' };
    }

    if (payload.iss && payload.iss !== this.expectedIssuer) {
      return { valid: false, error: 'Invalid token issuer' };
    }

    return { valid: true, payload };
  }
}
