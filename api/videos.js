/* ===========================================================================
   MEDIAWAN SIGNAL WALL — LES VIDÉOS LES PLUS VUES D'UNE TENDANCE
   GET /api/videos?q=<recherche>&must=<mot|mot>[&in=title&ctx=…&any=…&none=…&after=<ISO>&region=FR&lang=fr&limit=5]
   Cherche sur YouTube les vidéos qui parlent vraiment de la tendance, puis garde les 5 plus vues :
   - must : au moins un de ces mots dans le titre (in=title) ou dans le titre ou le nom de la chaîne ;
   - ctx  : au moins un de ces mots dans le titre, la description ou les mots-clés (titres ambigus) ;
   - any / none : au moins un / aucun de ces mots dans le titre ; after : publiées après cette date.
   Clé : en-tête x-youtube-api-key, sinon YOUTUBE_API_KEY. Coût : environ 101 unités et UNE recherche du quota
   quotidien de recherches (environ 100 par jour) : cache de 24 h ici, et 7 jours dans le navigateur.
   =========================================================================== */
const TIMEOUT_MS = 9000;
const DAY = 86_400_000;
const cache = new Map();

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const compact = (n) => new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
const has = (text, words) => {
  const t = ` ${norm(text)} `;
  return words.some((w) => { const n = norm(w); return n && t.includes(` ${n} `); });
};

// quota du jour épuisé : 403 quotaExceeded, ou 429 « … per day » (limite de recherches quotidiennes)
export function isDailyQuota(body) {
  const e = body?.error || {};
  const reason = e.errors?.[0]?.reason || '';
  return reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || /per day/i.test(e.message || '');
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { ok: res.ok, status: res.status, body };
}

// mustIn : 'title' (le titre seul) ou 'title+channel' (le titre ou le nom de la chaîne)
// titleAny : au moins un de ces mots dans le titre ; titleNone : aucun de ces mots dans le titre ;
// after : vidéos publiées après cette date (ISO)
export async function topVideos({ q, must = [], ctx = [], titleAny = [], titleNone = [], mustIn = 'title+channel', after = '', key, region = '', lang = '', limit = 5 }) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return { status: 'error', note: 'Recherche vide.', videos: [] };
  if (!key) return { status: 'needs_key', note: 'Ajoutez une clé YouTube Data API.', videos: [] };
  const ck = JSON.stringify([query, must, ctx, titleAny, titleNone, mustIn, after, region, lang, limit]);
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < DAY) return hit.data;

  const params = new URLSearchParams({ part: 'id', type: 'video', order: 'relevance', maxResults: '25', safeSearch: 'moderate', q: query, key });
  if (region) params.set('regionCode', region);
  if (lang) params.set('relevanceLanguage', lang);
  if (after) params.set('publishedAfter', after);
  // YouTube refuse les rafales (429) : jusqu'à deux nouvelles tentatives espacées,
  // sauf si c'est le quota du jour qui est épuisé (inutile d'insister)
  let s = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    s = await getJson(`https://www.googleapis.com/youtube/v3/search?${params}`);
    if (s.status !== 429 || isDailyQuota(s.body)) break;
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  if (!s.ok) {
    const quota = isDailyQuota(s.body);
    return { status: quota ? 'quota' : s.status === 400 || s.status === 403 ? 'invalid' : 'error', note: quota ? 'Quota YouTube du jour épuisé.' : `YouTube a répondu ${s.status}.`, videos: [] };
  }
  const ids = (s.body?.items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (!ids.length) return { status: 'live', videos: [] };
  const v = await getJson(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(',')}&key=${encodeURIComponent(key)}`);
  const videos = (v.body?.items || [])
    .filter((x) => {
      const sn = x.snippet || {};
      if (must.length && !has(mustIn === 'title' ? sn.title : `${sn.title} ${sn.channelTitle}`, must)) return false;
      if (titleAny.length && !has(sn.title, titleAny)) return false;
      if (titleNone.length && has(sn.title, titleNone)) return false;
      if (ctx.length && !has(`${sn.title} ${sn.description || ''} ${(sn.tags || []).join(' ')}`, ctx)) return false;
      return true;
    })
    .map((x) => {
      const sn = x.snippet || {};
      const th = sn.thumbnails || {};
      const views = Number(x.statistics?.viewCount || 0);
      return {
        id: x.id,
        platform: 'YouTube',
        title: sn.title || '',
        creator: sn.channelTitle || '',
        views: compact(views),
        viewCount: views,
        publishedAt: sn.publishedAt || '',
        url: `https://www.youtube.com/watch?v=${x.id}`,
        thumbnail: th.maxres?.url || th.standard?.url || th.high?.url || th.medium?.url || '',
      };
    })
    .sort((a, b) => b.viewCount - a.viewCount)
    .slice(0, Math.max(1, Math.min(10, limit)));
  const data = { status: 'live', videos };
  cache.set(ck, { at: Date.now(), data });
  return data;
}

export async function GET(request) {
  const url = new URL(request.url);
  const list = (name) => String(url.searchParams.get(name) || '').split('|').map((w) => w.trim()).filter(Boolean).slice(0, 12);
  const key = String(request.headers.get('x-youtube-api-key') || process.env.YOUTUBE_API_KEY || '').trim();
  try {
    const data = await topVideos({
      q: url.searchParams.get('q'),
      must: list('must'),
      ctx: list('ctx'),
      titleAny: list('any'),
      titleNone: list('none'),
      mustIn: url.searchParams.get('in') === 'title' ? 'title' : 'title+channel',
      after: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(url.searchParams.get('after') || '') ? url.searchParams.get('after') : '',
      key,
      region: String(url.searchParams.get('region') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2),
      lang: String(url.searchParams.get('lang') || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 2),
      limit: Number(url.searchParams.get('limit')) || 5,
    });
    return Response.json({ ok: data.status === 'live', ...data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return Response.json({ ok: false, status: 'error', note: err?.name === 'TimeoutError' ? 'Délai dépassé.' : 'YouTube injoignable.', videos: [] }, { status: 200 });
  }
}
