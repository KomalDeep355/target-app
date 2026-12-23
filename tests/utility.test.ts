import { InvoiceCalculator } from '../src/invoiceCalculator';
import { RateLimiter } from '../src/rateLimiter';
import { TokenValidator } from '../src/tokenValidator';
import { InventoryLedger } from '../src/inventoryLedger';
import { RetryPolicy } from '../src/retryPolicy';
import { InputSanitizer } from '../src/inputSanitizer';

describe('Backend Utility Library Happy Path Tests', () => {
  test('InvoiceCalculator happy path', () => {
    const calc = new InvoiceCalculator(0.1, 50);
    const result = calc.calculate([
      { id: '1', description: 'Item A', quantity: 2, unitPrice: 30, taxRate: 0.1 }
    ], 10, 0);

    expect(result.subtotal).toBe(60);
    expect(result.grandTotal).toBe(66);
    expect(result.itemCount).toBe(2);
  });

  test('RateLimiter happy path', () => {
    const limiter = new RateLimiter({ windowMs: 1000, maxRequests: 5 });
    const check = limiter.checkLimit('client-1');
    expect(check.allowed).toBe(true);
    expect(check.remainingRequests).toBe(4);
  });

  test('TokenValidator happy path', () => {
    const validator = new TokenValidator('super-secret-key', 'my-issuer');
    const token = validator.generateToken('user-123', ['admin'], 3600);
    const validation = validator.validateToken(token);
    expect(validation.valid).toBe(true);
    expect(validation.payload?.sub).toBe('user-123');
  });

  test('InventoryLedger happy path', () => {
    const ledger = new InventoryLedger();
    ledger.addItem({
      sku: 'SKU-001',
      name: 'Widget',
      quantity: 100,
      reserved: 10,
      warehouseId: 'WH-1',
      reorderLevel: 20
    });

    const newQty = ledger.adjustStock('WH-1', 'SKU-001', 5);
    expect(newQty).toBe(105);
    expect(ledger.checkReorderNeeded('WH-1', 'SKU-001')).toBe(false);
  });

  test('RetryPolicy happy path', async () => {
    const policy = new RetryPolicy({ maxRetries: 3, baseDelayMs: 10 });
    const res = await policy.execute(async () => 'success');
    expect(res).toBe('success');
  });

  test('InputSanitizer happy path', () => {
    const sanitizer = new InputSanitizer();
    const cleanStr = sanitizer.sanitizeString('  Hello World!  ');
    expect(cleanStr).toBe('Hello World!');

    const cleanEmail = sanitizer.sanitizeEmail('test@example.com');
    expect(cleanEmail).toBe('test@example.com');

    const cleanObj = sanitizer.sanitizeObject({ name: '  Alice  ', bio: 'Hi' });
    expect(cleanObj.name).toBe('Alice');
    expect(cleanObj.bio).toBe('Hi');
  });
});
