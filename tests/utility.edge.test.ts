import { createHmac } from 'node:crypto';
import { InputSanitizer } from '../src/inputSanitizer';
import { InventoryLedger } from '../src/inventoryLedger';
import { InvoiceCalculator, InvoiceItem } from '../src/invoiceCalculator';
import { RateLimiter } from '../src/rateLimiter';
import { RetryPolicy } from '../src/retryPolicy';
import { TokenValidator } from '../src/tokenValidator';

const invoiceItem = (overrides: Partial<InvoiceItem> = {}): InvoiceItem => ({
  id: 'item-1',
  description: 'Test item',
  quantity: 1,
  unitPrice: 10,
  taxRate: 0.1,
  ...overrides
});

const tokenFor = (payload: unknown, secret = 'test-secret', header: unknown = { alg: 'HS256', typ: 'JWT' }): string => {
  const headerPart = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`${headerPart}.${payloadPart}`)
    .digest('base64url');
  return `${headerPart}.${payloadPart}.${signature}`;
};

const inventoryRecord = (overrides: Partial<{
  sku: string;
  name: string;
  quantity: number;
  reserved: number;
  warehouseId: string;
  reorderLevel: number;
}> = {}) => ({
  sku: 'SKU-1',
  name: 'Widget',
  quantity: 10,
  reserved: 2,
  warehouseId: 'WH-1',
  reorderLevel: 3,
  ...overrides
});

describe('InvoiceCalculator edge cases', () => {
  test('returns zero totals for empty invoices and zero-quantity items', () => {
    const calculator = new InvoiceCalculator();
    expect(calculator.calculate([], 8)).toEqual({
      subtotal: 0,
      totalDiscount: 0,
      taxableAmount: 0,
      totalTax: 0,
      shippingFee: 0,
      grandTotal: 0,
      itemCount: 0
    });
    expect(calculator.calculate([invoiceItem({ quantity: 0 })]).itemCount).toBe(0);
  });

  test('applies line discounts, coupon discounts, tax, and shipping in order', () => {
    const calculator = new InvoiceCalculator(0.2, 1000);
    const result = calculator.calculate(
      [invoiceItem({ quantity: 2, unitPrice: 50, discountPercent: 10 })],
      5,
      10
    );
    expect(result).toEqual({
      subtotal: 100,
      totalDiscount: 19,
      taxableAmount: 81,
      totalTax: 8.1,
      shippingFee: 5,
      grandTotal: 94.1,
      itemCount: 2
    });
  });

  test('aggregates multiple lines and treats zero-priced items as valid', () => {
    const result = new InvoiceCalculator(0.2, 1000).calculate([
      invoiceItem({ id: 'paid', quantity: 2, unitPrice: 10, taxRate: 0.1 }),
      invoiceItem({ id: 'free', quantity: 4, unitPrice: 0, taxRate: 0.2 })
    ], 0);
    expect(result).toMatchObject({
      subtotal: 20,
      totalTax: 2,
      grandTotal: 22,
      itemCount: 6
    });
  });

  test('rounds decimal totals consistently and waives shipping at the threshold', () => {
    const calculator = new InvoiceCalculator(0, 0.3);
    const atThreshold = calculator.calculate([invoiceItem({ quantity: 3, unitPrice: 0.1, taxRate: 0 })], 5);
    expect(atThreshold.grandTotal).toBe(0.3);
    expect(atThreshold.shippingFee).toBe(0);

    const belowThreshold = calculator.calculate([invoiceItem({ quantity: 1, unitPrice: 0.29, taxRate: 0 })], 5);
    expect(belowThreshold.shippingFee).toBe(5);

    const rounded = calculator.calculate([
      invoiceItem({ quantity: 1, unitPrice: 0.105, taxRate: 0.1 })
    ], 0);
    expect(rounded.grandTotal).toBe(rounded.taxableAmount + rounded.totalTax + rounded.shippingFee);
  });

  test.each([
    ['negative quantity', { quantity: -1 }],
    ['non-finite quantity', { quantity: Number.NaN }],
    ['negative price', { unitPrice: -1 }],
    ['non-finite price', { unitPrice: Number.POSITIVE_INFINITY }],
    ['negative tax rate', { taxRate: -0.1 }],
    ['non-finite tax rate', { taxRate: Number.NaN }],
    ['non-finite discount', { discountPercent: Number.NaN }]
  ])('rejects invalid line item values: %s', (_caseName, overrides) => {
    expect(() => new InvoiceCalculator().calculate([invoiceItem(overrides)])).toThrow();
  });

  test('rejects invalid invoice configuration, fees, discounts, and arithmetic overflow', () => {
    expect(() => new InvoiceCalculator(-0.1)).toThrow();
    expect(() => new InvoiceCalculator(0.1, Number.POSITIVE_INFINITY)).toThrow();
    expect(() => new InvoiceCalculator().calculate([], Number.NaN)).toThrow();
    expect(() => new InvoiceCalculator().calculate([], 0, Number.POSITIVE_INFINITY)).toThrow();
    expect(() => new InvoiceCalculator().calculate([], 0, 101)).toThrow();
    expect(() => new InvoiceCalculator().calculate([
      invoiceItem({ quantity: Number.MAX_VALUE, unitPrice: Number.MAX_VALUE })
    ])).toThrow();
  });
});

describe('TokenValidator edge cases', () => {
  const secret = 'test-secret';
  const validator = new TokenValidator(secret, 'test-issuer');
  const validClaims = () => ({
    sub: 'user-1',
    roles: ['reader'],
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 60,
    iss: 'test-issuer'
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2025-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('rejects malformed, empty, and incorrectly signed tokens', () => {
    expect(validator.validateToken('')).toMatchObject({ valid: false });
    expect(validator.validateToken('not.a.jwt.extra')).toMatchObject({ valid: false });
    expect(validator.validateToken(tokenFor(validClaims(), 'wrong-secret'))).toMatchObject({
      valid: false,
      error: 'Invalid token signature'
    });
  });

  test('rejects invalid headers and missing or malformed required claims', () => {
    expect(validator.validateToken(tokenFor(validClaims(), secret, { alg: 'none', typ: 'JWT' }))).toMatchObject({
      valid: false,
      error: 'Invalid token header'
    });
    const { exp: _exp, ...missingExpiry } = validClaims();
    expect(validator.validateToken(tokenFor(missingExpiry))).toMatchObject({ valid: false });
    expect(validator.validateToken(tokenFor({ ...validClaims(), roles: [''] }))).toMatchObject({ valid: false });
  });

  test('rejects an invalid issuer and expires at the exact expiration second', () => {
    expect(validator.validateToken(tokenFor({ ...validClaims(), iss: 'other-issuer' }))).toMatchObject({
      valid: false,
      error: 'Invalid token issuer'
    });
    const expiresNow = { ...validClaims(), exp: Math.floor(Date.now() / 1000) };
    expect(validator.validateToken(tokenFor(expiresNow))).toMatchObject({
      valid: false,
      error: 'Token has expired'
    });
  });

  test('accepts a valid token and rejects invalid generation inputs or secrets', () => {
    const token = validator.generateToken('user-1', ['admin'], 60);
    expect(validator.validateToken(token)).toMatchObject({
      valid: true,
      payload: { sub: 'user-1', roles: ['admin'], iss: 'test-issuer' }
    });
    expect(() => new TokenValidator('  ')).toThrow();
    expect(() => new TokenValidator(secret, ' ')).toThrow();
    expect(() => validator.generateToken('', ['reader'])).toThrow();
    expect(() => validator.generateToken('user-1', [''], 60)).toThrow();
    expect(() => validator.generateToken('user-1', ['reader'], Number.NaN)).toThrow();
  });
});

describe('InputSanitizer edge cases', () => {
  const sanitizer = new InputSanitizer();

  test('handles empty, optional, and non-string values', () => {
    expect(sanitizer.sanitizeString('')).toBe('');
    expect(sanitizer.sanitizeString(null)).toBe('');
    expect(sanitizer.sanitizeString(undefined)).toBe('');
    expect(sanitizer.sanitizeString(42)).toBe('42');
    expect(sanitizer.sanitizeEmail(42)).toBe('');
    expect(sanitizer.sanitizeString('  <b>Hello</b>  ')).toBe('Hello');
  });

  test('respects allowed tags, SQL escaping, and maximum length', () => {
    expect(sanitizer.sanitizeString('<b>safe</b><script>bad</script>', {
      allowedTags: ['B']
    })).toBe('<b>safe</b>bad');
    expect(sanitizer.sanitizeString("a';--b", { escapeSql: true })).toBe("a''b");
    expect(sanitizer.sanitizeString('abcdef', { maxLength: 3 })).toBe('abc');
  });

  test('validates email format and recursively sanitizes nested records and arrays', () => {
    expect(sanitizer.sanitizeEmail('  TEST@example.com ')).toBe('test@example.com');
    expect(sanitizer.sanitizeEmail('')).toBe('');
    expect(() => sanitizer.sanitizeEmail('not-an-email')).toThrow();

    const clean = sanitizer.sanitizeObject({
      profile: { name: '  Alice  ' },
      tags: [' <b>blue</b> ', ' green '],
      active: true
    });
    expect(clean).toEqual({
      profile: { name: 'Alice' },
      tags: ['blue', 'green'],
      active: true
    });
  });

  test('rejects circular structures and invalid sanitizer options', () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(() => sanitizer.sanitizeObject(circular)).toThrow(/circular/i);
    expect(() => sanitizer.sanitizeString('abc', { maxLength: -1 })).toThrow();
    expect(() => sanitizer.sanitizeString('abc', { stripHtmlTags: 'yes' as unknown as boolean })).toThrow();
  });
});

describe('InventoryLedger edge cases', () => {
  test('tracks reservations, prevents overselling, and permits exact release boundaries', () => {
    const ledger = new InventoryLedger();
    ledger.addItem(inventoryRecord());
    expect(ledger.reserveStock('WH-1', 'SKU-1', 8)).toBe(true);
    expect(ledger.reserveStock('WH-1', 'SKU-1', 1)).toBe(false);
    expect(() => ledger.adjustStock('WH-1', 'SKU-1', -3)).toThrow(/reserved/i);
    ledger.releaseReservation('WH-1', 'SKU-1', 8);
    expect(() => ledger.releaseReservation('WH-1', 'SKU-1', 3)).toThrow(/reserved/i);
    ledger.releaseReservation('WH-1', 'SKU-1', 2);
    expect(ledger.adjustStock('WH-1', 'SKU-1', -10)).toBe(0);
    expect(ledger.checkReorderNeeded('WH-1', 'SKU-1')).toBe(true);
  });

  test('rejects duplicate records, invalid records, and unknown warehouse or SKU pairs', () => {
    const ledger = new InventoryLedger();
    ledger.addItem(inventoryRecord());
    expect(() => ledger.addItem(inventoryRecord())).toThrow(/already exists/i);
    expect(() => ledger.addItem(inventoryRecord({ reserved: 11 }))).toThrow();
    expect(() => ledger.addItem(inventoryRecord({ quantity: Number.MAX_SAFE_INTEGER + 1 }))).toThrow();
    expect(() => ledger.adjustStock('WH-2', 'SKU-1', 1)).toThrow(/not found/i);
    expect(() => ledger.checkReorderNeeded('', 'SKU-1')).toThrow();
    expect(() => ledger.reserveStock('WH-1', 'SKU-1', 0)).toThrow();
    expect(() => ledger.adjustStock('WH-1', 'SKU-1', Number.POSITIVE_INFINITY)).toThrow();

    const overflowLedger = new InventoryLedger();
    overflowLedger.addItem(inventoryRecord({ quantity: Number.MAX_SAFE_INTEGER, reserved: 0 }));
    expect(() => overflowLedger.adjustStock('WH-1', 'SKU-1', 1)).toThrow(/range/i);
  });

  test('records auditable actions and returns a defensive copy', () => {
    const ledger = new InventoryLedger();
    ledger.addItem(inventoryRecord());
    ledger.adjustStock('WH-1', 'SKU-1', 2);
    const entries = ledger.getAuditLog();
    expect(entries.map(entry => entry.action)).toEqual(['ADD', 'RESTOCK']);
    entries.pop();
    expect(ledger.getAuditLog()).toHaveLength(2);
  });
});

describe('RateLimiter edge cases', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2025-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('enforces the limit independently per client and resets clients explicitly', () => {
    const limiter = new RateLimiter({ windowMs: 1000, maxRequests: 2 });
    expect(limiter.checkLimit('one').allowed).toBe(true);
    expect(limiter.checkLimit('one').allowed).toBe(true);
    expect(limiter.checkLimit('one')).toMatchObject({ allowed: false, remainingRequests: 0, blocked: false });
    expect(limiter.checkLimit('two').allowed).toBe(true);
    limiter.resetClient('one');
    expect(limiter.checkLimit('one').allowed).toBe(true);
  });

  test('expires requests at the exact sliding-window boundary and reports time remaining', () => {
    const limiter = new RateLimiter({ windowMs: 1000, maxRequests: 1 });
    limiter.checkLimit('client');
    jest.advanceTimersByTime(999);
    expect(limiter.checkLimit('client').resetTimeMs).toBe(1);
    expect(limiter.checkLimit('client').allowed).toBe(false);
    jest.advanceTimersByTime(1);
    expect(limiter.checkLimit('client')).toMatchObject({ allowed: true, remainingRequests: 0 });
  });

  test('blocks clients for the configured duration and allows them at expiry', () => {
    const limiter = new RateLimiter({ windowMs: 1000, maxRequests: 1, blockDurationMs: 1500 });
    limiter.checkLimit('client');
    expect(limiter.checkLimit('client')).toMatchObject({ allowed: false, blocked: true, resetTimeMs: 1500 });
    jest.advanceTimersByTime(1500);
    expect(limiter.checkLimit('client').allowed).toBe(true);
  });

  test('rejects invalid limits and client identifiers', () => {
    expect(() => new RateLimiter({ windowMs: 0, maxRequests: 1 })).toThrow();
    expect(() => new RateLimiter({ windowMs: 1000, maxRequests: 1.5 })).toThrow();
    expect(() => new RateLimiter({ windowMs: 1000, maxRequests: 1, blockDurationMs: 0 })).toThrow();
    expect(() => new RateLimiter({ windowMs: 1000, maxRequests: 1 }).checkLimit('')).toThrow();
  });
});

describe('RetryPolicy edge cases', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('retries asynchronous failures with capped exponential backoff', async () => {
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const policy = new RetryPolicy({
      maxRetries: 3,
      baseDelayMs: 5,
      maxDelayMs: 8,
      backoffFactor: 2
    });
    let attempts = 0;
    const result = policy.execute(async () => {
      attempts += 1;
      if (attempts < 4) {
        throw new Error('temporary');
      }
      return 'done';
    });

    await jest.runAllTimersAsync();
    await expect(result).resolves.toBe('done');
    expect(attempts).toBe(4);
    expect(setTimeoutSpy.mock.calls.map(call => call[1])).toEqual([5, 8, 8]);
  });

  test('stops after the configured retries and does not retry permanent failures', async () => {
    const failure = new Error('permanent');
    const operation = jest.fn().mockRejectedValue(failure);
    const policy = new RetryPolicy({ maxRetries: 0, baseDelayMs: 10 });
    await expect(policy.execute(operation)).rejects.toBe(failure);
    expect(operation).toHaveBeenCalledTimes(1);

    const retryablePolicy = new RetryPolicy({ maxRetries: 3, baseDelayMs: 10 });
    await expect(retryablePolicy.execute(operation, () => false)).rejects.toBe(failure);
    expect(operation).toHaveBeenCalledTimes(2);
  });

  test('validates retry options and immediately returns successful results', async () => {
    expect(() => new RetryPolicy({ maxRetries: 1.5, baseDelayMs: 0 })).toThrow();
    expect(() => new RetryPolicy({ maxRetries: 1, baseDelayMs: Number.NaN })).toThrow();
    expect(() => new RetryPolicy({ maxRetries: 1, baseDelayMs: 0, backoffFactor: 0 })).toThrow();
    await expect(new RetryPolicy({ maxRetries: 0, baseDelayMs: 0 }).execute(async () => 42)).resolves.toBe(42);
  });
});
