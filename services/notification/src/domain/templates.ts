import type { OrderStatusChangedPayload, OrderSummary, RefundAccountNeededPayload, ReviewCreatedPayload, ReviewRepliedPayload } from '@nextshop/contracts';

export type Draft = {
  userId: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  role: 'buyer' | 'seller';
  /** Có gửi email kèm không (chỉ các mốc quan trọng, tránh làm phiền). */
  email: boolean;
};

const BUYER_LINK = '/tai-khoan?tab=orders';
const SELLER_LINK = '/kenh-nguoi-ban?tab=orders';
/** Mở danh sách đơn, lọc sẵn đúng đơn này. */
const orderLink = (page: string, orderNumber: string) => `${page}&don=${encodeURIComponent(orderNumber)}`;
const money = (value: number) => `${value.toLocaleString('vi-VN')}₫`;

/**
 * Ai nhận thông báo gì cho một mốc của đơn. Không báo cho chính người vừa thao tác (shop tự đổi trạng thái thì chỉ
 * người mua nhận; người mua tự hủy thì chỉ shop nhận).
 */
export function draftsFor(event: OrderStatusChangedPayload): Draft[] {
  const order = `#${event.orderNumber}`;
  const buyer = (title: string, body: string, email = false): Draft =>
    ({ userId: event.buyerId, kind: `order.${event.type.toLowerCase()}`, title, body, link: orderLink(BUYER_LINK, event.orderNumber), role: 'buyer', email });
  const seller = (title: string, body: string, email = false): Draft =>
    ({ userId: event.sellerId, kind: `order.${event.type.toLowerCase()}`, title, body, link: orderLink(SELLER_LINK, event.orderNumber), role: 'seller', email });

  switch (event.type) {
    case 'CREATED':
      return event.status === 'AWAITING_PAYMENT'
        ? [buyer(`Đơn ${order} chờ thanh toán`, `Đơn ${money(event.total)} tại ${event.shopName} được giữ hàng đến hạn thanh toán.`, true)]
        : [
          buyer(`Đặt hàng thành công ${order}`, `${event.shopName} sẽ xác nhận đơn ${money(event.total)} sớm.`, true),
          seller(`Đơn mới ${order}`, `Đơn ${money(event.total)} đang chờ shop xác nhận.`, true),
        ];
    case 'PAYMENT_SUCCEEDED':
      return [
        buyer(`Đã thanh toán ${order}`, `Đã nhận ${money(event.total)}. ${event.shopName} sẽ xác nhận đơn sớm.`, true),
        seller(`Đơn mới ${order} (đã thanh toán)`, `Đơn ${money(event.total)} đang chờ shop xác nhận.`, true),
      ];
    case 'PAYMENT_EXPIRED':
      return [buyer(`Đơn ${order} đã hủy`, 'Quá hạn thanh toán nên đơn tự hủy. Bạn có thể đặt lại.', true)];
    case 'STATUS_CHANGED':
      if (event.status === 'CANCELLED') {
        const reason = event.note ? ` Lý do: ${event.note}` : '';
        return event.actor === 'BUYER'
          ? [seller(`Người mua hủy đơn ${order}`, `Đơn ${money(event.total)} đã bị hủy.${reason}`)]
          : [buyer(`Đơn ${order} đã bị hủy`, `${event.shopName} đã hủy đơn.${reason}`, true)];
      }
      if (event.status === 'DELIVERED' && event.actor === 'BUYER') {
        return [seller(`Đơn ${order}: người mua đã nhận hàng`, `Đơn ${money(event.total)} đã hoàn tất.`)];
      }
      return [buyer(`Đơn ${order}: ${event.label}`, shipmentText(event) ?? `${event.shopName} cập nhật đơn của bạn.`,
        event.status === 'SHIPPED' || event.status === 'DELIVERED')];
    case 'SHIPMENT_UPDATED':
      switch (event.order?.shipment?.stage) {
        case 'OUT_FOR_DELIVERY':
          return [buyer(`Đơn ${order} đang được giao tới bạn`, event.note ?? 'Hãy để ý điện thoại để nhận hàng nhé.')];
        case 'DELIVERY_FAILED':
          return [buyer(`Đơn ${order} giao không thành công`,
            `${event.note ? `Lý do: ${event.note}. ` : ''}${event.shopName} sẽ liên hệ để giao lại.`, true)];
        default:
          return [];
      }
    case 'RETURN_REQUESTED':
      return [seller(`Yêu cầu trả hàng ${order}`, event.note ? `Lý do: ${event.note}` : 'Người mua gửi yêu cầu trả hàng.', true)];
    case 'RETURN_APPROVED':
      return [buyer(`Chấp nhận trả hàng ${order}`, `${event.shopName} chấp nhận trả hàng và hoàn tiền cho bạn.`, true)];
    case 'RETURN_REJECTED':
      return [buyer(`Từ chối trả hàng ${order}`, event.note ? `Lý do: ${event.note}` : `${event.shopName} từ chối yêu cầu trả hàng.`, true)];
    case 'REFUND_REQUIRED':
      return [buyer(`Đơn ${order} chờ hoàn tiền`, `NextShop sẽ hoàn ${event.note ?? money(event.total)} bạn đã thanh toán.`, true)];
    case 'REFUNDED':
      return [buyer(`Đã hoàn tiền đơn ${order}`, `NextShop đã hoàn ${event.note ?? money(event.total)} cho bạn.`, true)];
    default:
      // Ghi chú nội bộ (vd. nhập lại kho) không cần báo.
      return [];
  }
}

/** Câu báo đơn giao bằng đơn vị nào; null: không phải lúc bàn giao, hoặc không có vận đơn. */
function shipmentText({ status, order }: OrderStatusChangedPayload) {
  if (status !== 'SHIPPED' || !order?.shipment) return null;
  const { carrier, trackingCode } = order.shipment;
  return `Giao bằng ${carrier}${trackingCode ? `, mã vận đơn ${trackingCode}` : ''}.`;
}

/** Chưa biết chuyển tiền hoàn vào đâu: nhờ người mua thêm tài khoản ngân hàng. */
export const refundAccountDraft = ({ buyerId, orderNumber, amount }: RefundAccountNeededPayload): Draft => ({
  userId: buyerId, kind: 'refund.account_needed', title: `Thêm tài khoản nhận tiền hoàn đơn #${orderNumber}`,
  body: `Bạn được hoàn ${money(amount)}. Thêm tài khoản ngân hàng để NextShop chuyển tiền cho bạn.`,
  link: '/tai-khoan?tab=profile', role: 'buyer', email: true,
});

const short = (text: string, max = 80) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Có đánh giá mới: báo shop. */
export const reviewCreatedDraft = ({ sellerId, productTitle, userName, rating, comment }: ReviewCreatedPayload): Draft => ({
  userId: sellerId, kind: 'review.created', title: `Đánh giá ${rating} sao: ${short(productTitle, 60)}`,
  body: `${userName}: ${short(comment, 160)}`, link: '/kenh-nguoi-ban?tab=reviews', role: 'seller', email: false,
});

/** Shop trả lời đánh giá: báo người viết. */
export const reviewRepliedDraft = ({ buyerId, shopName, productTitle, productSlug, reply }: ReviewRepliedPayload): Draft => ({
  userId: buyerId, kind: 'review.replied', title: `${shopName} trả lời đánh giá của bạn`, body: `${short(productTitle, 60)}: ${short(reply, 160)}`,
  link: productSlug ? `/san-pham/${encodeURIComponent(productSlug)}#danh-gia` : BUYER_LINK, role: 'buyer', email: false,
});

export const escape = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

const PAYMENT_LABELS: Record<OrderSummary['paymentMethod'], string> = {
  COD: 'Thanh toán khi nhận hàng', VIETQR: 'Chuyển khoản VietQR', CARD: 'Thẻ',
};

/** Bảng hàng, tiền và nơi nhận của đơn. Email cho shop không kèm địa chỉ người mua (xem trong kênh người bán). */
function orderHtml(order: OrderSummary, total: number, role: Draft['role']) {
  const cell = 'padding:8px 0;border-bottom:1px solid #e2e8f0;vertical-align:top';
  const items = order.items.map(item => `<tr>
<td style="${cell}">${escape(item.title)}${item.variant ? `<br><span style="color:#64748b">${escape(item.variant)}</span>` : ''}
<br><span style="color:#64748b">${item.quantity} × ${money(item.unitPrice)}</span></td>
<td style="${cell};text-align:right;white-space:nowrap">${money(item.unitPrice * item.quantity)}</td></tr>`);
  const line = (label: string, value: string, style = '') =>
    `<tr><td style="padding:4px 0;${style}">${label}</td><td style="padding:4px 0;text-align:right;white-space:nowrap;${style}">${value}</td></tr>`;
  const info = (label: string, value: string) => `<p style="margin:0 0 4px"><span style="color:#64748b">${label}:</span> ${escape(value)}</p>`;
  const due = order.paymentDueAt && new Date(order.paymentDueAt)
    .toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' });
  const { shipment } = order;
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:0 0 16px">
${items.join('\n')}
${line('Tiền hàng', money(order.subtotal), 'padding-top:12px')}
${line('Phí giao hàng', money(order.shippingFee))}
${order.discount > 0 ? line('Giảm giá', `-${money(order.discount)}`, 'color:#047857') : ''}
${line('Tổng cộng', money(total), 'font-weight:bold;font-size:16px')}
</table>
<div style="font-size:14px;margin:0 0 20px">
${info('Thanh toán', PAYMENT_LABELS[order.paymentMethod])}
${due ? info('Hạn thanh toán', due) : ''}
${role === 'buyer' ? info('Giao tới', order.shipTo) : ''}
${shipment ? info('Vận chuyển', [shipment.carrier, shipment.trackingCode].filter(Boolean).join(' · ')) : ''}
${shipment?.trackUrl ? `<p style="margin:0"><a href="${escape(shipment.trackUrl)}" style="color:#0369a1">Tra cứu hành trình</a></p>` : ''}
</div>`;
}

/**
 * Email (HTML) cho một thông báo, kèm nội dung đơn nếu có. Chỉ dùng bảng và style ngay trên thẻ vì hộp thư bỏ CSS khác;
 * mọi nội dung đều được escape.
 */
export function emailHtml(draft: Pick<Draft, 'title' | 'body' | 'link' | 'role'>, webUrl: string,
  event?: Pick<OrderStatusChangedPayload, 'order' | 'total'>) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0f172a;color:#ffffff;padding:16px 24px;font-size:18px;font-weight:bold">Next<span style="color:#fbbf24">Shop</span></td></tr>
<tr><td style="padding:24px">
<h2 style="margin:0 0 8px;font-size:20px">${escape(draft.title)}</h2>
<p style="margin:0 0 20px;line-height:1.5">${escape(draft.body)}</p>
${event?.order ? orderHtml(event.order, event.total, draft.role) : ''}
<a href="${escape(`${webUrl}${draft.link}`)}" style="display:inline-block;background:#fbbf24;color:#0f172a;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${event ? 'Xem đơn hàng' : 'Mở trang của tôi'}</a>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;color:#64748b;font-size:12px">Email tự động từ NextShop, vui lòng không trả lời. Cần hỗ trợ, hãy nhắn cho NextShop ngay trên web.</td></tr>
</table></body></html>`;
}
