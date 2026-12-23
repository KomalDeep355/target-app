export interface InventoryItemRecord {
  sku: string;
  name: string;
  quantity: number;
  reserved: number;
  warehouseId: string;
  reorderLevel: number;
}

export class InventoryLedger {
  private inventory: Map<string, InventoryItemRecord> = new Map();
  private auditLog: Array<{ timestamp: number; sku: string; action: string; qtyChange: number; warehouseId: string }> = [];

  public addItem(record: InventoryItemRecord): void {
    if (!record || !this.isIdentifier(record.sku) || !this.isIdentifier(record.warehouseId) ||
        !this.isIdentifier(record.name) ||
        !this.isNonNegativeSafeInteger(record.quantity) ||
        !this.isNonNegativeSafeInteger(record.reserved) ||
        !this.isNonNegativeSafeInteger(record.reorderLevel) ||
        record.reserved > record.quantity) {
      throw new Error("Invalid inventory record parameters");
    }
    const key = `${record.warehouseId}:${record.sku}`;
    if (this.inventory.has(key)) {
      throw new Error(`Item ${record.sku} already exists in warehouse ${record.warehouseId}`);
    }
    this.inventory.set(key, { ...record });
    this.logAction(record.sku, 'ADD', record.quantity, record.warehouseId);
  }

  public adjustStock(warehouseId: string, sku: string, delta: number): number {
    this.validateIdentifiers(warehouseId, sku);
    if (!Number.isSafeInteger(delta)) {
      throw new Error("Stock adjustment must be a safe integer");
    }

    const key = `${warehouseId}:${sku}`;
    const item = this.inventory.get(key);
    if (!item) {
      throw new Error(`Item ${sku} not found in warehouse ${warehouseId}`);
    }

    const newQty = item.quantity + delta;
    if (!Number.isSafeInteger(newQty)) {
      throw new Error("Adjusted stock exceeds the supported numeric range");
    }
    if (newQty < 0) {
      throw new Error(`Insufficient stock for ${sku} in warehouse ${warehouseId}. Cannot drop below zero.`);
    }

    if (newQty < item.reserved) {
      throw new Error(`Stock cannot drop below reserved quantity (${item.reserved})`);
    }

    item.quantity = newQty;
    this.inventory.set(key, item);
    this.logAction(sku, delta >= 0 ? 'RESTOCK' : 'DEDUCT', delta, warehouseId);

    return item.quantity;
  }

  public reserveStock(warehouseId: string, sku: string, qty: number): boolean {
    this.validateIdentifiers(warehouseId, sku);
    this.validatePositiveQuantity(qty, "Reservation");
    const key = `${warehouseId}:${sku}`;
    const item = this.inventory.get(key);
    if (!item) {
      throw new Error(`Item ${sku} not found in warehouse ${warehouseId}`);
    }

    const available = item.quantity - item.reserved;
    if (available < qty) {
      return false; // Not enough available stock to reserve
    }

    item.reserved += qty;
    this.inventory.set(key, item);
    this.logAction(sku, 'RESERVE', qty, warehouseId);
    return true;
  }

  public releaseReservation(warehouseId: string, sku: string, qty: number): void {
    this.validateIdentifiers(warehouseId, sku);
    this.validatePositiveQuantity(qty, "Release");
    const key = `${warehouseId}:${sku}`;
    const item = this.inventory.get(key);
    if (!item) {
      throw new Error(`Item ${sku} not found in warehouse ${warehouseId}`);
    }

    if (item.reserved < qty) {
      throw new Error(`Cannot release more than currently reserved (${item.reserved})`);
    }

    item.reserved -= qty;
    this.inventory.set(key, item);
    this.logAction(sku, 'RELEASE', qty, warehouseId);
  }

  public checkReorderNeeded(warehouseId: string, sku: string): boolean {
    this.validateIdentifiers(warehouseId, sku);
    const key = `${warehouseId}:${sku}`;
    const item = this.inventory.get(key);
    if (!item) {
      throw new Error(`Item ${sku} not found in warehouse ${warehouseId}`);
    }
    return item.quantity <= item.reorderLevel;
  }

  private logAction(sku: string, action: string, qtyChange: number, warehouseId: string): void {
    this.auditLog.push({
      timestamp: Date.now(),
      sku,
      action,
      qtyChange,
      warehouseId
    });
  }

  public getAuditLog() {
    return [...this.auditLog];
  }

  private isIdentifier(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
  }

  private isNonNegativeSafeInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  }

  private validateIdentifiers(warehouseId: string, sku: string): void {
    if (!this.isIdentifier(warehouseId) || !this.isIdentifier(sku)) {
      throw new Error("A valid warehouse ID and SKU are required");
    }
  }

  private validatePositiveQuantity(quantity: number, operation: string): void {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new Error(`${operation} quantity must be a positive safe integer`);
    }
  }
}
