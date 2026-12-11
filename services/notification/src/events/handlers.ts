import { ORDER_STATUS_CHANGED, orderStatusChangedPayloadSchema } from '@nextshop/contracts';
import type { EventHandler } from '@nextshop/platform/messaging';
import { insertDrafts } from '../data/repository.ts';
import { draftsFor } from '../domain/templates.ts';

/** Mỗi mốc của đơn: ghi thông báo cho người liên quan (inbox của consumer chặn ghi trùng khi sự kiện lặp). */
export const notificationHandlers = (webUrl: string): Record<string, EventHandler> => ({
  [ORDER_STATUS_CHANGED]: async (event, client) => {
    const payload = orderStatusChangedPayloadSchema.parse(event.payload);
    await insertDrafts(client, draftsFor(payload), webUrl, payload);
  },
});
