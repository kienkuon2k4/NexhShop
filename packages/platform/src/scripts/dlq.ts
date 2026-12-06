// Xem và xử lý tin trong DLQ của một consumer (identity, core, ordering).
//   npm run dlq -- <consumer>                 liệt kê tin trong <consumer>.dlq (không lấy tin ra)
//   npm run dlq -- <consumer> replay [id]     đưa tin (hoặc chỉ tin có id) về hàng đợi chính, đếm lại lượt thử từ đầu
//   npm run dlq -- <consumer> drop <id>       bỏ hẳn một tin (sau khi đã xử lý tay)
// Trong Docker: docker compose exec core node /app/packages/platform/src/scripts/dlq.ts core
// Consumer nhận trùng vẫn an toàn (inbox), nên replay tin đã xử lý rồi cũng không sao.
import amqp, { type GetMessage } from 'amqplib';
import { ATTEMPT_HEADER, ERROR_HEADER, OUTAGE_HEADER } from '../messaging.ts';

const [consumer, action = 'list', onlyId] = process.argv.slice(2);
if (!consumer || !['list', 'replay', 'drop'].includes(action) || (action === 'drop' && !onlyId)) {
  console.error('Cách dùng: dlq.ts <consumer> [list | replay [id] | drop <id>]');
  process.exit(2);
}

const url = process.env.RABBITMQ_URL ?? 'amqp://nextshop:nextshop@localhost:5672';
const dlq = `${consumer}.dlq`;
const connection = await amqp.connect(url);
const probe = await connection.createChannel();
probe.on('error', () => {}); // Hàng đợi không có thì server đóng kênh này; lỗi đã được bắt ở dưới.
try {
  await probe.checkQueue(dlq);
} catch {
  console.error(`Không có hàng đợi ${dlq} (consumer chưa chạy lần nào, hoặc sai tên).`);
  await connection.close().catch(() => {});
  process.exit(1);
}
const channel = await connection.createConfirmChannel();
try {
  // Lấy hết tin ra (chưa ack) để không đọc lại tin vừa trả về; cuối cùng trả lại những tin không xử lý.
  const messages: GetMessage[] = [];
  for (let message = await channel.get(dlq); message; message = await channel.get(dlq)) messages.push(message);

  const idOf = (message: GetMessage) => {
    try {
      return String(JSON.parse(message.content.toString('utf8')).id ?? message.properties.messageId ?? '?');
    } catch {
      return String(message.properties.messageId ?? '(không đọc được)');
    }
  };
  const selected = (message: GetMessage) => !onlyId || idOf(message) === onlyId || message.properties.messageId === onlyId;

  let handled = 0;
  for (const message of messages) {
    const headers = message.properties.headers ?? {};
    if (action === 'list') {
      console.log([idOf(message), message.properties.type ?? '-', `lượt ${headers[ATTEMPT_HEADER] ?? 0}`,
        String(headers[ERROR_HEADER] ?? '')].join('\t'));
      continue;
    }
    if (!selected(message)) continue;
    if (action === 'replay') {
      channel.sendToQueue(consumer, message.content, {
        ...message.properties,
        persistent: true,
        headers: { ...headers, [ATTEMPT_HEADER]: 0, [OUTAGE_HEADER]: 0 },
      });
      await channel.waitForConfirms();
    }
    channel.ack(message);
    handled += 1;
  }
  // Tin không được chọn (hoặc chỉ xem): trả về DLQ, giữ nguyên.
  channel.nackAll(true);
  if (action === 'list') console.log(`${messages.length} tin trong ${dlq}`);
  else console.log(`${action === 'replay' ? 'Đã đưa về' : 'Đã bỏ'} ${handled}/${messages.length} tin (${dlq})`);
} finally {
  await channel.close().catch(() => {});
  await connection.close();
}
