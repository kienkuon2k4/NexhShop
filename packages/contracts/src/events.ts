import { z } from 'zod';

/**
 * Envelope chung cho mọi domain event đi qua RabbitMQ.
 * `id` dùng để consumer khử trùng lặp, `correlationId` để nối trace xuyên service.
 */
export const eventEnvelopeSchema = <T extends z.ZodType>(type: string, payload: T) =>
  z.object({
    id: z.uuid(),
    type: z.literal(type),
    version: z.number().int().positive(),
    occurredAt: z.iso.datetime({ offset: true }),
    producer: z.string().min(1),
    correlationId: z.string().min(1).optional(),
    payload,
  });

export type EventEnvelope<TType extends string, TPayload> = {
  id: string;
  type: TType;
  version: number;
  occurredAt: string;
  producer: string;
  correlationId?: string;
  payload: TPayload;
};
