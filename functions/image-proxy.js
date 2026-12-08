
export async function onRequest(context) {
  const requestUrl = new URL(context.request.url);
  const target = requestUrl.searchParams.get('url');
  if (!target) return new Response('Missing url', { status: 400 });
  let parsed;
  try { parsed = new URL(target); } catch { return new Response('Invalid url', { status: 400 }); }
  if (!['http:', 'https:'].includes(parsed.protocol)) return new Response('Invalid protocol', { status: 400 });
  const response = await fetch(parsed.toString(), {
    headers: { 'User-Agent': 'Mozilla/5.0 MITS-Catalog-Proxy' }
  });
  if (!response.ok) return new Response('Image fetch failed', { status: response.status });
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', 'public, max-age=86400');
  headers.delete('content-security-policy');
  return new Response(response.body, { status: 200, headers });
}
