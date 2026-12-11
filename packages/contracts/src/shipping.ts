import { z } from 'zod';

// ---------- Vận đơn (giao hàng của một đơn) ----------

/** SELF: shop tự giao. NEXTSHIP: đơn vị giả lập cho demo, hành trình tự chạy. */
export const carrierSchema = z.enum(['GHN', 'GHTK', 'VIETTEL_POST', 'JT', 'SPX', 'SELF', 'NEXTSHIP']);
export type Carrier = z.infer<typeof carrierSchema>;

/**
 * `tracking`: MANUAL là shop nhập mã vận đơn, NONE là không có mã, AUTO là hệ thống sinh mã. `trackUrl`: trang tra cứu
 * của đơn vị (Viettel Post không mở sẵn được theo mã nên chỉ có trang chung).
 */
export const CARRIERS: Record<Carrier, {
  label: string; tracking: 'MANUAL' | 'NONE' | 'AUTO'; trackUrl?: (code: string) => string;
}> = {
  GHN: { label: 'Giao Hàng Nhanh (GHN)', tracking: 'MANUAL', trackUrl: code => `https://donhang.ghn.vn/?order_code=${encodeURIComponent(code)}` },
  GHTK: { label: 'Giao Hàng Tiết Kiệm (GHTK)', tracking: 'MANUAL', trackUrl: code => `https://i.ghtk.vn/${encodeURIComponent(code)}` },
  VIETTEL_POST: { label: 'Viettel Post', tracking: 'MANUAL', trackUrl: () => 'https://viettelpost.vn/tra-cuu-hanh-trinh-don/' },
  JT: { label: 'J&T Express', tracking: 'MANUAL', trackUrl: code => `https://jtexpress.vn/vi/tracking?type=track&billcode=${encodeURIComponent(code)}` },
  SPX: { label: 'SPX Express', tracking: 'MANUAL', trackUrl: code => `https://spx.vn/track?${encodeURIComponent(code)}` },
  SELF: { label: 'Shop tự giao', tracking: 'NONE' },
  NEXTSHIP: { label: 'NextShip (giả lập)', tracking: 'AUTO' },
};

/** Trang tra cứu vận đơn ở đơn vị vận chuyển; null: không có. */
export const trackingUrl = (carrier: Carrier, code: string | null) => (code && CARRIERS[carrier].trackUrl?.(code)) || null;

/** Thông tin vận đơn shop nhập khi bàn giao. Mã chỉ nhận với đơn vị có mã do shop nhập. */
export const shipmentInputSchema = z.object({
  carrier: carrierSchema,
  trackingCode: z.string().trim().toUpperCase().max(40, 'Mã vận đơn tối đa 40 ký tự.').optional(),
}).superRefine(({ carrier, trackingCode }, ctx) => {
  if (CARRIERS[carrier].tracking === 'MANUAL' && !/^[A-Z0-9][A-Z0-9.-]{4,39}$/.test(trackingCode ?? '')) {
    ctx.addIssue({ code: 'custom', path: ['trackingCode'], message: 'Mã vận đơn gồm 5-40 chữ cái không dấu, số, dấu chấm hoặc gạch ngang.' });
  }
}).transform(({ carrier, trackingCode }) => ({
  carrier, trackingCode: CARRIERS[carrier].tracking === 'MANUAL' ? trackingCode! : null,
}));
export type ShipmentInput = z.output<typeof shipmentInputSchema>;

/** Chặng của đơn đang giao. HANDED_OVER: vừa bàn giao. DELIVERY_FAILED: giao không được, chờ giao lại hoặc trả về shop. */
export const shipmentStageSchema = z.enum(['HANDED_OVER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED']);
export type ShipmentStage = z.infer<typeof shipmentStageSchema>;

export const SHIPMENT_STAGE_LABELS: Record<ShipmentStage, string> = {
  HANDED_OVER: 'Đã bàn giao',
  IN_TRANSIT: 'Đang vận chuyển',
  OUT_FOR_DELIVERY: 'Đang giao tới người nhận',
  DELIVERY_FAILED: 'Giao không thành công',
};

export const shipmentProgressSchema = z.object({
  stage: z.enum(['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED']),
  /** Vị trí, hoặc lý do giao không thành công. */
  note: z.string().trim().max(300).optional(),
}).refine(({ stage, note }) => stage !== 'DELIVERY_FAILED' || !!note, {
  path: ['note'], message: 'Hãy ghi lý do giao không thành công.',
});
export type ShipmentProgress = z.infer<typeof shipmentProgressSchema>;

export type ShipmentDto = {
  carrier: Carrier;
  trackingCode: string | null;
  stage: ShipmentStage;
  /** Hành trình tự chạy (NextShip giả lập), shop không phải cập nhật. */
  automatic: boolean;
};
