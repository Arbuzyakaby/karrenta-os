import {createHash, timingSafeEqual} from 'node:crypto';

const hash = value => createHash('sha256').update(value).digest();
const problem = (status, message) => Object.assign(new Error(message), {status});
const unavailable = () => problem(503, 'Публичный агент ожидает настройки доступа и бюджета.');
const reserveScript = `
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
local spent = tonumber(redis.call('GET', KEYS[2]) or '0')
if count >= tonumber(ARGV[1]) then return 'user' end
if spent + tonumber(ARGV[3]) > tonumber(ARGV[2]) then return 'budget' end
redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], 172800)
redis.call('INCRBY', KEYS[2], ARGV[3])
redis.call('EXPIRE', KEYS[2], 2764800)
return 'ok'`;

export const publicPrice = {prompt: 0.3, completion: 1, request: 0, image: 0};
export function publicAccess(env = process.env, transport = fetch) {
  let users = [];
  try { users = Object.entries(JSON.parse(env.KARRENTA_AGENT_USERS || '{}'))
    .filter(([id, digest]) => id && /^[a-f0-9]{64}$/i.test(digest)); } catch {}
  const dayLimit = Number(env.KARRENTA_AGENT_DAILY_LIMIT ?? 30);
  const budget = Math.floor(Number(env.KARRENTA_AGENT_MONTHLY_USD ?? 10) * 1e6);
  const ready = Boolean(users.length && env.UPSTASH_REDIS_REST_URL?.startsWith('https://') &&
    env.UPSTASH_REDIS_REST_TOKEN && Number.isSafeInteger(dayLimit) && dayLimit >= 0 && Number.isSafeInteger(budget) && budget >= 0);
  async function redis(command) {
    try {
      const response = await transport(env.UPSTASH_REDIS_REST_URL, {method:'POST',
        headers:{Authorization:'Bearer ' + env.UPSTASH_REDIS_REST_TOKEN, 'Content-Type':'application/json'},
        body:JSON.stringify(command), signal:AbortSignal.timeout(5000)});
      const data = await response.json();
      if (!response.ok || data.error) throw unavailable();
      return data.result;
    } catch { throw problem(503, 'Не удалось проверить бюджет агента. Попробуйте позже.'); }
  }
  return {
    ready,
    identify(header) {
      const token = /^Bearer ([^\s]+)$/.exec(header || '')?.[1];
      if (!token) throw problem(401, 'Введите личный код доступа к агенту.');
      if (!ready) throw unavailable();
      const found = users.find(([, digest]) => timingSafeEqual(hash(token), Buffer.from(digest,'hex')));
      if (!found) throw problem(401, 'Код доступа к агенту не принят.');
      return found[0];
    },
    async reserve(user, model, outputTokens) {
      // Reserve the entire allowed context at the provider price ceiling (microdollars).
      const amount = Math.ceil(model.context * publicPrice.prompt + outputTokens * publicPrice.completion);
      const day = new Date().toISOString().slice(0,10);
      const pool = 'karrenta:budget:' + day.slice(0,7);
      const result = await redis(['EVAL', reserveScript, 2, 'karrenta:user:' + day + ':' + user, pool, dayLimit, budget, amount]);
      if (result === 'user') throw problem(429, 'Достигнут суточный лимит запросов пользователя.');
      if (result === 'budget') throw problem(429, 'Общего месячного бюджета недостаточно для запроса.');
      if (result !== 'ok') throw unavailable();
      return async cost => {
        // Missing usage or an interrupted response keeps the full reservation.
        if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0) {
          const delta = Math.ceil(cost * 1e6) - amount;
          if (delta) await redis(['INCRBY',pool,delta]);
        }
      };
    }
  };
}
