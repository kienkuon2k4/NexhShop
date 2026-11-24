import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { OrderStore } from './order-store.mjs';

test('two workers compete for the last unit, with safe redelivery, cancellation and shipment', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nextshop-orders-'));
  const filename = join(directory, 'orders.sqlite');
  const store = new OrderStore(filename);
  const items = [{ sku: 'SKU-1', quantity: 1 }];
  const requests = ['a', 'b'].map(id => ({ id, buyerId: id, shopId: 'shop', items }));

  function processInWorker(id) {
    return new Promise((resolve, reject) => {
      const worker = new Worker(`
        import { parentPort, workerData } from 'node:worker_threads';
        import { OrderStore } from ${JSON.stringify(new URL('./order-store.mjs', import.meta.url).href)};
        const store = new OrderStore(workerData.filename);
        const status = store.process(workerData.id);
        store.close();
        parentPort.postMessage(status);
      `, { eval: true, workerData: { filename, id } });
      worker.once('message', resolve);
      worker.once('error', reject);
    });
  }

  try {
    store.receiveStock('shop', 'SKU-1', 1);
    for (const request of requests) assert.equal(store.enqueue(request), 'QUEUED');
    const results = await Promise.all(requests.map(({ id }) => processInWorker(id)));
    assert.deepEqual([...results].sort(), ['OUT_OF_STOCK', 'PENDING']);
    const winner = requests[results.indexOf('PENDING')];
    assert.equal(store.enqueue(winner), 'PENDING');
    assert.equal(store.process(winner.id), 'PENDING');
    assert.equal(store.inventoryFor('shop')[0].available, 0);
    assert.equal(store.ordersForShop('shop').length, 1);
    assert.equal(store.statusForBuyer(winner.id, 'another-buyer'), undefined);
    assert.throws(() => store.updateStatus(winner.id, 'another-shop', 'CANCELLED'));

    store.updateStatus(winner.id, 'shop', 'CANCELLED');
    store.updateStatus(winner.id, 'shop', 'CANCELLED');
    assert.equal(store.inventoryFor('shop')[0].available, 1);

    store.enqueue({ id: 'c', buyerId: 'c', shopId: 'shop', items });
    assert.equal(store.process('c'), 'PENDING');
    store.updateStatus('c', 'shop', 'PACKING');
    store.updateStatus('c', 'shop', 'SHIPPED');
    store.updateStatus('c', 'shop', 'SHIPPED');
    assert.throws(() => store.updateStatus('c', 'shop', 'CANCELLED'));
    const { on_hand, reserved, available } = store.inventoryFor('shop')[0];
    assert.deepEqual({ on_hand, reserved, available }, { on_hand: 0, reserved: 0, available: 0 });
  } finally {
    store.close();
    await rm(directory, { recursive: true });
  }
});

test('an unavailable line leaves the rest of the order inventory intact', () => {
  const store = new OrderStore(':memory:');
  try {
    store.receiveStock('shop', 'SKU-1', 1);
    store.enqueue({
      id: 'a', buyerId: 'buyer', shopId: 'shop',
      items: [{ sku: 'SKU-1', quantity: 1 }, { sku: 'SKU-2', quantity: 1 }],
    });
    assert.equal(store.process('a'), 'OUT_OF_STOCK');
    assert.equal(store.inventoryFor('shop')[0].available, 1);
    assert.equal(store.ordersForShop('shop').length, 0);
  } finally {
    store.close();
  }
});
