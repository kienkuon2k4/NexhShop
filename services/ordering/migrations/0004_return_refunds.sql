-- Thời điểm sàn hoàn tiền xong cho yêu cầu trả hàng đã duyệt (NULL: đang chờ hoàn).
ALTER TABLE ordering.returns ADD COLUMN refunded_at TIMESTAMPTZ;

-- Yêu cầu đã duyệt từ trước chưa từng được giao việc hoàn tiền: báo service payment như các yêu cầu mới.
INSERT INTO messaging.outbox (id, type, envelope)
SELECT event_id, 'order.refund_required', jsonb_build_object(
  'id', event_id, 'type', 'order.refund_required', 'version', 1, 'producer', 'ordering', 'correlationId', checkout_id,
  'occurredAt', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'payload', jsonb_build_object('orderId', order_id, 'returnId', return_id, 'checkoutId', checkout_id, 'orderNumber', order_number,
    'buyerId', buyer_id, 'paymentMethod', payment_method, 'amount', refund_amount, 'reason', 'Trả hàng đã được duyệt.'))
FROM (
  SELECT gen_random_uuid() AS event_id, r.id AS return_id, r.refund_amount, o.id AS order_id, o.checkout_id, o.order_number,
    o.buyer_id, o.payment_method
  FROM ordering.returns r JOIN ordering.orders o ON o.id = r.order_id
  WHERE r.status = 'APPROVED' AND r.refund_amount > 0
) AS approved;
