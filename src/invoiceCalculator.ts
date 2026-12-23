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
  constructor(private defaultTaxRate: number = 0.2, private shippingThreshold: number = 100) {}

  public calculate(items: InvoiceItem[], shippingFee: number = 10, couponDiscountPercent: number = 0): InvoiceCalculationResult {
    if (!items || !Array.isArray(items)) {
      throw new Error("Invalid items array provided");
    }

    if (shippingFee < 0) {
      throw new Error("Shipping fee cannot be negative");
    }

    if (couponDiscountPercent < 0 || couponDiscountPercent > 100) {
      throw new Error("Coupon discount percent must be between 0 and 100");
    }

    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let itemCount = 0;

    for (const item of items) {
      if (item.quantity <= 0 || item.unitPrice < 0) {
        throw new Error(`Invalid quantity or unit price for item ${item.id}`);
      }

      const itemGross = item.quantity * item.unitPrice;
      subtotal += itemGross;
      itemCount += item.quantity;

      const itemDiscountPct = item.discountPercent ?? 0;
      if (itemDiscountPct < 0 || itemDiscountPct > 100) {
        throw new Error(`Invalid discount percent for item ${item.id}`);
      }

      const itemDiscountAmount = (itemGross * itemDiscountPct) / 100;
      totalDiscount += itemDiscountAmount;

      const taxableBase = itemGross - itemDiscountAmount;
      const rate = item.taxRate !== undefined ? item.taxRate : this.defaultTaxRate;
      totalTax += taxableBase * rate;
    }

    const globalCouponDiscount = ((subtotal - totalDiscount) * couponDiscountPercent) / 100;
    totalDiscount += globalCouponDiscount;

    const taxableAmount = Math.max(0, subtotal - totalDiscount);
    
    // Recalculate tax proportionally if global coupon applies
    if (couponDiscountPercent > 0 && subtotal > 0) {
      const adjustmentRatio = 1 - (couponDiscountPercent / 100);
      totalTax *= adjustmentRatio;
    }

    let finalShipping = shippingFee;
    if (taxableAmount >= this.shippingThreshold || taxableAmount === 0) {
      finalShipping = 0;
    }

    const grandTotal = taxableAmount + totalTax + finalShipping;

    return {
      subtotal: Number(subtotal.toFixed(2)),
      totalDiscount: Number(totalDiscount.toFixed(2)),
      taxableAmount: Number(taxableAmount.toFixed(2)),
      totalTax: Number(totalTax.toFixed(2)),
      shippingFee: Number(finalShipping.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
      itemCount
    };
  }
}
