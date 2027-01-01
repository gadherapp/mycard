// Saves cards in Cloudflare KV so share links stay short.
// Needs a KV binding named CARDS.
const MAX_BYTES = 100000;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/card') return env.ASSETS.fetch(request);
    if (!env.CARDS) return json({ error: 'KV binding CARDS is missing' }, 500);

    if (request.method === 'GET') {
      const id = url.searchParams.get('id') || '';
      if (!/^[A-Za-z0-9_-]{10}$/.test(id)) return json({ error: 'Bad id' }, 400);
      const card = await env.CARDS.get(id);
      return card ? json(JSON.parse(card)) : json({ error: 'Card not found' }, 404);
    }

    if (request.method === 'POST') {
      const body = await request.text();
      const bytes = new TextEncoder().encode(body);
      if (bytes.length > MAX_BYTES) return json({ error: 'Card is too large' }, 413);
      try {
        const card = JSON.parse(body);
        if (!card || typeof card !== 'object' || Array.isArray(card)) throw new Error();
      } catch (_) {
        return json({ error: 'Invalid card' }, 400);
      }
      // Same card gives the same id, so sharing twice does not save twice
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const id = btoa(String.fromCharCode(...hash)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 10);
      if (!(await env.CARDS.get(id))) await env.CARDS.put(id, body);
      return json({ id });
    }

    return json({ error: 'Method not allowed' }, 405);
  }
};

