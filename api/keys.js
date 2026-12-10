/* ===========================================================================
   MEDIAWAN SIGNAL WALL — VÉRIFICATION RÉELLE DES CLÉS API (fenêtre « Gestion API »)
   POST /api/keys  { provider?, name, key }  → teste la clé auprès du vrai service
   GET  /api/keys                             → connecteurs sans clé (Wikipédia, Webtoon via AniList)
                                                + clés posées côté serveur (variables Vercel), jamais renvoyées
   Les clés ne sont ni enregistrées ni journalisées ici : elles servent uniquement à l'appel de test.
   =========================================================================== */
import { verifyOrianeKey } from './discover.js';

const UA = 'MediawanSignalWall/1.1 (trend radar)';
const TIMEOUT_MS = 8000;

async function getJson(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { ok: res.ok, status: res.status, body };
}

// reconnaît le service à partir du nom saisi et de la forme de la clé
export function detectProvider(name = '', key = '') {
  const n = String(name).toLowerCase();
  const k = String(key).trim();
  if (/oriane/.test(n)) return 'oriane';
  if (/webtoon/.test(n)) return 'webtoon';
  if (/wiki/.test(n)) return 'wikipedia';
  if (/anilist/.test(n)) return 'anilist';
  if (/tik ?tok/.test(n)) return 'tiktok';
  if (/insta/.test(n) || /^IG[A-Za-z0-9]/.test(k)) return 'instagram';
  if (/you ?tube|\byt\b/.test(n) || /^AIza/.test(k)) return 'youtube';
  if (/face ?book|\bmeta\b|\bfb\b/.test(n) || /^EAA/.test(k)) return 'facebook';
  if (/anthropic|claude/.test(n) || /^sk-ant-/.test(k)) return 'anthropic';
  if (/open ?ai|chat ?gpt|\bgpt\b/.test(n) || /^sk-/.test(k)) return 'openai';
  if (/reddit/.test(n)) return 'reddit';
  return 'unknown';
}

const USED_FOR = {
  oriane: 'Score : recoupe chaque tendance sur TikTok, Reels et Shorts',
  youtube: 'Score : créateurs YouTube et passage inter-plateformes',
  tiktok: 'Score : passage inter-plateformes (TikTok)',
  instagram: 'Score : passage inter-plateformes (Instagram)',
  facebook: 'Vérifiée. Meta ne fournit pas de tendances publiques : non utilisée par le score',
  wikipedia: 'Score : hausse de l’intérêt pour les œuvres (pages vues)',  webtoon: 'Score : webtoons qui gagnent des lecteurs (via AniList)',
  anilist: 'Score : mangas et webtoons qui gagnent des lecteurs',
  openai: 'Vérifiée. Pas encore utilisée par le score',
  anthropic: 'Vérifiée. Pas encore utilisée par le score',
  reddit: 'Vérifiée. Pas encore utilisée par le score',
};

const ok = (provider, message, extra = {}) => ({ ok: true, status: 'ok', provider, message, usedFor: USED_FOR[provider] || '', ...extra });
const bad = (provider, status, message) => ({ ok: false, status, provider, message });

async function verifyYouTube(key) {
  const r = await getJson(`https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1&regionCode=FR&key=${encodeURIComponent(key)}`);
  if (r.ok) return ok('youtube', 'Clé YouTube Data API valide');
  const reason = r.body?.error?.errors?.[0]?.reason || '';
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') return bad('youtube', 'error', 'Clé valide, mais quota YouTube épuisé pour aujourd’hui');
  if (reason === 'accessNotConfigured' || /has not been used|disabled/i.test(r.body?.error?.message || '')) {
    return bad('youtube', 'invalid', 'YouTube Data API v3 n’est pas activée sur ce projet Google Cloud');
  }
  // la clé existe mais n'a pas le droit d'appeler YouTube (restriction d'API, ou clé d'un autre service comme Gemini)
  if (r.body?.error?.status === 'PERMISSION_DENIED' || (r.body?.error?.details || []).some((d) => d.reason === 'ACCESS_DENIED' || d.reason === 'API_KEY_SERVICE_BLOCKED')) {
    return bad('youtube', 'invalid', 'Clé non autorisée pour YouTube Data API v3 (clé limitée à un autre service, ex. Gemini)');
  }
  if (r.status === 400 || r.status === 403) return bad('youtube', 'invalid', 'Clé refusée par Google');
  return bad('youtube', 'error', `YouTube a répondu ${r.status}`);
}

async function verifyMetaGraph(provider, token) {
  const base = provider === 'instagram' && !/^EAA/.test(token) ? 'https://graph.instagram.com' : 'https://graph.facebook.com';
  const fields = base.includes('instagram') ? 'id,username' : 'id,name';
  const r = await getJson(`${base}/me?fields=${fields}&access_token=${encodeURIComponent(token)}`);
  if (r.ok && r.body?.id) {
    const who = r.body.username || r.body.name || r.body.id;
    return ok(provider, `Jeton valide (${who})`);
  }
  const msg = r.body?.error?.message;
  return bad(provider, r.status >= 500 ? 'error' : 'invalid', msg ? `Jeton refusé : ${msg}` : 'Jeton refusé par Meta');
}

async function verifyTikTok(value) {
  // « client_key:client_secret » (TikTok Research / Display API) ou un jeton d'accès utilisateur
  if (value.includes(':')) {
    const [clientKey, clientSecret] = value.split(':');
    const body = new URLSearchParams({ client_key: clientKey.trim(), client_secret: clientSecret.trim(), grant_type: 'client_credentials' });
    const r = await getJson('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
    });
    if (r.ok && r.body?.access_token) return ok('tiktok', 'Identifiants TikTok valides');
    return bad('tiktok', 'invalid', r.body?.error_description ? `TikTok : ${r.body.error_description}` : 'Identifiants TikTok refusés');
  }
  const r = await getJson('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name', { headers: { Authorization: `Bearer ${value}` } });
  if (r.ok && (r.body?.error?.code === 'ok' || r.body?.data?.user)) return ok('tiktok', `Jeton TikTok valide${r.body?.data?.user?.display_name ? ` (${r.body.data.user.display_name})` : ''}`);
  return bad('tiktok', 'invalid', r.body?.error?.message ? `TikTok : ${r.body.error.message}` : 'Jeton TikTok refusé (format attendu : jeton d’accès ou client_key:client_secret)');
}

async function verifyOpenAI(key) {
  const r = await getJson('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
  return r.ok ? ok('openai', 'Clé OpenAI valide') : bad('openai', r.status === 401 ? 'invalid' : 'error', r.status === 401 ? 'Clé OpenAI refusée' : `OpenAI a répondu ${r.status}`);
}

async function verifyAnthropic(key) {
  const r = await getJson('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } });
  return r.ok ? ok('anthropic', 'Clé Claude (Anthropic) valide') : bad('anthropic', r.status === 401 ? 'invalid' : 'error', r.status === 401 ? 'Clé Claude refusée' : `Anthropic a répondu ${r.status}`);
}

async function verifyReddit(value) {
  if (!value.includes(':')) return bad('reddit', 'invalid', 'Format attendu : client_id:client_secret');
  const r = await getJson('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(value.trim()).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: 'grant_type=client_credentials',
  });
  return r.ok && r.body?.access_token ? ok('reddit', 'Identifiants Reddit valides') : bad('reddit', 'invalid', 'Identifiants Reddit refusés');
}

async function pingWikipedia() {
  const r = await getJson('https://fr.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json', { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
  return r.ok ? ok('wikipedia', 'Connecté sans clé (API Wikimédia publique)') : bad('wikipedia', 'error', `Wikipédia injoignable (${r.status})`);
}
async function pingAniList(provider) {
  const r = await getJson('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: '{ SiteStatistics { manga(perPage: 1) { nodes { count } } } }' }),
  });
  const label = provider === 'webtoon' ? 'Connecté sans clé (classements Webtoon via AniList)' : 'Connecté sans clé (API AniList publique)';
  return r.ok ? ok(provider, label) : bad(provider, 'error', `AniList injoignable (${r.status})`);
}

export async function verifyKey(provider, key) {
  const k = String(key || '').trim();
  const keyless = provider === 'wikipedia' || provider === 'webtoon' || provider === 'anilist';
  if (!k && !keyless) return bad(provider, 'missing', 'Aucune clé fournie');
  try {
    switch (provider) {
      case 'oriane': {
        const r = await verifyOrianeKey(k);
        return r.ok ? ok('oriane', r.message || 'Clé Oriane valide') : bad('oriane', r.status === 'network_error' ? 'error' : 'invalid', r.message || 'Clé Oriane refusée');
      }
      case 'youtube': return await verifyYouTube(k);
      case 'facebook': return await verifyMetaGraph('facebook', k);
      case 'instagram': return await verifyMetaGraph('instagram', k);
      case 'tiktok': return await verifyTikTok(k);
      case 'openai': return await verifyOpenAI(k);
      case 'anthropic': return await verifyAnthropic(k);
      case 'reddit': return await verifyReddit(k);
      case 'wikipedia': return await pingWikipedia();
      case 'webtoon':
      case 'anilist': return await pingAniList(provider);
      default: return bad(provider || 'unknown', 'unsupported', 'Service non reconnu : impossible de tester cette clé');
    }
  } catch (err) {
    return bad(provider, 'error', err?.name === 'TimeoutError' ? 'Le service n’a pas répondu à temps' : 'Service injoignable');
  }
}

// clés posées côté serveur (Vercel → Settings → Environment Variables) : testées, jamais renvoyées
const SERVER_KEYS = [
  ['oriane', 'ORIANE_API_KEY'],
  ['youtube', 'YOUTUBE_API_KEY'],
  ['facebook', 'FACEBOOK_ACCESS_TOKEN'],
  ['instagram', 'INSTAGRAM_ACCESS_TOKEN'],
  ['tiktok', 'TIKTOK_CLIENT_CREDENTIALS'],
];
let statusCache = null;

export async function GET() {
  if (statusCache && Date.now() - statusCache.at < 5 * 60_000) return Response.json(statusCache.data, { headers: { 'Cache-Control': 'no-store' } });
  const [wikipedia, webtoon, ...server] = await Promise.all([
    verifyKey('wikipedia', ''),
    verifyKey('webtoon', ''),
    ...SERVER_KEYS.map(async ([provider, env]) => {
      const v = process.env[env];
      if (!v) return { provider, configured: false };
      const r = await verifyKey(provider, v);
      return { provider, configured: true, ok: r.ok, status: r.status, message: r.message, usedFor: r.usedFor };
    }),
  ]);
  const data = { ok: true, open: [wikipedia, webtoon], server: server.filter((s) => s.configured) };
  statusCache = { at: Date.now(), data };
  return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request) {
  const json = await request.json().catch(() => ({}));
  const key = String(json.key || '').trim().slice(0, 600);
  const provider = String(json.provider || '') || detectProvider(json.name, key);
  const result = await verifyKey(provider, key);
  return Response.json({ ...result, checkedAt: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store' } });
}
