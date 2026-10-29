import { createAgent } from '../server/agent/index.mjs';

const agent = createAgent({ hosted: true });

// Vercel: /agent/config и /agent/chat перенаправляются сюда (см. vercel.json).
export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const route = url.searchParams.get('route') === 'chat' ? '/agent/chat' : '/agent/config';
  if (!await agent(req, res, new URL(route, url))) { res.statusCode = 404; res.end(); }
}
