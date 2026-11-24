import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const schema = readFileSync(new URL('../../schema.sql', import.meta.url), 'utf8');

export class OrderStore {
  constructor(filename) {
    this.db = new DatabaseSync(filename);
    try {
      this.db.exec(schema);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close() {
    this.db.close();
  }

  transaction(run) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  receiveStock(shopId, sku, quantity) {
    if (!shopId || !sku || !Number.isSafeInteger(quantity) || quantity < 0) {
      throw new Error('Thông tin nhập kho không hợp lệ.');
    }
    const result = this.db.prepare(`
      INSERT INTO inventory (sku, shop_id, on_hand) VALUES (?, ?, ?)
      ON CONFLICT (sku) DO UPDATE SET on_hand = on_hand + excluded.on_hand
      WHERE inventory.shop_id = excluded.shop_id
    `).run(sku, shopId, quantity);
    if (!result.changes) throw new Error('SKU thuộc gian hàng khác.');
  }

  inventoryFor(shopId) {
    return this.db.prepare(`
      SELECT sku, on_hand, reserved, on_hand - reserved AS available
      FROM inventory WHERE shop_id = ? ORDER BY sku
    `).all(shopId);
  }

  enqueue({ id, buyerId, shopId, items }) {
    if (!id || !buyerId || !shopId || !Array.isArray(items) || !items.length) {
      throw new Error('Yêu cầu đặt hàng không hợp lệ.');
    }
    const totals = new Map();
    for (const { sku, quantity } of items) {
      const total = (totals.get(sku) ?? 0) + quantity;
      if (typeof sku !== 'string' || !sku || !Number.isSafeInteger(quantity)
        || quantity < 1 || !Number.isSafeInteger(total)) {
        throw new Error('Mặt hàng hoặc số lượng đặt không hợp lệ.');
      }
      totals.set(sku, total);
    }
    const payload = JSON.stringify([...totals.keys()].sort().map(sku => ({
      sku, quantity: totals.get(sku),
    })));

    return this.transaction(() => {
      this.db.prepare(`
        INSERT INTO order_requests (id, buyer_id, shop_id, items)
        VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
      `).run(id, buyerId, shopId, payload);
      const request = this.get(id);
      if (request.buyer_id !== buyerId || request.shop_id !== shopId || request.items !== payload) {
        throw new Error('Mã yêu cầu đã được dùng cho đơn khác.');
      }
      return request.status;
    });
  }

  // Called for a queue delivery. A re-delivery returns the committed result.
  process(id) {
    return this.transaction(() => {
      const request = this.get(id);
      if (request.status !== 'QUEUED') return request.status;
      const items = JSON.parse(request.items);
      const available = this.db.prepare(`
        SELECT on_hand - reserved AS available FROM inventory WHERE sku = ? AND shop_id = ?
      `);
      if (items.some(({ sku, quantity }) => (available.get(sku, request.shop_id)?.available ?? 0) < quantity)) {
        return this.recordStatus(id, 'OUT_OF_STOCK', request.buyer_id);
      }
      const reserve = this.db.prepare('UPDATE inventory SET reserved = reserved + ? WHERE sku = ?');
      for (const { sku, quantity } of items) reserve.run(quantity, sku);
      return this.recordStatus(id, 'PENDING', request.buyer_id);
    });
  }

  statusForBuyer(id, buyerId) {
    return this.db.prepare('SELECT status FROM order_requests WHERE id = ? AND buyer_id = ?')
      .get(id, buyerId)?.status;
  }

  queuedRequestIds(limit = 100) {
    return this.db.prepare(`
      SELECT id FROM order_requests WHERE status = 'QUEUED' ORDER BY rowid LIMIT ?
    `).all(limit).map(({ id }) => id);
  }

  ordersForShop(shopId) {
    return this.db.prepare(`
      SELECT id, status, items, created_at FROM order_requests
      WHERE shop_id = ? AND status NOT IN ('QUEUED', 'OUT_OF_STOCK')
      ORDER BY created_at DESC, rowid DESC
    `).all(shopId).map(order => ({ ...order, items: JSON.parse(order.items) }));
  }

  updateStatus(id, shopId, nextStatus) {
    return this.transaction(() => {
      const order = this.get(id);
      if (order.shop_id !== shopId) throw new Error('Không tìm thấy đơn của gian hàng.');
      const allowed = {
        PENDING: ['PACKING', 'CANCELLED'],
        PACKING: ['SHIPPED', 'CANCELLED'],
        SHIPPED: ['DELIVERED'],
        DELIVERED: [],
        CANCELLED: [],
      };
      const transitions = allowed[order.status];
      if (transitions && order.status === nextStatus) return nextStatus;
      if (!transitions?.includes(nextStatus)) throw new Error('Không thể chuyển trạng thái đơn.');

      if (nextStatus === 'CANCELLED' || nextStatus === 'SHIPPED') {
        const release = this.db.prepare(`
          UPDATE inventory SET reserved = reserved - ?, on_hand = on_hand - ?
          WHERE sku = ? AND shop_id = ?
        `);
        for (const { sku, quantity } of JSON.parse(order.items)) {
          const shipped = nextStatus === 'SHIPPED' ? quantity : 0;
          if (!release.run(quantity, shipped, sku, shopId).changes) {
            throw new Error('Không tìm thấy tồn kho của đơn.');
          }
        }
      }
      return this.recordStatus(id, nextStatus, shopId);
    });
  }

  get(id) {
    const request = this.db.prepare('SELECT * FROM order_requests WHERE id = ?').get(id);
    if (!request) throw new Error('Không tìm thấy yêu cầu đặt hàng.');
    return request;
  }

  recordStatus(id, status, actorId) {
    this.db.prepare('UPDATE order_requests SET status = ? WHERE id = ?').run(status, id);
    this.db.prepare('INSERT INTO order_events (order_id, actor_id, status) VALUES (?, ?, ?)')
      .run(id, actorId, status);
    return status;
  }
}
