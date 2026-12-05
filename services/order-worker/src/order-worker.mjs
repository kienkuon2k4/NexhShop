import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import amqp from 'amqplib';
import { ORDER_REQUESTS_QUEUE as queue } from '@nextshop/contracts';
import { OrderStore } from './order-store.mjs';

const database = resolve(process.env.NEXTSHOP_DB_PATH ?? '.nextshop.sqlite');
const broker = process.env.RABBITMQ_URL ?? 'amqp://localhost';
const store = new OrderStore(database);
const shutdown = new AbortController();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => shutdown.abort());
}

async function run() {
  const connection = await amqp.connect(broker, { timeout: 5000 });
  let disconnected = false;
  connection.on('error', error => console.error(error.message));
  connection.on('close', () => { disconnected = true; });

  try {
    const consumer = await connection.createChannel();
    const publisher = await connection.createConfirmChannel();
    let channelError;
    for (const channel of [consumer, publisher]) {
      channel.on('error', error => { channelError = error; });
      channel.on('close', () => { channelError ??= new Error('RabbitMQ channel closed.'); });
    }
    await publisher.assertQueue(queue, { durable: true, arguments: { 'x-single-active-consumer': true } });
    await consumer.prefetch(1);
    await consumer.consume(queue, message => {
      if (!message) {
        channelError = new Error('RabbitMQ cancelled the order consumer.');
        return;
      }
      try {
        store.process(message.content.toString('utf8'));
        consumer.ack(message);
      } catch (error) {
        channelError = error;
      }
    });

    // The database row is the durable record for publishing. Confirmed messages
    // can be sent again after reconnect. The store handles duplicate delivery.
    const published = new Set();
    while (!disconnected && !shutdown.signal.aborted) {
      if (channelError) throw channelError;
      const pending = store.queuedRequestIds();
      const pendingIds = new Set(pending);
      for (const id of published) {
        if (!pendingIds.has(id)) published.delete(id);
      }
      for (const id of pending) {
        if (published.has(id)) continue;
        await new Promise((accept, reject) => {
          publisher.sendToQueue(queue, Buffer.from(id), { persistent: true, messageId: id }, error => {
            if (error) reject(error);
            else accept();
          });
        });
        published.add(id);
      }
      await delay(300);
    }
  } finally {
    if (!disconnected) await connection.close();
  }
}

try {
  while (!shutdown.signal.aborted) {
    try {
      await run();
    } catch (error) {
      console.error('Order worker:', error);
    }
    if (!shutdown.signal.aborted) await delay(3000);
  }
} finally {
  store.close();
}
