import { createClient } from 'redis';

// disableOfflineQueue: mất kết nối thì lệnh báo lỗi ngay (API trả 503, giới hạn tần suất tạm bỏ qua)
// thay vì xếp hàng chờ tới khi Redis lên lại làm request treo.
const makeClient = (url: string) => createClient({
  url,
  disableOfflineQueue: true,
  socket: { connectTimeout: 3000, reconnectStrategy: retries => Math.min(200 * 2 ** retries, 5000) },
});
export type RedisClient = ReturnType<typeof makeClient>;

/**
 * Tạo client và kết nối ở nền: Redis chưa lên thì service vẫn khởi động, client tự nối lại.
 * Đợi kết nối xong (dev, test) thì truyền `wait: true`.
 */
export async function createRedis(url: string, options: { wait?: boolean } = {}): Promise<RedisClient> {
  const client = makeClient(url);
  let warned = false;
  client.on('error', error => {
    if (!warned) console.error('Redis:', error.message);
    warned = true;
  });
  client.on('ready', () => {
    if (warned) console.log('Redis: đã nối lại');
    warned = false;
  });
  const connecting = client.connect();
  if (options.wait) await connecting;
  else connecting.catch(() => {});
  return client;
}
