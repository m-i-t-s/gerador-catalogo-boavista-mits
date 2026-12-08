/* ============================================================
   /collection — acervo compartilhado entre dispositivos.

   Guarda um único documento JSON (obras + artistas) numa
   Cloudflare KV namespace, pra que importar um CSV pelo site
   atualize o que todo mundo vê, sem precisar tocar no GitHub.

   Configuração necessária no painel da Cloudflare (uma vez só,
   ver README.md "Como ativar a sincronização"):
     1. Criar uma KV namespace.
     2. Associar essa namespace ao projeto Pages com o nome de
        variável MITS_KV.
   Sem isso, GET/POST abaixo respondem com exists:false / ok:false
   e o site continua funcionando só com o localStorage de cada
   navegador, como antes — nada quebra.

   GET  -> { exists, works, artists, updatedAt }
   POST -> recebe { works, artists }, substitui o documento inteiro
           e devolve { ok, updatedAt }
   ============================================================ */

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    }
  });
}

const KV_KEY = 'collection';

export async function onRequestGet(context) {
  const kv = context.env.MITS_KV;
  if (!kv) {
    return jsonResponse({ exists: false, works: [], artists: {}, updatedAt: null, error: 'KV não configurada' });
  }
  try {
    const raw = await kv.get(KV_KEY);
    if (!raw) {
      return jsonResponse({ exists: false, works: [], artists: {}, updatedAt: null });
    }
    const data = JSON.parse(raw);
    return jsonResponse({
      exists: true,
      works: Array.isArray(data.works) ? data.works : [],
      artists: (data.artists && typeof data.artists === 'object') ? data.artists : {},
      updatedAt: data.updatedAt || null
    });
  } catch (error) {
    return jsonResponse({ exists: false, works: [], artists: {}, updatedAt: null, error: String(error && error.message || error) });
  }
}

export async function onRequestPost(context) {
  const kv = context.env.MITS_KV;
  if (!kv) {
    return jsonResponse({ ok: false, error: 'KV não configurada' });
  }
  let body;
  try {
    body = await context.request.json();
  } catch (error) {
    return jsonResponse({ ok: false, error: 'Corpo da requisição inválido' }, 400);
  }
  const payload = {
    works: Array.isArray(body.works) ? body.works : [],
    artists: (body.artists && typeof body.artists === 'object') ? body.artists : {},
    updatedAt: Date.now()
  };
  try {
    await kv.put(KV_KEY, JSON.stringify(payload));
    return jsonResponse({ ok: true, updatedAt: payload.updatedAt });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error && error.message || error) }, 500);
  }
}
