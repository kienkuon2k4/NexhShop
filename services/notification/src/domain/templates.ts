import type { OrderStatusChangedPayload } from '@nextshop/contracts';

export type Draft = {
  userId: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  /** Có gửi email kèm không (chỉ các mốc quan trọng, tránh làm phiền). */
  email: boolean;
};

const BUYER_LINK = '/tai-khoan?tab=orders';
const SELLER_LINK = '/kenh-nguoi-ban?tab=orders';
const money = (value: number) => `${value.toLocaleString('vi-VN')}₫`;

/**
 * Ai nhận thông báo gì cho một mốc của đơn. Không báo cho chính người vừa thao tác (shop tự đổi trạng thái thì chỉ
 * người mua nhận; người mua tự hủy thì chỉ shop nhận).
 */
export function draftsFor(event: OrderStatusChangedPayload): Draft[] {
  const order = `#${event.orderNumber}`;
  const buyer = (title: string, body: string, email = false): Draft =>
    ({ userId: event.buyerId, kind: `order.${event.type.toLowerCase()}`, title, body, link: BUYER_LINK, email });
  const seller = (title: string, body: string, email = false): Draft =>
    ({ userId: event.sellerId, kind: `order.${event.type.toLowerCase()}`, title, body, link: SELLER_LINK, email });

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
      return [buyer(`Đơn ${order}: ${event.label}`, `${event.shopName} cập nhật đơn của bạn.`,
        event.status === 'SHIPPED' || event.status === 'DELIVERED')];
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

export const escape = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

/** Email đơn giản (HTML) cho một thông báo; mọi nội dung đều được escape. */
export function emailHtml(draft: Pick<Draft, 'title' | 'body' | 'link'>, webUrl: string) {
  return `<!doctype html><html lang="vi"><body style="font-family:Arial,sans-serif;color:#0f172a">
<h2 style="margin:0 0 8px">${escape(draft.title)}</h2>
<p style="margin:0 0 16px">${escape(draft.body)}</p>
<p><a href="${escape(`${webUrl}${draft.link}`)}" style="background:#f59e0b;color:#0f172a;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold">Xem đơn hàng</a></p>
<p style="color:#64748b;font-size:12px">NextShop — email tự động, vui lòng không trả lời.</p>
</body></html>`;
}
