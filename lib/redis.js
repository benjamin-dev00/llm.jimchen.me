import Redis from 'ioredis';

// Redis is optional. The chat endpoint streams directly to the client on
// serverless platforms, so Redis is only used as a secondary fan-out channel
// when REDIS_URL is provided.
const redisUrl = process.env.REDIS_URL;

function createClient() {
  if (!redisUrl) return null;
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    lazyConnect: false,
    retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
  });
  client.on('error', (err) => console.error('Redis error:', err.message));
  return client;
}

export const redis = createClient();
export const redisSubscriber = createClient();
