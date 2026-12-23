export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number; // e.g. 0.20 for 20%
  discountPercent?: number; // e.g. 10 for 10%
}

export interface InvoiceCalculationResult {
  subtotal: number;
  totalDiscount: number;
  taxableAmount: number;
  totalTax: number;
  shippingFee: number;
  grandTotal: number;
  itemCount: number;
}

export class InvoiceCalculator {
  constructor(private defaultTaxRate: number = 0.2, private shippingThreshold: number = 100) {
    if (!Number.isFinite(defaultTaxRate) || defaultTaxRate < 0) {
      throw new Error("Default tax rate must be a non-negative finite number");
    }
    if (!Number.isFinite(shippingThreshold) || shippingThreshold < 0) {
      throw new Error("Shipping threshold must be a non-negative finite number");
    }
  }

  public calculate(items: InvoiceItem[], shippingFee: number = 10, couponDiscountPercent: number = 0): InvoiceCalculationResult {
    if (!items || !Array.isArray(items)) {
      throw new Error("Invalid items array provided");
    }

    if (!Number.isFinite(shippingFee) || shippingFee < 0) {
      throw new Error("Shipping fee must be a non-negative finite number");
    }

    if (!Number.isFinite(couponDiscountPercent) || couponDiscountPercent < 0 || couponDiscountPercent > 100) {
      throw new Error("Coupon discount percent must be between 0 and 100");
    }

    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let itemCount = 0;

    for (const item of items) {
      if (!item || !Number.isFinite(item.quantity) || item.quantity < 0 ||
          !Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
        const itemId = item && typeof item.id === 'string' ? item.id : 'unknown';
        throw new Error(`Invalid quantity or unit price for item ${itemId}`);
      }

      const itemGross = item.quantity * item.unitPrice;
      subtotal += itemGross;
      itemCount += item.quantity;

      const itemDiscountPct = item.discountPercent ?? 0;
      if (!Number.isFinite(itemDiscountPct) || itemDiscountPct < 0 || itemDiscountPct > 100) {
        throw new Error(`Invalid discount percent for item ${item.id}`);
      }

      const itemDiscountAmount = (itemGross * itemDiscountPct) / 100;
      totalDiscount += itemDiscountAmount;

      const taxableBase = itemGross - itemDiscountAmount;
      const rate = item.taxRate !== undefined ? item.taxRate : this.defaultTaxRate;
      if (!Number.isFinite(rate) || rate < 0) {
        throw new Error(`Invalid tax rate for item ${item.id}`);
      }
      totalTax += taxableBase * rate;

      if (![itemGross, subtotal, itemCount, itemDiscountAmount, totalDiscount, totalTax].every(Number.isFinite)) {
        throw new Error("Invoice values exceed the supported numeric range");
      }
    }

    const globalCouponDiscount = ((subtotal - totalDiscount) * couponDiscountPercent) / 100;
    totalDiscount += globalCouponDiscount;

    const taxableAmount = this.roundMoney(Math.max(0, subtotal - totalDiscount));
    
    // Recalculate tax proportionally if global coupon applies
    if (couponDiscountPercent > 0 && subtotal > 0) {
      const adjustmentRatio = 1 - (couponDiscountPercent / 100);
      totalTax *= adjustmentRatio;
    }

    if (![totalDiscount, taxableAmount, totalTax].every(Number.isFinite)) {
      throw new Error("Invoice values exceed the supported numeric range");
    }

    let finalShipping = shippingFee;
    if (taxableAmount >= this.shippingThreshold || taxableAmount === 0) {
      finalShipping = 0;
    }

    const roundedTax = this.roundMoney(totalTax);
    const roundedShipping = this.roundMoney(finalShipping);
    const grandTotal = this.roundMoney(taxableAmount + roundedTax + roundedShipping);

    return {
      subtotal: this.roundMoney(subtotal),
      totalDiscount: this.roundMoney(totalDiscount),
      taxableAmount,
      totalTax: roundedTax,
      shippingFee: roundedShipping,
      grandTotal,
      itemCount
    };
  }

  private roundMoney(value: number): number {
    return Number(value.toFixed(2));
  }
}
