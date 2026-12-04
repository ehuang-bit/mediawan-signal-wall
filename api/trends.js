/* ===========================================================================
   MEDIAWAN SIGNAL WALL — TENDANCES EN DIRECT DES PLATEFORMES (bouton « Release »)
   GET /api/trends?sources=wikipedia,youtube,facebook&lang=fr
   - Wikipédia : pages vues (API Wikimedia, sans clé). Articles qui montent le plus
     entre hier et 7 jours plus tôt, ou nouveaux dans le top.
   - YouTube : vidéos les plus populaires en France (YouTube Data API v3).
     Clé : en-tête x-youtube-api-key, sinon variable YOUTUBE_API_KEY.
   - Facebook : publications de la Page liée au jeton (Graph API).
     Jeton : en-tête x-facebook-token, sinon variable FACEBOOK_ACCESS_TOKEN.
     Facebook n'a pas d'API publique de tendances : on classe les publications par engagement.
   Aucune donnée personnelle n'est envoyée aux services.
   =========================================================================== */

const UA = 'MediawanSignalWall/1.1 (trend radar)';
const TIMEOUT_MS = 8000;

// pages de service à ignorer dans le top Wikipédia
const WIKI_SKIP_RE = /^(Spécial|Special|Wikipédia|Wikipedia|Fichier|File|Portail|Portal|Catégorie|Category|Aide|Help|Modèle|Template|Utilisateur|User|Discussion|Talk|Projet|Module|MediaWiki)(:|_|$)/i;
const WIKI_SKIP_EXACT = new Set(['-', 'Main_Page', 'Accueil', 'Wikipédia:Accueil_principal', 'Cookie_(informatique)', 'XXX', 'Undefined']);

function ymd(d) {
  return { y: d.getUTCFullYear(), m: String(d.getUTCMonth() + 1).padStart(2, '0'), d: String(d.getUTCDate()).padStart(2, '0') };
}
function daysAgo(n) {
  return new Date(Date.now() - n * 86_400_000);
}
async function getJson(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { ok: res.ok, status: res.status, body };
}

/* ---------- Wikipédia ---------- */
async function wikiTop(project, date) {
  const p = ymd(date);
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${project}/all-access/${p.y}/${p.m}/${p.d}`;
  const r = await getJson(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } });
  if (!r.ok) return null;
  const arts = r.body?.items?.[0]?.articles;
  return Array.isArray(arts) ? arts : null;
}

// Wikimédia limite les rafales : on garde le résultat 10 min (les chiffres ne changent qu'une fois par jour)
const wikiCache = new Map();
async function wikipediaTrends(lang) {
  const hit = wikiCache.get(lang);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.data;
  const data = await wikipediaTrendsFresh(lang);
  if (data.status === 'live') wikiCache.set(lang, { at: Date.now(), data });
  return data;
}

async function wikipediaTrendsFresh(lang) {
  const wiki = lang === 'en' ? 'en' : 'fr';
  const project = `${wiki}.wikipedia`;
  // les chiffres d'hier peuvent ne pas être encore publiés : on recule d'un jour si besoin
  let day = 1;
  let today = await wikiTop(project, daysAgo(day));
  if (!today) { day = 2; today = await wikiTop(project, daysAgo(day)); }
  if (!today) return { status: 'error', note: 'Statistiques Wikimédia indisponibles pour le moment.' };
  const before = (await wikiTop(project, daysAgo(day + 7))) || [];
  const prev = new Map(before.map((a) => [a.article, a.views]));

  const cands = today
    .filter((a) => a.article && !WIKI_SKIP_EXACT.has(a.article) && !WIKI_SKIP_RE.test(a.article) && a.views >= 8000)
    .slice(0, 400)
    .map((a) => ({
      article: a.article,
      title: a.article.replace(/_/g, ' '),
      url: `https://${wiki}.wikipedia.org/wiki/${encodeURIComponent(a.article)}`,
      views: a.views,
      prevViews: prev.get(a.article) || null,
      rank: a.rank,
    }));

  // absents du top 1000 il y a 7 jours : on va chercher leurs vues de ce jour-là pour un vrai % de hausse
  const wk = ymd(daysAgo(day + 7));
  const stamp = `${wk.y}${wk.m}${wk.d}`;
  const missing = cands.filter((c) => !c.prevViews).slice(0, 10);
  for (let i = 0; i < missing.length; i += 2) {
    await Promise.all(missing.slice(i, i + 2).map(async (c) => {
      const r = await getJson(
        `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${project}/all-access/user/${encodeURIComponent(c.article)}/daily/${stamp}/${stamp}`,
        { headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } },
      ).catch(() => null);
      const v = r && r.ok ? r.body?.items?.[0]?.views : null;
      if (v) c.prevViews = v;
      // 404 = aucune vue ce jour-là (vraiment nouveau) ; autre échec = inconnu, on écarte
      c.checked = !!r && (r.ok || r.status === 404);
      c.status = r ? r.status : 0;
    }));
  }

  const items = cands
    .filter((c) => c.prevViews || c.checked)
    .map((c) => {
      const growthPct = c.prevViews ? Math.round((c.views / c.prevViews - 1) * 100) : null;
      return { title: c.title, url: c.url, views: c.views, prevViews: c.prevViews, growthPct, isNew: !c.prevViews, rank: c.rank };
    })
    // tendance = forte hausse sur 7 jours, ou article quasi inexistant la semaine dernière
    .filter((a) => a.isNew || a.growthPct >= 80)
    .sort((a, b) => (b.isNew ? 1e7 : b.growthPct) - (a.isNew ? 1e7 : a.growthPct))
    .slice(0, 8);

  const dd = ymd(daysAgo(day));
  return { status: 'live', date: `${dd.y}-${dd.m}-${dd.d}`, items };
}

/* ---------- YouTube ---------- */
async function youtubeTrends(key, lang) {
  if (!key) return { status: 'needs_key', note: 'Ajoutez une clé YouTube Data API (AIza…) dans Gestion API.' };
  const region = lang === 'en' ? 'GB' : 'FR';
  const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=${region}&maxResults=30&key=${encodeURIComponent(key)}`;
  const r = await getJson(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) {
    const reason = r.body?.error?.errors?.[0]?.reason || r.body?.error?.status || '';
    const invalid = r.status === 400 || r.status === 403 || /key|forbidden|denied/i.test(reason);
    return { status: invalid ? 'invalid' : 'error', note: invalid ? 'Clé YouTube refusée par Google.' : `YouTube indisponible (${r.status}).` };
  }
  const now = Date.now();
  const items = (r.body?.items || []).map((v) => {
    const views = Number(v.statistics?.viewCount || 0);
    const hours = Math.max(1, (now - new Date(v.snippet?.publishedAt || now).getTime()) / 3_600_000);
    return {
      id: v.id,
      title: v.snippet?.title || '',
      channel: v.snippet?.channelTitle || '',
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`,
      thumb: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url || '',
      views,
      publishedAt: v.snippet?.publishedAt || null,
      viewsPerHour: Math.round(views / hours),
    };
  })
    // les plus rapides en premier : vues par heure depuis la mise en ligne
    .sort((a, b) => b.viewsPerHour - a.viewsPerHour)
    .slice(0, 8);
  return { status: 'live', region, items };
}

/* ---------- Facebook ---------- */
async function facebookTrends(token) {
  if (!token) return { status: 'needs_key', note: 'Ajoutez un jeton de Page Facebook (EAA…) dans Gestion API.' };
  const base = 'https://graph.facebook.com';
  const me = await getJson(`${base}/me?fields=id,name&access_token=${encodeURIComponent(token)}`);
  if (!me.ok || !me.body?.id) {
    return { status: 'invalid', note: me.body?.error?.message ? `Jeton refusé : ${me.body.error.message}` : 'Jeton Facebook refusé.' };
  }
  const fields = 'message,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
  const posts = await getJson(`${base}/me/posts?fields=${encodeURIComponent(fields)}&limit=25&access_token=${encodeURIComponent(token)}`);
  if (!posts.ok) {
    return {
      status: 'error',
      account: me.body.name,
      note: posts.body?.error?.message
        ? `Compte reconnu (${me.body.name}), mais lecture des publications refusée : ${posts.body.error.message}`
        : `Compte reconnu (${me.body.name}), mais les publications sont inaccessibles.`,
    };
  }
  const items = (posts.body?.data || []).map((p) => {
    const reactions = p.reactions?.summary?.total_count || 0;
    const comments = p.comments?.summary?.total_count || 0;
    const shares = p.shares?.count || 0;
    return {
      id: p.id,
      title: String(p.message || '').replace(/\s+/g, ' ').slice(0, 140) || '(publication sans texte)',
      url: p.permalink_url || '',
      createdAt: p.created_time || null,
      reactions, comments, shares,
      engagement: reactions + comments * 2 + shares * 3,
    };
  }).sort((a, b) => b.engagement - a.engagement).slice(0, 6);
  return { status: 'live', account: me.body.name, items, note: 'Facebook ne publie pas de tendances : publications de la Page classées par engagement.' };
}

/* ---------- point d'entrée ---------- */
const wrap = async (fn) => {
  try { return await fn(); } catch (err) {
    return { status: 'error', note: err?.name === 'TimeoutError' ? 'Délai dépassé.' : 'Service injoignable.' };
  }
};

export async function GET(request) {
  const url = new URL(request.url);
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'fr';
  const wanted = new Set((url.searchParams.get('sources') || 'wikipedia,youtube,facebook').split(',').map((s) => s.trim()));
  const ytKey = request.headers.get('x-youtube-api-key') || process.env.YOUTUBE_API_KEY || '';
  const fbToken = request.headers.get('x-facebook-token') || process.env.FACEBOOK_ACCESS_TOKEN || '';

  const [wikipedia, youtube, facebook] = await Promise.all([
    wanted.has('wikipedia') ? wrap(() => wikipediaTrends(lang)) : null,
    wanted.has('youtube') ? wrap(() => youtubeTrends(ytKey, lang)) : null,
    wanted.has('facebook') ? wrap(() => facebookTrends(fbToken)) : null,
  ]);

  const sources = {};
  if (wikipedia) sources.wikipedia = wikipedia;
  if (youtube) sources.youtube = youtube;
  if (facebook) sources.facebook = facebook;
  return Response.json(
    { ok: true, generatedAt: new Date().toISOString(), sources },
    { headers: { 'Cache-Control': 'private, max-age=300' } },
  );
}
