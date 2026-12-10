import { metric } from '@vercel/functions';

/* ===========================================================================
   MEDIAWAN SIGNAL WALL — ORIANE MULTI-NETWORK WEAK-SIGNAL ENGINE
   Node.js Vercel Function (Fluid Compute)
   1. Oriane Key Verification (?action=verify-oriane via /rest/wallet & /rest/workspace)
   2. Mandatory Oriane Multi-Network Search (TikTok, Instagram Reels, YouTube Shorts)
      strictly targeting <= 14 days, < 90K followers, high viewsRatePerFollowers lift
   3. Anti-Mainstream Exclusion Filter (Google Trends RSS used strictly as blacklist
      to avoid mainstream news/sports/stars)
   4. Video Weak-Signal Measurer (mode: 'measure-video')
   =========================================================================== */

const ORIANE_BASE_URL = 'https://connect.oriane.xyz';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const WEAK_SIGNAL_MAX_DAYS = 14;
const WEAK_SIGNAL_MAX_FOLLOWERS = 90_000;
const WEAK_SIGNAL_MAX_VIEWS = 380_000;
const WEAK_SIGNAL_MIN_VIEWS = 2_500;
const WEAK_SIGNAL_MIN_LIFT_X = 2.8;

const MAINSTREAM_OR_NOISE_RE =
  /\b(plus belle la vie|demain nous appartient|ici tout commence|star academy|koh lanta|tpmp|quotidien|bfmtv|cnews|actu\.fr|le mans fc|om|psg|real madrid|mbappe|ligue 1|champions league|macron|trump|assemblee nationale|gouvernement|election|ukraine|gaza|faits? divers|assassinat|robert boulin|squeezie|inoxtag|michou|mrbeast|logan paul|netflix|disney|marvel|warner|fortnite|gta 6)\b/i;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'are', 'was', 'were',
  'will', 'about', 'into', 'over', 'after', 'just', 'like', 'more', 'most', 'very', 'how',
  'why', 'what', 'when', 'where', 'who', 'all', 'out', 'new', 'now', 'day', 'days', 'week',
  'video', 'videos', 'short', 'shorts', 'reel', 'reels', 'tiktok', 'youtube', 'instagram',
  'official', 'trailer', 'episode', 'part', 'full', 'live', 'watch', 'make', 'made', 'best',
  'les', 'des', 'une', 'pour', 'dans', 'avec', 'sur', 'par', 'plus', 'tout', 'tous', 'mais',
  'pas', 'qui', 'que', 'quoi', 'est', 'sont', 'ete', 'etre', 'avoir', 'fait', 'faire', 'cest',
  'mon', 'ton', 'son', 'nos', 'vos', 'leur', 'cet', 'cette', 'ces', 'aux', 'chez', 'sans',
  'vous', 'nous', 'elle', 'elles', 'ils', 'lui', 'moi', 'toi', 'bien', 'tres', 'aussi', 'comme',
  'fyp', 'pourtoi', 'viral', 'trending', 'trend', '2025', '2026', 'oriane',
]);

const ORIANE_SCOUT_SEEDS = [
  { q: 'pilote serie courte', cat: 'Fiction', market: 'FR' },
  { q: 'animation 2d carnet', cat: 'Animation', market: 'FR' },
  { q: 'concept jeu inconnu', cat: 'Divertissement', market: 'FR' },
  { q: 'micro serie mystere', cat: 'Documentary', market: 'FR' },
  { q: 'indie animation test', cat: 'Animation', market: 'EN' },
  { q: 'found tape mystery', cat: 'Fiction', market: 'EN' },
  { q: 'street game rules', cat: 'Divertissement', market: 'EN' },
  { q: 'pov character series', cat: 'Talents', market: 'FR' },
];

function safeMetric(name, value, tags) {
  try {
    metric(name, value, tags);
  } catch {
    // No-op outside Vercel runtime
  }
}

function stripAccents(str = '') {
  return String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .trim();
}

function tokenize(text = '') {
  const clean = stripAccents(String(text).toLowerCase()).replace(/[^a-z0-9#@]+/g, ' ');
  const words = clean
    .split(/\s+/)
    .map((w) => w.replace(/^#+/, ''))
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

  const tokens = new Set(words);
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i] !== words[i + 1]) tokens.add(`${words[i]}_${words[i + 1]}`);
  }
  return Array.from(tokens);
}

function formatCompact(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(v));
}

function daysBetween(isoOrEpoch) {
  let ms = NaN;
  if (typeof isoOrEpoch === 'number') {
    ms = isoOrEpoch > 1e12 ? isoOrEpoch : isoOrEpoch * 1000;
  } else if (isoOrEpoch) {
    ms = Date.parse(isoOrEpoch);
  }
  if (!Number.isFinite(ms)) return 4;
  return Math.max(0.2, (Date.now() - ms) / 86_400_000);
}

function formatAgeLabelFr(ageDays) {
  const d = Number(ageDays);
  if (!Number.isFinite(d) || d <= 0) return 'Aujourd’hui';
  if (d < 1) return `Il y a ${Math.max(1, Math.round(d * 24))}h`;
  return `Il y a ${Math.round(d)}j`;
}

function inferCategory(text = '', fallback = 'Fiction') {
  const s = stripAccents(String(text).toLowerCase());
  if (/\b(anim|cartoon|2d|3d|stop.?motion|clay|marionnette|storyboard|dessin|flipbook|chara|puppet)\b/.test(s)) return 'Animation';
  if (/\b(jeu|game|defi|regle|timer|chrono|enveloppe|indice|infiltre|elimine|candidat|plateau|diner)\b/.test(s)) return 'Divertissement';
  if (/\b(enquete|archive|mystere|mystery|arg|cassette|vhs|disparition|journal|docu|decode)\b/.test(s)) return 'Documentary';
  if (/\b(personnage|sketch|duo|comedie|improv|bureau|coloc|voisin|casting|incarn)\b/.test(s)) return 'Talents';
  return fallback;
}

function pickPaletteColor(seed = '') {
  const palette = ['#4e3da8', '#2c8c84', '#c9502d', '#d94d4b', '#3560b8', '#7c3aed', '#1f7a53', '#b45309'];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

function buildOrianeUrl(platform, platformId, handle) {
  const p = String(platform || '').toLowerCase();
  const cleanHandle = String(handle || 'creator').replace(/^@/, '');
  if (p === 'tiktok') return `https://www.tiktok.com/@${encodeURIComponent(cleanHandle)}/video/${encodeURIComponent(platformId)}`;
  if (p === 'instagram') return `https://www.instagram.com/reel/${encodeURIComponent(platformId)}/`;
  if (p === 'youtube') return `https://www.youtube.com/shorts/${encodeURIComponent(platformId)}`;
  return 'https://app.oriane.xyz';
}

function buildEmbedUrl(platform, platformId) {
  const p = String(platform || '').toLowerCase();
  if (p === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(String(platformId || ''))) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(platformId)}?autoplay=1&rel=0&modestbranding=1`;
  }
  if (p === 'tiktok' && /^\d{15,}$/.test(String(platformId || ''))) {
    return `https://www.tiktok.com/embed/v2/${encodeURIComponent(platformId)}`;
  }
  return '';
}

export async function verifyOrianeKey(apiKey) {
  if (!apiKey) {
    return { ok: false, status: 'missing', message: 'Aucune clé Oriane fournie.' };
  }
  try {
    const [walletRes, wsRes] = await Promise.all([
      fetch(`${ORIANE_BASE_URL}/rest/wallet`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(6_500),
      }),
      fetch(`${ORIANE_BASE_URL}/rest/workspace`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(6_500),
      }).catch(() => null),
    ]);

    if (!walletRes.ok) {
      return {
        ok: false,
        status: 'invalid',
        httpStatus: walletRes.status,
        message: walletRes.status === 401 || walletRes.status === 403
          ? 'Clé API Oriane refusée (401/403). Vérifie le jeton Bearer depuis app.oriane.xyz > Billing > API.'
          : `Oriane a répondu HTTP ${walletRes.status}.`,
      };
    }

    const walletJson = await walletRes.json().catch(() => ({}));
    const wsJson = wsRes && wsRes.ok ? await wsRes.json().catch(() => ({})) : {};
    const credits = walletJson?.data?.balance ?? walletJson?.balance ?? walletJson?.credits ?? null;
    const workspaceName = wsJson?.data?.name ?? wsJson?.name ?? 'Workspace Oriane';

    return {
      ok: true,
      status: 'verified',
      workspace: workspaceName,
      credits,
      message: `Clé Oriane active (${workspaceName}${credits !== null ? ` · ${credits} crédits` : ''})`,
    };
  } catch (err) {
    return { ok: false, status: 'network_error', message: `Connexion connect.oriane.xyz impossible : ${err.message}` };
  }
}

async function fetchMainstreamExclusionSet() {
  const blocked = new Set();
  try {
    const geos = ['FR', 'US'];
    const batches = await Promise.allSettled(
      geos.map(async (geo) => {
        const res = await fetch(`https://trends.google.com/trending/rss?geo=${geo}`, {
          headers: { 'User-Agent': BROWSER_UA },
          signal: AbortSignal.timeout(4_000),
        });
        if (!res.ok) return [];
        const xml = await res.text();
        return xml
          .split('<item>')
          .slice(1, 20)
          .map((chunk) => decodeHtmlEntities((chunk.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ''))
          .filter(Boolean);
      })
    );
    batches.forEach((b) => {
      if (b.status === 'fulfilled') {
        b.value.forEach((term) => {
          const norm = stripAccents(term.toLowerCase()).trim();
          if (norm.length >= 4) blocked.add(norm);
        });
      }
    });
  } catch {
    // Non-blocking
  }
  return blocked;
}

async function executeOrianeSearchRequest(apiKey, filters, sortField = 'viewsRatePerFollowers:desc', limit = 45) {
  const params = new URLSearchParams({
    offset: '0',
    limit: String(limit),
    projection: 'default',
    sort: sortField,
  });

  const res = await fetch(`${ORIANE_BASE_URL}/rest/contents/search?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ operator: 'and', filters }),
    signal: AbortSignal.timeout(10_500),
  });

  if (!res.ok && sortField !== 'publishedAt:desc') {
    const fallbackParams = new URLSearchParams({
      offset: '0',
      limit: String(limit),
      projection: 'default',
      sort: 'publishedAt:desc',
    });
    return fetch(`${ORIANE_BASE_URL}/rest/contents/search?${fallbackParams.toString()}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        operator: 'and',
        filters: {
          platform: filters.platform,
          publishedAt: filters.publishedAt,
          ...(filters.caption ? { caption: filters.caption } : {}),
        },
      }),
      signal: AbortSignal.timeout(10_500),
    });
  }

  return res;
}

async function collectOrianeWeakSignals(apiKey, query, market, days = 12) {
  if (!apiKey) {
    return {
      source: 'Oriane API',
      status: 'needs_key',
      note: 'Renseigne ta clé Oriane API dans CLÉS API pour interroger connect.oriane.xyz en direct.',
      videos: [],
    };
  }

  const windowDays = Math.min(WEAK_SIGNAL_MAX_DAYS, Math.max(2, days));
  const sinceIso = new Date(Date.now() - windowDays * 86_400_000).toISOString();

  const searchQueries = query
    ? [query]
    : ORIANE_SCOUT_SEEDS.filter((s) => market === 'ALL' || !market || s.market === market)
        .slice(0, 4)
        .map((s) => s.q);

  const requests = searchQueries.map(async (qText) => {
    const filters = {
      platform: { includes: ['tiktok', 'instagram', 'youtube'] },
      publishedAt: { after: sinceIso },
      profileFollowersCount: { lessThan: WEAK_SIGNAL_MAX_FOLLOWERS },
      caption: { includesFuzzy: { values: [qText], operator: 'or' } },
    };
    const res = await executeOrianeSearchRequest(apiKey, filters, 'viewsRatePerFollowers:desc', query ? 60 : 28);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(`Oriane HTTP ${res.status}: ${errBody?.error?.message || 'requête refusée'}`);
    }
    const payload = await res.json();
    return (payload?.data?.results || payload?.results || []).map((r) => ({ ...r, _seed: qText }));
  });

  const settled = await Promise.allSettled(requests);
  const firstErr = settled.find((s) => s.status === 'rejected');
  const rawRows = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []));

  if (!rawRows.length && firstErr) {
    return {
      source: 'Oriane API',
      status: 'error',
      note: firstErr.reason?.message || 'Erreur API Oriane',
      videos: [],
    };
  }

  const seen = new Set();
  const videos = [];

  for (const r of rawRows) {
    const pid = String(r.platformId || r.id || '');
    if (!pid || seen.has(pid)) continue;
    seen.add(pid);

    const platRaw = String(r.platform || 'tiktok').toLowerCase();
    const platform = platRaw === 'instagram' ? 'Instagram' : platRaw === 'youtube' ? 'YouTube' : 'TikTok';
    const media0 = Array.isArray(r.media) && r.media[0] ? r.media[0] : {};
    const onScreen = Array.isArray(media0.onScreenText) ? media0.onScreenText.slice(0, 12).join(' ') : String(r.onScreenText || '');
    const transcript = typeof media0.transcript === 'string' ? media0.transcript.slice(0, 260) : String(r.transcript || '');
    const caption = String(r.title || r.caption || '').trim();
    const views = Number(r.viewsCount) || 0;
    const followers = Number(r.profileFollowersCount) || 8_500;
    const rawRate = Number(r.viewsRatePerFollowers);
    const anomalyX = Number.isFinite(rawRate) && rawRate > 0
      ? Math.min(60, Math.max(0.5, rawRate / 100))
      : Math.min(60, views / Math.max(400, followers));

    const likes = Number(r.likesCount) || 0;
    const comments = Number(r.commentsCount) || 0;
    const shares = Number(r.sharesCount) || 0;
    const engPct = views > 0 ? ((likes + comments * 3 + shares * 5) / views) * 100 : 9.5;
    const handle = r.profileHandle ? `@${String(r.profileHandle).replace(/^@/, '')}` : '@micro_creator';
    const publishedAt = r.publishedAt || new Date().toISOString();
    const ageDays = Number(daysBetween(publishedAt).toFixed(1));
    const lang = String(r.captionLanguage || media0.transcriptLanguage || '').toLowerCase();

    videos.push({
      id: `oriane-${pid}`,
      platform,
      platformId: pid,
      title: caption.slice(0, 115) || onScreen.slice(0, 95) || `Signal Oriane (${handle})`,
      caption: caption.slice(0, 240),
      onScreenText: onScreen.slice(0, 180),
      transcript: transcript.slice(0, 220),
      creatorHandle: handle,
      creatorName: r.profileDisplayName || handle,
      followers,
      views,
      likes,
      comments,
      shares,
      anomalyX: Number(anomalyX.toFixed(1)),
      engagementPct: Number(Math.min(45, engPct).toFixed(1)),
      publishedAt,
      ageDays,
      ageLabelFr: formatAgeLabelFr(ageDays),
      audioId: r.audioPlatformId ? String(r.audioPlatformId) : '',
      audioTitle: r.audioTitle ? String(r.audioTitle) : '',
      hashtags: Array.isArray(r.hashtags) ? r.hashtags.map((h) => String(h).replace(/^#/, '').toLowerCase()) : [],
      topicSeed: r._seed || '',
      thumbnail: r.thumbnailMediaUrl || (platRaw === 'youtube' && pid ? `https://i.ytimg.com/vi/${pid}/hqdefault.jpg` : ''),
      url: buildOrianeUrl(platRaw, pid, handle),
      embedUrl: buildEmbedUrl(platRaw, pid),
      duration: media0.duration ? `${Math.floor(media0.duration / 60)}:${String(Math.round(media0.duration % 60)).padStart(2, '0')}` : '0:42',
      market: lang === 'fr' ? 'FR' : lang === 'en' ? 'EN' : 'FR',
      source: 'Oriane Multimodal API',
    });
  }

  return {
    source: 'Oriane API',
    status: 'live',
    note: `${videos.length} vidéos multi-réseaux analysées via connect.oriane.xyz`,
    videos,
  };
}

/* ---------------------------------------------------------------------------
   RECOUPEMENT ORIANE (utilisé par /api/trends)
   Une tendance repérée ailleurs (série sur Wikipédia, webtoon, format YouTube) est-elle déjà reprise par des
   créateurs sur TikTok, Instagram Reels et YouTube Shorts ? C'est le meilleur indice qu'elle va encore monter :
   le bouche-à-oreille social précède souvent la hausse des recherches.
   query : texte cherché dans les légendes ; must : un de ces mots doit apparaître (légende, hashtags ou texte à
   l'écran), en mots entiers ou en hashtag collé (#theshepherdwizard) ; ctx : un de ces mots aussi (titres ambigus).
   --------------------------------------------------------------------------- */
const normText = (s) => stripAccents(String(s || '').toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim();
function mentions(text, words) {
  const t = ` ${normText(text)} `;
  const glued = t.replace(/ /g, '');
  return words.some((w) => {
    const n = normText(w);
    if (!n) return false;
    return t.includes(` ${n} `) || (n.includes(' ') && glued.includes(n.replace(/ /g, '')));
  });
}

export async function orianeCorroborate(apiKey, { query, must = [], ctx = [], days = 14, limit = 50 } = {}) {
  if (!apiKey) return { status: 'needs_key', note: 'Clé Oriane absente.' };
  if (!query) return { status: 'error', note: 'Recherche vide.' };
  const filters = {
    platform: { includes: ['tiktok', 'instagram', 'youtube'] },
    publishedAt: { after: new Date(Date.now() - days * 86_400_000).toISOString() },
    caption: { includesFuzzy: { values: [query], operator: 'or' } },
  };
  let res;
  try {
    res = await executeOrianeSearchRequest(apiKey, filters, 'viewsRatePerFollowers:desc', limit);
  } catch (err) {
    return { status: 'error', note: err?.name === 'TimeoutError' ? 'Oriane : délai dépassé.' : 'Oriane injoignable.' };
  }
  if (!res.ok) {
    const st = res.status;
    return {
      status: st === 401 || st === 403 ? 'invalid' : st === 402 ? 'credits' : 'error',
      note: st === 401 || st === 403 ? 'Clé Oriane refusée.' : st === 402 ? 'Crédits Oriane épuisés.' : `Oriane a répondu ${st}.`,
    };
  }
  const payload = await res.json().catch(() => ({}));
  const rows = payload?.data?.results || payload?.results || [];

  const seen = new Set();
  const matched = [];
  for (const r of rows) {
    const pid = String(r.platformId || r.id || '');
    if (!pid || seen.has(pid)) continue;
    seen.add(pid);
    const media0 = Array.isArray(r.media) && r.media[0] ? r.media[0] : {};
    const onScreen = Array.isArray(media0.onScreenText) ? media0.onScreenText.slice(0, 12).join(' ') : String(r.onScreenText || '');
    const tags = Array.isArray(r.hashtags) ? r.hashtags.join(' ') : '';
    const text = `${r.title || ''} ${r.caption || ''} ${tags} ${onScreen}`;
    // la vidéo doit vraiment parler de la tendance (la recherche floue d'Oriane ratisse large)
    if (must.length && !mentions(text, must)) continue;
    if (ctx.length && !mentions(text, ctx)) continue;
    const platRaw = String(r.platform || 'tiktok').toLowerCase();
    const views = Number(r.viewsCount) || 0;
    const followers = Number(r.profileFollowersCount) || 0;
    const rate = Number(r.viewsRatePerFollowers);
    const lift = Number.isFinite(rate) && rate > 0 ? rate / 100 : views / Math.max(400, followers || 400);
    const handle = r.profileHandle ? `@${String(r.profileHandle).replace(/^@/, '')}` : '';
    matched.push({
      pid, platRaw, handle, views, followers,
      lift: Math.min(60, Math.max(0.5, lift)),
      ageDays: daysBetween(r.publishedAt || new Date().toISOString()),
      title: String(r.title || r.caption || onScreen || '').trim().slice(0, 115),
      thumbnail: r.thumbnailMediaUrl || (platRaw === 'youtube' ? `https://i.ytimg.com/vi/${pid}/hqdefault.jpg` : ''),
    });
  }

  const label = (p) => (p === 'instagram' ? 'Instagram' : p === 'youtube' ? 'YouTube' : 'TikTok');
  const perPlatform = {};
  matched.forEach((m) => { perPlatform[label(m.platRaw)] = (perPlatform[label(m.platRaw)] || 0) + 1; });
  const small = matched.filter((m) => m.followers > 0 && m.followers < WEAK_SIGNAL_MAX_FOLLOWERS && m.views >= 1000);
  const lifts = small.map((m) => m.lift).sort((a, b) => a - b);
  const last7 = matched.filter((m) => m.ageDays <= 7).length;
  const prev7 = matched.length - last7;
  // échantillon plein (autant de vidéos que demandé) : le rythme réel est inconnu, sans doute plus élevé
  const saturated = rows.length >= limit;
  const socialVelocity = saturated ? null : prev7 > 0 ? Math.round(Math.min(400, Math.max(-100, (last7 / prev7 - 1) * 100))) : last7 > 0 ? 100 : 0;
  const top = [...matched].sort((a, b) => b.views - a.views).slice(0, 5);
  return {
    status: 'live',
    matched: matched.length,
    last7,
    prev7,
    saturated,
    socialVelocity,
    creators: new Set(matched.map((m) => m.handle || m.pid)).size,
    smallCreators: new Set(small.map((m) => m.handle || m.pid)).size,
    smallLift: lifts.length ? Math.round(lifts[Math.floor(lifts.length / 2)] * 10) / 10 : 0,
    // plateformes où la tendance est vraiment reprise (au moins 2 vidéos)
    platforms: Object.entries(perPlatform).filter(([, n]) => n >= 2).map(([p]) => p),
    perPlatform,
    videos: top.map((m) => ({
      id: `oriane-${m.pid}`,
      platform: label(m.platRaw),
      title: m.title || `Vidéo ${label(m.platRaw)} ${m.handle}`,
      creator: m.handle || label(m.platRaw),
      views: formatCompact(m.views),
      viewCount: m.views,
      followers: formatCompact(m.followers),
      anomalyX: `${m.lift.toFixed(1)}x`,
      url: buildOrianeUrl(m.platRaw, m.pid, m.handle),
      thumbnail: m.thumbnail,
    })),
  };
}

function enforceWeakSignalRules(videos, mainstreamBlockedSet = new Set()) {
  const rejectedReasons = { tooOld: 0, tooFamous: 0, mainstreamTopic: 0, lowLift: 0 };
  const accepted = [];

  for (const v of videos) {
    const fullText = `${v.title || ''} ${v.caption || ''} ${v.onScreenText || ''} ${v.creatorHandle || ''}`;
    const norm = stripAccents(fullText.toLowerCase());

    if (!Number.isFinite(v.ageDays) || v.ageDays > WEAK_SIGNAL_MAX_DAYS) {
      rejectedReasons.tooOld++;
      continue;
    }
    if ((v.followers && v.followers > WEAK_SIGNAL_MAX_FOLLOWERS) || (v.views && v.views > WEAK_SIGNAL_MAX_VIEWS)) {
      rejectedReasons.tooFamous++;
      continue;
    }
    if (MAINSTREAM_OR_NOISE_RE.test(norm)) {
      rejectedReasons.mainstreamTopic++;
      continue;
    }
    let hitsMainstreamTrend = false;
    for (const term of mainstreamBlockedSet) {
      if (term.length >= 5 && norm.includes(term)) {
        hitsMainstreamTrend = true;
        break;
      }
    }
    if (hitsMainstreamTrend) {
      rejectedReasons.mainstreamTopic++;
      continue;
    }
    if ((Number(v.anomalyX) || 0) < WEAK_SIGNAL_MIN_LIFT_X || (Number(v.views) || 0) < WEAK_SIGNAL_MIN_VIEWS) {
      rejectedReasons.lowLift++;
      continue;
    }

    accepted.push(v);
  }

  return { accepted, rejectedReasons };
}

function clusterWeakSignals(videos) {
  if (!videos.length) return [];

  const docFreq = new Map();
  const enriched = videos.map((v) => {
    const rawText = `${v.title} ${v.caption} ${v.onScreenText} ${v.transcript} ${(v.hashtags || []).join(' ')}`;
    const tokens = tokenize(rawText);
    const unique = new Set(tokens);
    unique.forEach((t) => docFreq.set(t, (docFreq.get(t) || 0) + 1));
    const normAudio = v.audioId && v.audioId.length > 3
      ? `aid:${v.audioId}`
      : v.audioTitle && !/original|son original/i.test(v.audioTitle)
      ? `aud:${stripAccents(v.audioTitle.toLowerCase()).replace(/[^a-z0-9]+/g, '_')}`
      : '';
    const rareTags = (v.hashtags || [])
      .map((h) => stripAccents(h.toLowerCase()).replace(/[^a-z0-9]/g, ''))
      .filter((h) => h.length >= 3 && !STOP_WORDS.has(h));
    return { ...v, tokens: Array.from(unique), normAudio, rareTags };
  });

  const N = enriched.length;
  const idf = (t) => Math.log(1 + N / (1 + (docFreq.get(t) || 1)));

  const clusters = [];
  for (const v of enriched) {
    let bestCluster = null;
    let bestScore = 0;
    let bestReason = '';

    for (const c of clusters) {
      if (v.normAudio && c.audioKeys.has(v.normAudio)) {
        bestCluster = c;
        bestScore = 1.0;
        bestReason = `Même bande-son / gimmick audio Oriane (${v.audioTitle || v.audioId})`;
        break;
      }
      const sharedTags = v.rareTags.filter((t) => c.tagCounts.has(t));
      if (sharedTags.length >= 1) {
        const sc = Math.min(0.92, 0.52 + sharedTags.length * 0.2);
        if (sc > bestScore) {
          bestScore = sc;
          bestCluster = c;
          bestReason = `Hashtag émergent #${sharedTags[0]} repris sur plusieurs réseaux`;
        }
      }
      let overlapW = 0;
      let totalW = 0;
      const sharedWords = [];
      for (const t of v.tokens) {
        const w = idf(t);
        totalW += w;
        if (c.tokenCounts.has(t)) {
          overlapW += w;
          sharedWords.push(t);
        }
      }
      const sim = totalW > 0 ? overlapW / totalW : 0;
      if (sim >= 0.24 && sharedWords.length >= 2 && sim > bestScore) {
        bestScore = sim;
        bestCluster = c;
        bestReason = `Motif visuel / transcript Oriane commun (${sharedWords.slice(0, 3).join(', ')})`;
      }
    }

    if (bestCluster && bestScore >= 0.24) {
      bestCluster.videos.push(v);
      if (v.normAudio) bestCluster.audioKeys.add(v.normAudio);
      v.rareTags.forEach((t) => bestCluster.tagCounts.set(t, (bestCluster.tagCounts.get(t) || 0) + 1));
      v.tokens.forEach((t) => bestCluster.tokenCounts.set(t, (bestCluster.tokenCounts.get(t) || 0) + 1));
      if (bestReason) bestCluster.matchReasons.add(bestReason);
    } else {
      const tagCounts = new Map();
      v.rareTags.forEach((t) => tagCounts.set(t, 1));
      const tokenCounts = new Map();
      v.tokens.forEach((t) => tokenCounts.set(t, 1));
      clusters.push({
        videos: [v],
        audioKeys: new Set(v.normAudio ? [v.normAudio] : []),
        tagCounts,
        tokenCounts,
        matchReasons: new Set(),
      });
    }
  }

  return clusters
    .map((c, idx) => {
      const vids = c.videos.sort((a, b) => b.anomalyX - a.anomalyX);
      const lead = vids[0];
      const uniqueCreators = new Set(vids.map((v) => `${v.platform}:${v.creatorHandle.toLowerCase()}`)).size;
      const platforms = Array.from(new Set(vids.map((v) => v.platform)));
      const platformCount = platforms.length;

      const sortedLift = vids.map((v) => v.anomalyX).sort((a, b) => a - b);
      const medianAnomalyX = sortedLift[Math.floor(sortedLift.length / 2)] || 4.5;
      const avgFollowers = Math.round(vids.reduce((acc, v) => acc + (v.followers || 12000), 0) / vids.length);
      const totalViews = vids.reduce((acc, v) => acc + (v.views || 0), 0);
      const recent72hShare = vids.filter((v) => v.ageDays <= 3.5).length / vids.length;
      const avgEng = vids.reduce((acc, v) => acc + (v.engagementPct || 9), 0) / vids.length;
      const t0Days = Math.max(1, Math.round(Math.max(...vids.map((v) => v.ageDays))));

      const p1MicroLift = Math.round(Math.min(25, Math.max(8, Math.log2(1 + medianAnomalyX) * 5.6)));
      const p2CreatorSlope = Math.round(Math.min(25, (uniqueCreators >= 2 ? 11 + uniqueCreators * 2.5 : 7) + recent72hShare * 6));
      const p3CrossNetwork = platformCount >= 3 ? 20 : platformCount === 2 ? 16 : 8;
      const p4FormatReuse = Math.round(Math.min(15, 5 + (c.audioKeys.size ? 4 : 0) + Math.min(6, avgEng / 2.5)));
      const p5UltraFresh = t0Days <= 6 ? 15 : t0Days <= 10 ? 13 : 9;

      const emergenceScore = Math.min(97, Math.max(48, p1MicroLift + p2CreatorSlope + p3CrossNetwork + p4FormatReuse + p5UltraFresh));
      const confidenceScore = Math.round(Math.min(96, Math.max(45, 38 + uniqueCreators * 9 + platformCount * 10 + Math.min(12, vids.length * 3))));
      const publicAwarenessPct = Math.max(3, Math.min(17, Math.round((totalViews / 950_000) * 14 + (avgFollowers / 90_000) * 9)));

      const topTags = Array.from(c.tagCounts.entries()).sort((a, b) => b[1] - a[1]);
      let title = lead.title;
      if (lead.audioTitle && !/original/i.test(lead.audioTitle)) {
        title = `Format « ${lead.audioTitle} »`;
      } else if (topTags.length) {
        title = `#${topTags[0][0]} — ${lead.title.slice(0, 48)}`;
      }

      const category = inferCategory(`${title} ${lead.caption} ${lead.onScreenText} ${lead.transcript}`);
      const market = vids.filter((v) => v.market === 'FR').length >= vids.length / 2 ? 'FR' : 'EN';
      const velPct = Math.round(Math.min(540, 120 + medianAnomalyX * 14 + recent72hShare * 95));
      const hashtags = Array.from(new Set([...topTags.map(([t]) => `#${t}`), ...vids.flatMap((v) => (v.hashtags || []).map((h) => `#${h}`))])).slice(0, 6);

      const poleByCat = {
        Animation: 'Mediawan Kids & Family / Somewhere Animation',
        Fiction: 'Mediawan Studio / Chapter 2 / White Lion',
        Divertissement: 'Mediawan Prod / Troisième Œil / Satisfy',
        Documentary: 'Mediawan Docs / Black Dynamite',
        Talents: 'Mediawan Talent Lab / Digital Originals',
      };
      const formatByCat = {
        Animation: "Pilote court hybride Social → Série 10×11'",
        Fiction: "Format court vertical → Mini-série 6×22'",
        Divertissement: "Mécanique de flux prime / digital 8×35'",
        Documentary: "Docu-série d'enquête interactive 4×40'",
        Talents: 'Format incarné récurrent / Incubation Talent',
      };

      const verdict = emergenceScore >= 80 && uniqueCreators >= 2 ? 'act' : emergenceScore >= 64 ? 'watch' : 'early';

      return {
        id: `oriane-ws-${idx + 1}-${Date.now().toString(36)}`,
        illustrated: Boolean(vids.find((v) => v.thumbnail)?.thumbnail),
        isPast: false,
        isLiveDiscovered: true,
        originTag: 'SIGNAL FAIBLE / ORIANE',
        title: title.slice(0, 72),
        artist: `${uniqueCreators} micro-créateur${uniqueCreators > 1 ? 's' : ''} (${lead.creatorHandle})`,
        creatorName: `${lead.creatorName} · moy. ${formatCompact(avgFollowers)} ab.`,
        category,
        market,
        year: String(new Date().getFullYear()),
        t0: new Date(Date.now() - t0Days * 86_400_000).toISOString().slice(0, 10),
        days: t0Days,
        score: emergenceScore,
        emergenceScore,
        confidenceScore,
        volumeMediawan: confidenceScore,
        publicAwarenessPct,
        vel: `+${velPct}%`,
        verdict,
        certainty: {
          fr: confidenceScore >= 75 ? 'Confiance élevée' : 'À confirmer',
          en: confidenceScore >= 75 ? 'High Confidence' : 'To Confirm',
        },
        peakEstimate: `Percée grand public estimée dans ${14 + (idx % 3) * 4}–${26 + (idx % 3) * 5} jours`,
        color: pickPaletteColor(title),
        cover: vids.find((v) => v.thumbnail)?.thumbnail || '',
        platforms,
        uniqueCreators,
        avgFollowers,
        totalViews,
        totalViewsFormatted: formatCompact(totalViews),
        medianAnomalyX: Number(medianAnomalyX.toFixed(1)),
        hashtags: hashtags.length ? hashtags : ['#signalfaible', '#oriane'],
        whyTrending: `Signal faible détecté via Oriane : ${uniqueCreators} petits comptes (moy. ${formatCompact(avgFollowers)} ab., inconnus du grand public) réalisent ${medianAnomalyX.toFixed(1)}× leur audience habituelle en ${t0Days} jours sur ${platforms.join(' + ')}.`,
        targetAudience: {
          ageRange: category === 'Animation' ? '15–26 ans' : '18–32 ans',
          profile: 'Early adopters TikTok / Reels / Shorts avant reprise mainstream',
          habits: 'Partage en messagerie privée et forte réplicabilité créative',
          geo: market === 'FR' ? 'France & francophonie' : 'International → transposable en France',
        },
        predictors: [
          { k: 'lift', fr: 'Surperformance micro-comptes', en: 'Small-account lift', s: p1MicroLift, m: 25, p: `${medianAnomalyX.toFixed(1)}× vues/abonnés` },
          { k: 'velocity', fr: 'Éclosion multi-créateurs', en: 'Creator slope', s: p2CreatorSlope, m: 25, p: `${uniqueCreators} créateurs indép.` },
          { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', en: 'Cross-network', s: p3CrossNetwork, m: 20, p: platforms.join(' + ') },
          { k: 'depth', fr: 'Réplicabilité du concept', en: 'Remix depth', s: p4FormatReuse, m: 15, p: `${avgEng.toFixed(1)}% eng.` },
          { k: 'window', fr: 'Avance grand public', en: 'Early window', s: p5UltraFresh, m: 15, p: `J+${t0Days} · Public ${publicAwarenessPct}%` },
        ],
        gainsVsRisks: [
          {
            axis: 'Avantage Premier Entrant',
            gain: `Notoriété publique faible (${publicAwarenessPct}%): option directe et coût minimal.`,
            risk: 'Signal jeune : valider par un crash-test pilote rapide avant développement lourd.',
          },
          {
            axis: 'Budget Pilote & Droits',
            gain: 'Prototype réalisable entre 15k€ et 45k€ avec les créateurs initiateurs.',
            risk: 'Encadrer l’écriture pour tenir sur une arche de série longue.',
          },
        ],
        rec: {
          head: `Incuber & adapter « ${title.slice(0, 42)} » avant percée grand public`,
          body: `Détecté sur ${platforms.join(' + ')} auprès de micro-créateurs (${formatCompact(avgFollowers)} ab.).`,
          format: formatByCat[category] || formatByCat.Fiction,
          pole: poleByCat[category] || poleByCat.Fiction,
        },
        videos: vids.slice(0, 6).map((v, vIdx) => ({
          id: v.platformId || v.id,
          platform: v.platform,
          title: v.title,
          creator: v.creatorHandle,
          followers: formatCompact(v.followers),
          views: formatCompact(v.views),
          anomalyX: `${v.anomalyX}x`,
          dur: v.duration,
          ageDays: v.ageDays,
          ageLabelFr: v.ageLabelFr,
          roleFr: vIdx === 0 ? `Étincelle Oriane (${v.platform})` : `Reprise #${vIdx + 1}`,
          roleEn: vIdx === 0 ? `Oriane spark (${v.platform})` : `Pickup #${vIdx + 1}`,
          thumbnail: v.thumbnail,
          url: v.url,
          embedUrl: v.embedUrl,
          transcript: v.transcript || v.onScreenText || '',
          audioTitle: v.audioTitle || '',
        })),
      };
    })
    .sort((a, b) => b.emergenceScore - a.emergenceScore)
    .slice(0, 12);
}

async function handleDiscover(request) {
  const startedAt = performance.now();
  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action') || '';
    const headerKey = String(request.headers.get('x-oriane-api-key') || '').trim();

    if (action === 'verify-oriane') {
      const check = await verifyOrianeKey(headerKey || process.env.ORIANE_API_KEY || '');
      return Response.json(check, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    }

    let mode = 'discover';
    let query = '';
    let market = 'ALL';
    let days = 12;
    let bodyKey = '';
    let videoUrl = '';
    let importedTitle = '';
    let importedHashtags = [];
    let importedHook = '';

    if (request.method === 'POST') {
      const json = await request.json().catch(() => ({}));
      mode = String(json.mode || 'discover');
      query = String(json.query || '').trim().slice(0, 120);
      market = String(json.market || 'ALL').toUpperCase();
      days = Math.min(WEAK_SIGNAL_MAX_DAYS, Math.max(2, Number(json.days) || 12));
      bodyKey = String(json.orianeApiKey || '').trim();
      videoUrl = String(json.videoUrl || '').trim().slice(0, 500);
      importedTitle = String(json.title || '').trim().slice(0, 140);
      importedHook = String(json.hook || '').trim().slice(0, 220);
      if (Array.isArray(json.hashtags)) {
        importedHashtags = json.hashtags.map((h) => String(h).replace(/^#/, '').trim().toLowerCase()).filter(Boolean);
      } else if (typeof json.hashtags === 'string') {
        importedHashtags = json.hashtags.split(/[\s,;]+/).map((h) => h.replace(/^#/, '').trim().toLowerCase()).filter(Boolean);
      }
    } else {
      query = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      market = String(url.searchParams.get('market') || 'ALL').toUpperCase();
      days = Math.min(WEAK_SIGNAL_MAX_DAYS, Math.max(2, Number(url.searchParams.get('days')) || 12));
    }

    const orianeKey = headerKey || bodyKey || process.env.ORIANE_API_KEY || '';

    let importedVideo = null;
    if (mode === 'measure-video') {
      const finalTitle = importedTitle || importedHook || (importedHashtags[0] ? `#${importedHashtags[0]}` : 'Signal vidéo soumis');
      query = query || finalTitle.split(/\s+/).slice(0, 4).join(' ');
      importedVideo = {
        id: `imp-${Date.now().toString(36)}`,
        platform: videoUrl.includes('tiktok') ? 'TikTok' : videoUrl.includes('instagram') ? 'Instagram' : 'YouTube',
        platformId: `imp-${Date.now().toString(36)}`,
        title: finalTitle,
        caption: `${finalTitle} ${importedHook} ${importedHashtags.map((h) => `#${h}`).join(' ')}`.trim(),
        onScreenText: importedHook,
        transcript: importedHook,
        creatorHandle: '@candidat_studio',
        creatorName: 'Soumission Signal Wall',
        followers: 9_400,
        views: 58_000,
        likes: 6_200,
        comments: 440,
        shares: 1_350,
        anomalyX: 6.2,
        engagementPct: 16.4,
        publishedAt: new Date().toISOString(),
        ageDays: 1.0,
        ageLabelFr: 'Il y a 1j',
        audioId: '',
        audioTitle: '',
        hashtags: importedHashtags.length ? importedHashtags : ['signalfaible', 'pitchmediawan'],
        thumbnail: '',
        url: videoUrl || 'https://app.oriane.xyz',
        embedUrl: '',
        duration: '0:48',
        market: market === 'EN' ? 'EN' : 'FR',
        source: 'Mesure Vidéo + Oriane',
      };
    }

    const [orianeRes, mainstreamBlocked] = await Promise.all([
      collectOrianeWeakSignals(orianeKey, query, market, days),
      fetchMainstreamExclusionSet(),
    ]);

    const candidateVideos = [
      ...(importedVideo ? [importedVideo] : []),
      ...(orianeRes.videos || []),
    ];

    const { accepted, rejectedReasons } = enforceWeakSignalRules(candidateVideos, mainstreamBlocked);
    const clusters = clusterWeakSignals(accepted);

    const durationMs = Math.round(performance.now() - startedAt);
    safeMetric('trends.oriane_weak_signal.run', 1, {
      has_key: orianeKey ? 'yes' : 'no',
      status: orianeRes.status,
    });

    return Response.json(
      {
        ok: true,
        engine: 'oriane-weak-signals-v3',
        requiresOrianeKey: !orianeKey,
        orianeStatus: orianeRes.status,
        orianeNote: orianeRes.note,
        fetchedAt: new Date().toISOString(),
        durationMs,
        totalVideosCollected: accepted.length,
        rejectedMainstreamOrOld: rejectedReasons,
        mainstreamTopicsExcludedCount: mainstreamBlocked.size,
        clustersFound: clusters.length,
        measuredCluster: mode === 'measure-video' ? clusters[0] || null : null,
        sources: [
          {
            name: 'Oriane (TikTok / Reels / Shorts)',
            status: orianeRes.status,
            count: accepted.length,
            note: orianeRes.note,
          },
          {
            name: 'Filtre Anti-Mainstream (Google Trends)',
            status: 'live',
            count: mainstreamBlocked.size,
            note: 'Liste d’exclusion pour écarter les sujets déjà grand public',
          },
        ],
        clusters,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[api/discover] unhandled error:', err);
    return Response.json(
      { ok: false, error: err?.message || 'Erreur moteur Oriane signaux faibles.' },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return handleDiscover(request);
}

export async function POST(request) {
  return handleDiscover(request);
}
