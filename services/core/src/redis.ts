import { createClient } from 'redis';

const makeClient = (url: string) => createClient({ url });
export type RedisClient = ReturnType<typeof makeClient>;

export async function createRedis(url: string): Promise<RedisClient> {
  const client = makeClient(url);
  client.on('error', error => console.error('Redis:', error.message));
  await client.connect();
  return client;
}
