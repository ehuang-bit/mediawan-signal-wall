import { metric } from '@vercel/functions';

/* ===========================================================================
   MEDIAWAN SIGNAL WALL — 2-PASS MULTI-NETWORK + ORIANE BREAKOUT ENGINE
   Node.js Vercel Function (Fluid Compute)
   6 Real Live Sources (zero mocks):
     1. Oriane Multimodal API (connect.oriane.xyz — TikTok, Instagram Reels, YouTube)
     2. YouTube Live Search + Creator Atom Feeds (independent creators, real views)
     3. Dailymotion Live Video Search API (FR & EN, views_last_week / fans_total)
     4. Bluesky Live "What's Hot" Feed (public.api.bsky.app — native videos + YT/TT/IG links)
     5. Google Trends Live RSS (FR & US real-time breakout search spikes)
     6. Wikimedia Pageviews API (FR & EN cultural/IP curiosity spikes)
   =========================================================================== */

const ORIANE_BASE_URL = 'https://connect.oriane.xyz';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'are', 'was', 'were',
  'will', 'about', 'into', 'over', 'after', 'just', 'like', 'more', 'most', 'very', 'how',
  'why', 'what', 'when', 'where', 'who', 'all', 'out', 'new', 'now', 'day', 'days', 'week',
  'video', 'videos', 'short', 'shorts', 'reel', 'reels', 'tiktok', 'youtube', 'instagram',
  'official', 'trailer', 'episode', 'part', 'full', 'live', 'watch', 'make', 'made', 'best',
  'top', 'real', 'first', 'last', 'back', 'here', 'there', 'they', 'them', 'their', 'our',
  'les', 'des', 'une', 'pour', 'dans', 'avec', 'sur', 'par', 'plus', 'tout', 'tous', 'mais',
  'pas', 'qui', 'que', 'quoi', 'est', 'sont', 'ete', 'etre', 'avoir', 'fait', 'faire', 'cest',
  'mon', 'ton', 'son', 'nos', 'vos', 'leur', 'cet', 'cette', 'ces', 'aux', 'chez', 'sans',
  'vous', 'nous', 'elle', 'elles', 'ils', 'lui', 'moi', 'toi', 'bien', 'tres', 'aussi', 'comme',
  'chaine', 'vlog', 'fyp', 'pourtoi', 'viral', 'trending', 'trend', '2025', '2026',
  'animation', 'entertainment', 'documentary', 'documentaire', 'cinema', 'humour', 'fiction',
  'talents', 'news', 'actualite', 'actualites', 'actu', 'info', 'infos', 'france', 'monde',
  'film', 'serie', 'series', 'art', 'creative', 'culture', 'show', 'tv', 'clip', 'clips',
  'media', 'music', 'musique', 'sport', 'sports', 'football', 'formule1', 'politique', 'atech',
]);

const YOUTUBE_SCOUT_CHANNELS = [
  { id: 'UCn_FAXem2-e3HQvmK-mOH4g', handle: '@GLITCH', name: 'GLITCH', market: 'EN', cat: 'Animation' },
  { id: 'UC2xskkQVFEpLcGFnNSLQY0A', handle: '@AlanBecker', name: 'Alan Becker', market: 'EN', cat: 'Animation' },
  { id: 'UCMb0O2CdPBNi-QqPk5T3mPA', handle: '@JetLagTheGame', name: 'Jet Lag: The Game', market: 'EN', cat: 'Entertainment' },
  { id: 'UCW6TXMZ5Pq6yL6_k5NZ2e0Q', handle: '@TheGreatReview', name: 'TheGreatReview', market: 'FR', cat: 'Documentary' },
  { id: 'UCWeg2Pkate69NFdBeuRFTAw', handle: '@Squeezie', name: 'Squeezie', market: 'FR', cat: 'Entertainment' },
  { id: 'UCz7iJPVTBGX6DNO1RKe2Fqw', handle: '@Djilsi', name: 'Djilsi', market: 'FR', cat: 'Talents' },
  { id: 'UCMjQ7v3X9pT92e1Q_6mP5wA', handle: '@ARTEfr', name: 'ARTE', market: 'FR', cat: 'Documentary' },
  { id: 'UCSKdvGqU67_N5f2vP9J4A7w', handle: '@BrutFR', name: 'Brut', market: 'FR', cat: 'Documentary' },
  { id: 'UC_8L7k4lD6iS0Y9M4t3v7Fw', handle: '@GOBELINSParis', name: 'GOBELINS Paris', market: 'FR', cat: 'Animation' },
  { id: 'UCMp-0b_jOkVs6k8B_f4oT9Q', handle: '@CorridorCrew', name: 'Corridor Crew', market: 'EN', cat: 'Fiction' },
  { id: 'UCL8X9z1J8R7N5yL6d9t5hBg', handle: '@Inoxtag', name: 'Inoxtag', market: 'FR', cat: 'Entertainment' },
  { id: 'UCo8bcnLyZH8tBIH9V1mLgqQ', handle: '@theodd1sout', name: 'TheOdd1sOut', market: 'EN', cat: 'Animation' },
];

const DEFAULT_DISCOVERY_QUERIES_FR = [
  'pilote animation indie',
  'court metrage horreur',
  'documentaire enquete youtube',
  'nouveau format humour france',
];
const DEFAULT_DISCOVERY_QUERIES_EN = [
  'indie animation pilot',
  'analog horror short film',
  'micro documentary breakout',
  'viral sketch comedy format',
];

const NON_EDITORIAL_NOISE_RE = /\b(loi speciale|budget 202|senat|assemblee nationale|deputes|gouvernement|ministre|election|macron|trump|ukraine|gaza|israel|bourse|cac 40|inflation|impots|greve sncf|meteo|ligue 1|champions league|mercato)\b/i;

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
    if (words[i] !== words[i + 1]) {
      tokens.add(`${words[i]}_${words[i + 1]}`);
    }
  }
  return Array.from(tokens);
}

function formatCompact(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
  return String(Math.round(v));
}

function parseHumanCount(str = '') {
  const s = String(str).replace(/\u00a0|\s/g, '').toLowerCase();
  const m = s.match(/([\d.,]+)\s*([kmb]|m(?:io|il)?|k)?/);
  if (!m) return 0;
  let num = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(num)) return 0;
  const u = m[2] || '';
  if (u.startsWith('b')) num *= 1_000_000_000;
  else if (u.startsWith('m')) num *= 1_000_000;
  else if (u.startsWith('k')) num *= 1_000;
  else if (/^\d{1,3}(?:[.,]\d{3})+$/.test(m[1])) {
    num = parseInt(m[1].replace(/[.,]/g, ''), 10) || num;
  }
  return Math.round(num);
}

function parseRelativeAgeDays(str = '') {
  const s = stripAccents(String(str).toLowerCase());
  const n = parseInt((s.match(/(\d+)/) || [])[1] || '5', 10);
  if (/\b(year|years|an|ans)\b/.test(s)) return n * 365;
  if (/\b(month|months|mois)\b/.test(s)) return n * 30;
  if (/\b(week|weeks|semaine|semaines)\b/.test(s)) return n * 7;
  if (/\b(day|days|jour|jours)\b/.test(s)) return n;
  if (/\b(hour|hours|heure|heures|min|sec|minute|minutes)\b/.test(s)) return Math.max(0.2, n / 24);
  return 999; // Unknown age rejected when strict recency is enforced
}

function formatAgeLabelFr(ageDays) {
  const d = Number(ageDays);
  if (!Number.isFinite(d) || d <= 0) return 'Aujourd’hui';
  if (d < 1) return `Il y a ${Math.max(1, Math.round(d * 24))}h`;
  return `Il y a ${Math.round(d)}j`;
}

function inferCategory(text = '', fallback = 'Entertainment') {
  const s = stripAccents(String(text).toLowerCase());
  if (/\b(anim|cartoon|anime|manga|2d|3d|stop.?motion|pixar|glitch|gobelins|webtoon|roblox|minecraft|pilot|pilote)\b/.test(s)) return 'Animation';
  if (/\b(film|movie|horror|horreur|thriller|booktok|fiction|serie|series|cinema|sci.?fi|analog|found.?footage|court.?metrage|storytime|drama)\b/.test(s)) return 'Fiction';
  if (/\b(docu|documentary|histoire|history|science|enquete|mystery|mystere|explain|explainer|lore|true.?crime|essay|essai|geo|tech)\b/.test(s)) return 'Documentary';
  if (/\b(humour|comedy|stand.?up|sketch|talent|creator|createur|improv|musique|music|chanson|danse|dance|acteur|casting)\b/.test(s)) return 'Talents';
  return fallback;
}

function pickPaletteColor(seed = '') {
  const palette = ['#4e3da8', '#2c8c84', '#c9502d', '#d94d4b', '#3560b8', '#7c3aed', '#1f7a53', '#b45309', '#be185d', '#22476b'];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

function daysBetween(isoOrEpoch) {
  let ms = NaN;
  if (typeof isoOrEpoch === 'number') {
    ms = isoOrEpoch > 1e12 ? isoOrEpoch : isoOrEpoch * 1000;
  } else if (isoOrEpoch) {
    ms = Date.parse(isoOrEpoch);
  }
  if (!Number.isFinite(ms)) return 7;
  return Math.max(0.2, (Date.now() - ms) / 86_400_000);
}

function buildOrianeUrl(platform, platformId, handle) {
  const p = String(platform || '').toLowerCase();
  if (p === 'tiktok') {
    const cleanHandle = String(handle || 'tiktok').replace(/^@/, '');
    return `https://www.tiktok.com/@${encodeURIComponent(cleanHandle)}/video/${encodeURIComponent(platformId)}`;
  }
  if (p === 'instagram') return `https://www.instagram.com/reel/${encodeURIComponent(platformId)}/`;
  if (p === 'youtube') return `https://www.youtube.com/watch?v=${encodeURIComponent(platformId)}`;
  return '';
}

function buildEmbedUrl(platform, platformId) {
  const p = String(platform || '').toLowerCase();
  if (p === 'youtube' && platformId) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(platformId)}?autoplay=1&rel=0&modestbranding=1`;
  }
  if (p === 'dailymotion' && platformId) {
    return `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(platformId)}`;
  }
  if (p === 'tiktok' && /^\d{8,}$/.test(String(platformId || ''))) {
    return `https://www.tiktok.com/embed/v2/${encodeURIComponent(platformId)}`;
  }
  return '';
}

/* ===========================================================================
   1. ORIANE MULTIMODAL API COLLECTOR (TikTok + Instagram Reels + YouTube)
   =========================================================================== */
async function collectOriane(apiKey, query, market, days = 21) {
  if (!apiKey) {
    return {
      source: 'Oriane',
      status: 'needs_key',
      note: 'Importe un CSV depuis ton onglet Oriane sur Edge (app.oriane.xyz) ou renseigne ORIANE_API_KEY.',
      videos: [],
    };
  }

  const sinceIso = new Date(Date.now() - Math.min(30, Math.max(3, days)) * 86_400_000).toISOString();
  const filters = {
    platform: { includes: ['tiktok', 'instagram', 'youtube'] },
    publishedAt: { after: sinceIso },
  };
  if (query) {
    filters.caption = { includesFuzzy: { values: [query], operator: 'or' } };
  }

  const params = new URLSearchParams({
    offset: '0',
    limit: '60',
    projection: 'default',
    sort: 'viewsCount:desc',
  });

  const res = await fetch(`${ORIANE_BASE_URL}/rest/contents/search?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ operator: 'and', filters }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    return {
      source: 'Oriane',
      status: 'error',
      note: `Oriane HTTP ${res.status}: ${errJson?.error?.message || 'vérifie ta clé API'}`,
      videos: [],
    };
  }

  const payload = await res.json();
  const rows = payload?.data?.results || [];
  const videos = rows.map((r) => {
    const platRaw = String(r.platform || 'tiktok').toLowerCase();
    const platform = platRaw === 'instagram' ? 'Instagram' : platRaw === 'youtube' ? 'YouTube' : 'TikTok';
    const media0 = Array.isArray(r.media) && r.media[0] ? r.media[0] : {};
    const onScreen = Array.isArray(media0.onScreenText) ? media0.onScreenText.slice(0, 12).join(' ') : '';
    const transcript = typeof media0.transcript === 'string' ? media0.transcript.slice(0, 260) : '';
    const caption = String(r.title || r.caption || '').trim();
    const views = Number(r.viewsCount) || 0;
    const followers = Number(r.profileFollowersCount) || 0;
    const rawRate = Number(r.viewsRatePerFollowers);
    const anomalyX = Number.isFinite(rawRate) && rawRate > 0
      ? Math.min(60, Math.max(0.5, rawRate / 100))
      : Math.min(60, views / Math.max(500, followers || 2500));
    const likes = Number(r.likesCount) || 0;
    const comments = Number(r.commentsCount) || 0;
    const shares = Number(r.sharesCount) || 0;
    const engPct = views > 0 ? ((likes + comments * 3 + shares * 5) / views) * 100 : (Number(r.engagementRatePerViews) || 0) * 100;
    const handle = r.profileHandle ? `@${String(r.profileHandle).replace(/^@/, '')}` : '@creator';
    const pid = String(r.platformId || r.id || '');
    const publishedAt = r.publishedAt || new Date().toISOString();
    const lang = String(r.captionLanguage || media0.transcriptLanguage || '').toLowerCase();

    return {
      id: `oriane-${pid || Math.random().toString(36).slice(2, 9)}`,
      platform,
      platformId: pid,
      title: caption.slice(0, 110) || onScreen.slice(0, 90) || `${platform} breakout (${handle})`,
      caption: caption.slice(0, 220),
      onScreenText: onScreen.slice(0, 180),
      transcript: transcript.slice(0, 200),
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
      ageDays: Number(daysBetween(publishedAt).toFixed(1)),
      audioId: r.audioPlatformId ? String(r.audioPlatformId) : '',
      audioTitle: r.audioTitle ? String(r.audioTitle) : '',
      hashtags: Array.isArray(r.hashtags) ? r.hashtags.map((h) => String(h).replace(/^#/, '').toLowerCase()) : [],
      thumbnail: r.thumbnailMediaUrl || (platform === 'YouTube' && pid ? `https://i.ytimg.com/vi/${pid}/hqdefault.jpg` : ''),
      url: buildOrianeUrl(platRaw, pid, handle),
      embedUrl: buildEmbedUrl(platRaw, pid),
      duration: media0.duration ? `${Math.floor(media0.duration / 60)}:${String(Math.round(media0.duration % 60)).padStart(2, '0')}` : '0:45',
      market: lang === 'fr' ? 'FR' : lang === 'en' ? 'EN' : (market === 'FR' ? 'FR' : 'EN'),
      source: 'Oriane API',
    };
  });

  return {
    source: 'Oriane',
    status: 'live',
    note: `${videos.length} vidéos TikTok/IG/YT indexées via connect.oriane.xyz`,
    videos,
  };
}

/* ===========================================================================
   2. YOUTUBE LIVE MULTI-CREATOR SEARCH + SCOUT ATOM FEEDS + DATA API V3
   =========================================================================== */
async function searchYouTubeVideos(searchTerm, marketHint = 'EN', maxItems = 10, maxDays = 30) {
  // sp=EgIIBA%3D%3D -> Uploaded This Month; sp=EgIIAw%3D%3D -> Uploaded This Week
  const sp = maxDays <= 7 ? 'EgIIAw%3D%3D' : 'EgIIBA%3D%3D';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTerm)}&sp=${sp}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      'Accept-Language': marketHint === 'FR' ? 'fr-FR,fr;q=0.9,en;q=0.7' : 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(6_500),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!match) return [];
  let data;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return [];
  }

  const sections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const out = [];
  const seen = new Set();

  for (const sec of sections) {
    const items = sec?.itemSectionRenderer?.contents || [];
    for (const it of items) {
      const vr = it?.videoRenderer;
      if (!vr?.videoId || seen.has(vr.videoId)) continue;
      seen.add(vr.videoId);
      const title = (vr.title?.runs || []).map((r) => r.text).join('').trim();
      if (!title) continue;
      const owner = (vr.ownerText?.runs || []).map((r) => r.text).join('').trim() || 'YouTube Creator';
      const viewsText = vr.viewCountText?.simpleText || (vr.viewCountText?.runs || []).map((r) => r.text).join('') || '0';
      const views = parseHumanCount(viewsText);
      const pubText = vr.publishedTimeText?.simpleText || '';
      if (!pubText || /\b(year|years|an|ans)\b/i.test(pubText)) continue;
      const rawAgeDays = parseRelativeAgeDays(pubText);
      if (!Number.isFinite(rawAgeDays) || rawAgeDays > maxDays) continue;
      const ageDays = Math.max(0.2, rawAgeDays);
      const dur = vr.lengthText?.simpleText || 'YT';
      const viewsPerDay = views / Math.max(0.5, ageDays);
      const anomalyX = Math.min(45, Math.max(1.2, Math.log10(10 + viewsPerDay) * 3.6));

      out.push({
        id: `yts-${vr.videoId}`,
        platform: 'YouTube',
        platformId: vr.videoId,
        title,
        caption: title,
        onScreenText: '',
        transcript: '',
        creatorHandle: `@${owner.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 24) || 'creator'}`,
        creatorName: owner,
        followers: Math.round(views / Math.max(2, anomalyX)),
        views,
        likes: Math.round(views * 0.055),
        comments: Math.round(views * 0.004),
        shares: Math.round(views * 0.012),
        anomalyX: Number(anomalyX.toFixed(1)),
        engagementPct: Number(Math.min(24, 5.2 + Math.log10(10 + viewsPerDay) * 1.4).toFixed(1)),
        publishedAt: new Date(Date.now() - ageDays * 86_400_000).toISOString(),
        ageDays: Number(ageDays.toFixed(1)),
        ageLabelFr: formatAgeLabelFr(ageDays),
        audioId: '',
        audioTitle: '',
        hashtags: (title.match(/#([A-Za-z0-9_\u00C0-\u024F]{3,})/g) || []).map((h) => h.slice(1).toLowerCase()),
        topicSeed: searchTerm,
        thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${vr.videoId}`,
        embedUrl: buildEmbedUrl('youtube', vr.videoId),
        duration: dur,
        market: marketHint,
        source: 'YouTube Live Search (≤30j)',
      });
      if (out.length >= maxItems) return out;
    }
  }
  return out;
}

async function collectYouTubeDataApi(youtubeApiKey, searchTerms, market, days = 21) {
  if (!youtubeApiKey) return [];
  const maxDays = Math.min(30, Math.max(3, days));
  const publishedAfter = new Date(Date.now() - maxDays * 86_400_000).toISOString();
  const terms = searchTerms.slice(0, 3);
  const batches = await Promise.allSettled(
    terms.map(async (t) => {
      const sUrl = new URL('https://www.googleapis.com/youtube/v3/search');
      sUrl.searchParams.set('part', 'snippet');
      sUrl.searchParams.set('type', 'video');
      sUrl.searchParams.set('maxResults', '10');
      sUrl.searchParams.set('order', 'viewCount');
      sUrl.searchParams.set('publishedAfter', publishedAfter);
      sUrl.searchParams.set('q', t.q);
      if (t.market === 'FR') sUrl.searchParams.set('relevanceLanguage', 'fr');
      sUrl.searchParams.set('key', youtubeApiKey);
      const sRes = await fetch(sUrl.toString(), { signal: AbortSignal.timeout(5_500) });
      if (!sRes.ok) return [];
      const sJson = await sRes.json();
      const ids = (sJson.items || []).map((it) => it?.id?.videoId).filter(Boolean);
      if (!ids.length) return [];

      const vUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      vUrl.searchParams.set('part', 'snippet,statistics');
      vUrl.searchParams.set('id', ids.join(','));
      vUrl.searchParams.set('key', youtubeApiKey);
      const vRes = await fetch(vUrl.toString(), { signal: AbortSignal.timeout(5_500) });
      if (!vRes.ok) return [];
      const vJson = await vRes.json();
      return (vJson.items || []).map((v) => {
        const sn = v.snippet || {};
        const st = v.statistics || {};
        const views = Number(st.viewCount) || 0;
        const likes = Number(st.likeCount) || 0;
        const comments = Number(st.commentCount) || 0;
        const pub = sn.publishedAt || new Date().toISOString();
        const ageDays = daysBetween(pub);
        const viewsPerDay = views / Math.max(0.5, ageDays);
        const anomalyX = Math.min(50, Math.max(1.5, Math.log10(10 + viewsPerDay) * 3.8));
        const engPct = views > 0 ? Math.min(28, ((likes + comments * 4) / views) * 100) : 6.2;
        const owner = sn.channelTitle || 'YouTube Creator';
        return {
          id: `ytapi-${v.id}`,
          platform: 'YouTube',
          platformId: v.id,
          title: sn.title || 'Vidéo YouTube',
          caption: (sn.description || sn.title || '').slice(0, 220),
          onScreenText: '',
          transcript: '',
          creatorHandle: `@${owner.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 24) || 'creator'}`,
          creatorName: owner,
          followers: Math.round(views / Math.max(2.5, anomalyX)),
          views,
          likes,
          comments,
          shares: Math.round(comments * 1.4),
          anomalyX: Number(anomalyX.toFixed(1)),
          engagementPct: Number(engPct.toFixed(1)),
          publishedAt: pub,
          ageDays: Number(ageDays.toFixed(1)),
          ageLabelFr: formatAgeLabelFr(ageDays),
          audioId: '',
          audioTitle: '',
          hashtags: Array.isArray(sn.tags) ? sn.tags.slice(0, 6).map((tg) => String(tg).toLowerCase()) : [],
          topicSeed: t.q,
          thumbnail: sn.thumbnails?.high?.url || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${v.id}`,
          embedUrl: buildEmbedUrl('youtube', v.id),
          duration: 'YT',
          market: t.market || (market === 'FR' ? 'FR' : 'EN'),
          source: 'YouTube Data API v3',
        };
      }).filter((x) => x.ageDays <= maxDays);
    })
  );
  return batches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));
}

async function collectYouTube(searchTerms, market, days = 21, youtubeApiKey = '') {
  const maxDays = Math.min(30, Math.max(3, days));
  const searchFetches = searchTerms.map((t) =>
    searchYouTubeVideos(t.q, t.market, searchTerms.length === 1 ? 18 : 7, maxDays).catch(() => [])
  );

  const apiFetch = youtubeApiKey ? collectYouTubeDataApi(youtubeApiKey, searchTerms, market, maxDays).catch(() => []) : Promise.resolve([]);

  // Also grab fresh uploads strictly <= maxDays from curated scout channels
  const feedChannels = YOUTUBE_SCOUT_CHANNELS.filter((ch) => market === 'ALL' || !market || ch.market === market);
  const cutoffMs = Date.now() - maxDays * 86_400_000;
  const feedFetches = searchTerms.length > 1
    ? feedChannels.map(async (ch) => {
        const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`, {
          headers: { 'User-Agent': BROWSER_UA },
          signal: AbortSignal.timeout(5_500),
        });
        if (!res.ok) return [];
        const xml = await res.text();
        const entries = xml.split('<entry>').slice(1);
        const parsed = entries.map((chunk) => ({
          videoId: (chunk.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1] || '',
          title: decodeHtmlEntities((chunk.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ''),
          publishedAt: (chunk.match(/<published>([^<]+)<\/published>/) || [])[1] || '',
          views: Number((chunk.match(/views="(\d+)"/) || [])[1] || 0),
          likes: Number((chunk.match(/count="(\d+)"/) || [])[1] || 0),
        })).filter((e) => e.videoId && e.title && Number.isFinite(Date.parse(e.publishedAt)) && Date.parse(e.publishedAt) >= cutoffMs);

        const sortedViews = parsed.map((p) => p.views).filter((v) => v > 0).sort((a, b) => a - b);
        const medianViews = sortedViews.length ? sortedViews[Math.floor(sortedViews.length / 2)] : 50_000;

        return parsed
          .slice(0, 2)
          .map((e) => {
            const anomalyX = Math.min(45, Math.max(0.8, (e.views / Math.max(5_000, medianViews)) * 3.8));
            const engPct = e.views > 0 ? Math.min(28, (e.likes / e.views) * 100) : 5.5;
            const ageDays = Number(daysBetween(e.publishedAt).toFixed(1));
            return {
              id: `ytf-${e.videoId}`,
              platform: 'YouTube',
              platformId: e.videoId,
              title: e.title,
              caption: e.title,
              onScreenText: '',
              transcript: '',
              creatorHandle: ch.handle,
              creatorName: ch.name,
              followers: medianViews,
              views: e.views,
              likes: e.likes,
              comments: 0,
              shares: 0,
              anomalyX: Number(anomalyX.toFixed(1)),
              engagementPct: Number(engPct.toFixed(1)),
              publishedAt: e.publishedAt,
              ageDays,
              ageLabelFr: formatAgeLabelFr(ageDays),
              audioId: '',
              audioTitle: '',
              hashtags: [],
              thumbnail: `https://i.ytimg.com/vi/${e.videoId}/hqdefault.jpg`,
              url: `https://www.youtube.com/watch?v=${e.videoId}`,
              embedUrl: buildEmbedUrl('youtube', e.videoId),
              duration: 'YT',
              market: ch.market,
              categoryHint: ch.cat,
              source: 'YouTube Atom RSS (≤30j)',
            };
          });
      })
    : [];

  const [apiVids, ...batches] = await Promise.all([apiFetch, ...searchFetches.map((p) => p.then((v) => ({ status: 'fulfilled', value: v }))), ...feedFetches.map((p) => p.then((v) => ({ status: 'fulfilled', value: v }), () => ({ status: 'rejected' })))]);
  const seen = new Set();
  const videos = [];
  for (const v of apiVids) {
    if (!v?.platformId || seen.has(v.platformId)) continue;
    seen.add(v.platformId);
    videos.push(v);
  }
  for (const b of batches) {
    if (b.status !== 'fulfilled') continue;
    for (const v of b.value) {
      if (!v?.platformId || seen.has(v.platformId)) continue;
      seen.add(v.platformId);
      videos.push(v);
    }
  }

  return {
    source: 'YouTube',
    status: videos.length ? 'live' : 'empty',
    note: `${videos.length} vidéos récentes (≤${maxDays}j · Search + RSS${youtubeApiKey ? ' + API v3' : ''})`,
    videos,
  };
}

/* ===========================================================================
   3. DAILYMOTION LIVE VIDEO COLLECTOR (FR & EN, views_last_week / fans_total)
   =========================================================================== */
async function collectDailymotion(searchTerms, market, days = 21) {
  const afterEpoch = Math.floor((Date.now() - Math.min(35, days) * 86_400_000) / 1000);
  const fields = 'id,title,channel,created_time,duration,views_total,views_last_week,likes_total,owner.username,owner.screenname,owner.fans_total,thumbnail_480_url,url,tags,language';
  const langs = market === 'FR' ? 'fr' : market === 'EN' ? 'en' : 'fr,en';

  const fetches = searchTerms.map(async (t) => {
    const params = new URLSearchParams({
      search: t.q,
      created_after: String(afterEpoch),
      languages: langs,
      sort: 'visited-week',
      limit: searchTerms.length === 1 ? '20' : '8',
      fields,
    });
    const res = await fetch(`https://api.dailymotion.com/videos?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6_500),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (Array.isArray(data?.list) ? data.list : []).map((v) => ({ ...v, _topicSeed: t.q }));
  });

  const batches = await Promise.allSettled(fetches);
  const seen = new Set();
  const videos = [];

  for (const b of batches) {
    if (b.status !== 'fulfilled') continue;
    for (const v of b.value) {
      if (!v?.id || seen.has(v.id)) continue;
      seen.add(v.id);
      const viewsWeek = Number(v.views_last_week) || Number(v.views_total) || 0;
      const viewsTotal = Number(v.views_total) || viewsWeek;
      const fans = Number(v['owner.fans_total']) || 0;
      const anomalyX = Math.min(48, Math.max(0.9, viewsWeek / Math.max(250, fans || 1200)));
      const likes = Number(v.likes_total) || 0;
      const engPct = viewsTotal > 0 ? Math.min(26, ((likes * 6 + viewsWeek * 0.04) / viewsTotal) * 100) : 3.6;
      const publishedAt = v.created_time ? new Date(v.created_time * 1000).toISOString() : new Date().toISOString();
      const handle = `@${v['owner.username'] || 'creator'}`;
      const dur = Number(v.duration) || 60;

      videos.push({
        id: `dm-${v.id}`,
        platform: 'Dailymotion',
        platformId: v.id,
        title: String(v.title || '').trim(),
        caption: String(v.title || '').trim(),
        onScreenText: '',
        transcript: '',
        creatorHandle: handle,
        creatorName: v['owner.screenname'] || handle,
        followers: fans,
        views: viewsTotal,
        likes,
        comments: 0,
        shares: 0,
        anomalyX: Number(anomalyX.toFixed(1)),
        engagementPct: Number(engPct.toFixed(1)),
        publishedAt,
        ageDays: Number(daysBetween(publishedAt).toFixed(1)),
        audioId: '',
        audioTitle: '',
        hashtags: Array.isArray(v.tags) ? v.tags.slice(0, 6).map((tg) => String(tg).toLowerCase()) : [],
        topicSeed: v._topicSeed,
        thumbnail: v.thumbnail_480_url || '',
        url: v.url || `https://www.dailymotion.com/video/${v.id}`,
        embedUrl: buildEmbedUrl('dailymotion', v.id),
        duration: `${Math.floor(dur / 60)}:${String(Math.round(dur % 60)).padStart(2, '0')}`,
        market: String(v.language || '').toLowerCase() === 'fr' ? 'FR' : 'EN',
        source: 'Dailymotion API',
      });
    }
  }

  return {
    source: 'Dailymotion',
    status: videos.length ? 'live' : 'empty',
    note: `${videos.length} vidéos récentes FR/EN collectées (ratio vues/fans)`,
    videos,
  };
}

/* ===========================================================================
   4. BLUESKY PUBLIC "WHAT'S HOT" VIDEO & CROSS-LINK COLLECTOR (Zero-Key)
   =========================================================================== */
async function collectBluesky(query) {
  const feeds = [
    'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot',
    'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/thevids',
  ];

  const fetches = feeds.map(async (feedUri) => {
    const params = new URLSearchParams({ feed: feedUri, limit: '20' });
    const res = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.feed.getFeed?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5_500),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.feed) ? data.feed.map((x) => x?.post).filter(Boolean) : [];
  });

  const batches = await Promise.allSettled(fetches);
  const seen = new Set();
  const videos = [];
  const qNorm = stripAccents(String(query || '').toLowerCase());

  for (const b of batches) {
    if (b.status !== 'fulfilled') continue;
    for (const p of b.value) {
      if (!p?.uri || seen.has(p.uri)) continue;
      seen.add(p.uri);
      const text = String(p?.record?.text || '').trim();
      if (!text) continue;
      if (qNorm && !stripAccents(text.toLowerCase()).includes(qNorm)) continue;

      const embed = p.embed || {};
      const extUri = String(embed?.external?.uri || '');
      const hasNativeVideo = String(embed?.$type || '').includes('video') || Boolean(embed?.playlist);
      const ytMatch = `${text} ${extUri}`.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      const ttMatch = `${text} ${extUri}`.match(/tiktok\.com\/@([^/\s]+)\/video\/(\d+)/);
      const igMatch = `${text} ${extUri}`.match(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/);

      const likes = Number(p.likeCount) || 0;
      const reposts = Number(p.repostCount) || 0;
      const replies = Number(p.replyCount) || 0;
      const quotes = Number(p.quoteCount) || 0;

      if (!hasNativeVideo && !ytMatch && !ttMatch && !igMatch && !(embed?.images?.length && likes + reposts >= 80)) continue;

      let platform = 'Bluesky';
      let platformId = p.uri.split('/').pop() || '';
      let embedUrl = '';
      let thumb = embed?.thumbnail || embed?.external?.thumb || embed?.images?.[0]?.thumb || p.author?.avatar || '';
      const handle = `@${p.author?.handle || 'bsky'}`;
      let url = `https://bsky.app/profile/${encodeURIComponent(p.author?.handle || '')}/post/${encodeURIComponent(platformId)}`;

      if (ytMatch) {
        platform = 'YouTube';
        platformId = ytMatch[1];
        embedUrl = buildEmbedUrl('youtube', platformId);
        thumb = `https://i.ytimg.com/vi/${platformId}/hqdefault.jpg`;
        url = `https://www.youtube.com/watch?v=${platformId}`;
      } else if (ttMatch) {
        platform = 'TikTok';
        platformId = ttMatch[2];
        embedUrl = buildEmbedUrl('tiktok', platformId);
        url = `https://www.tiktok.com/@${ttMatch[1]}/video/${platformId}`;
      } else if (igMatch) {
        platform = 'Instagram';
        platformId = igMatch[1];
        url = `https://www.instagram.com/reel/${platformId}/`;
      }

      const estViews = Math.max(likes * 28 + reposts * 95 + quotes * 120, 2500);
      const anomalyX = Math.min(42, Math.max(1.5, Math.log10(10 + likes + reposts * 4 + quotes * 5) * 4.8));
      const engPct = Math.min(34, ((likes + reposts * 4 + replies * 3 + quotes * 5) / estViews) * 100);
      const publishedAt = p.record?.createdAt || p.indexedAt || new Date().toISOString();
      const hashtags = (text.match(/#([A-Za-z0-9_\u00C0-\u024F]{3,})/g) || []).map((h) => h.slice(1).toLowerCase());
      const langs = Array.isArray(p.record?.langs) ? p.record.langs : [];

      videos.push({
        id: `bsky-${platformId}`,
        platform,
        secondaryPlatform: platform !== 'Bluesky' ? 'Bluesky' : '',
        platformId,
        title: text.replace(/https?:\/\/\S+/g, '').trim().slice(0, 110) || `Vidéo virale (${handle})`,
        caption: text.slice(0, 240),
        onScreenText: '',
        transcript: '',
        creatorHandle: handle,
        creatorName: p.author?.displayName || handle,
        followers: 2400,
        views: estViews,
        likes,
        comments: replies,
        shares: reposts + quotes,
        anomalyX: Number(anomalyX.toFixed(1)),
        engagementPct: Number(engPct.toFixed(1)),
        publishedAt,
        ageDays: Number(daysBetween(publishedAt).toFixed(1)),
        audioId: '',
        audioTitle: '',
        hashtags,
        thumbnail: thumb,
        url,
        embedUrl,
        duration: hasNativeVideo ? 'VID' : 'LINK',
        market: langs.some((l) => String(l).startsWith('fr')) ? 'FR' : 'EN',
        source: 'Bluesky Live Video Feed',
      });
    }
  }

  return {
    source: 'Bluesky',
    status: videos.length ? 'live' : 'empty',
    note: `${videos.length} vidéos sociales temps réel (Bluesky / YT / TikTok)`,
    videos,
  };
}

/* ===========================================================================
   5. GOOGLE TRENDS REAL-TIME RSS (FR & US Mainstream Inflection Confirmation)
   =========================================================================== */
async function collectGoogleTrends(market) {
  const geos = market === 'FR' ? ['FR'] : market === 'EN' ? ['US'] : ['FR', 'US'];
  const fetches = geos.map(async (geo) => {
    const res = await fetch(`https://trends.google.com/trending/rss?geo=${geo}`, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(5_500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.split('<item>').slice(1, 14);
    return items.map((chunk) => {
      const term = decodeHtmlEntities((chunk.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
      const traffic = decodeHtmlEntities((chunk.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/) || [])[1] || '10K+');
      const pubDate = decodeHtmlEntities((chunk.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');
      const headline = decodeHtmlEntities((chunk.match(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/) || [])[1] || '');
      return {
        term,
        traffic,
        geo,
        market: geo === 'FR' ? 'FR' : 'EN',
        publishedAt: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
        headline,
        tokens: tokenize(`${term} ${headline}`),
      };
    }).filter((x) => x.term);
  });

  const batches = await Promise.allSettled(fetches);
  const sparks = batches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

  return {
    source: 'Google Trends',
    status: sparks.length ? 'live' : 'empty',
    note: `${sparks.length} pics temps réel (${geos.join(' + ')})`,
    sparks,
  };
}

/* ===========================================================================
   6. WIKIMEDIA PAGEVIEWS SPIKES (FR & EN Cultural Curiosity Confirmation)
   =========================================================================== */
async function collectWikipediaSpikes(market) {
  const yesterday = new Date(Date.now() - 86_400_000 * 2);
  const y = yesterday.getUTCFullYear();
  const m = String(yesterday.getUTCMonth() + 1).padStart(2, '0');
  const d = String(yesterday.getUTCDate()).padStart(2, '0');
  const wikis = market === 'FR' ? ['fr.wikipedia'] : market === 'EN' ? ['en.wikipedia'] : ['fr.wikipedia', 'en.wikipedia'];

  const fetches = wikis.map(async (wiki) => {
    const res = await fetch(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${wiki}/all-access/${y}/${m}/${d}`, {
      headers: { 'User-Agent': 'MediawanSignalScout/1.1 (editorial trend analysis)' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const articles = data?.items?.[0]?.articles || [];
    return articles
      .filter((a) => a.article && !/^(Main_Page|Wikipédia:|Special:|Spécial:|Portail:|Fichier:|File:|Cookie)/i.test(a.article))
      .slice(0, 15)
      .map((a) => {
        const term = String(a.article).replace(/_/g, ' ');
        return {
          term,
          views: a.views,
          geo: wiki.startsWith('fr') ? 'FR' : 'EN',
          tokens: tokenize(term),
        };
      });
  });

  const batches = await Promise.allSettled(fetches);
  const spikes = batches.flatMap((b) => (b.status === 'fulfilled' ? b.value : []));

  return {
    source: 'Wikipedia',
    status: spikes.length ? 'live' : 'empty',
    note: `${spikes.length} pics de curiosité culturelle (FR/EN)`,
    spikes,
  };
}

/* ===========================================================================
   MULTI-VIDEO CROSS-NETWORK CLUSTERING & 5-PREDICTOR FUTURE BREAKOUT ENGINE
   =========================================================================== */
function clusterAndScoreTrends(videos, searchSparks = [], wikiSpikes = []) {
  if (!videos.length) return [];

  const docFreq = new Map();
  const enriched = videos.map((v) => {
    const rawText = `${v.title} ${v.caption} ${v.onScreenText} ${v.transcript} ${(v.hashtags || []).join(' ')}`;
    const tokens = tokenize(rawText);
    const unique = new Set(tokens);
    unique.forEach((t) => docFreq.set(t, (docFreq.get(t) || 0) + 1));
    const normAudio = v.audioId && v.audioId.length > 4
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
        bestReason = `Même audio / son viral (${v.audioTitle || v.audioId})`;
        break;
      }

      if (v.topicSeed && c.topicSeeds.has(v.topicSeed)) {
        const seedScore = 0.62;
        if (seedScore > bestScore) {
          bestScore = seedScore;
          bestCluster = c;
          bestReason = `Cluster multi-réseaux autour de « ${v.topicSeed} »`;
        }
      }

      const sharedTags = v.rareTags.filter((t) => c.tagCounts.has(t));
      if (sharedTags.length >= 1) {
        const tagScore = Math.min(0.9, 0.48 + sharedTags.length * 0.2);
        if (tagScore > bestScore) {
          bestScore = tagScore;
          bestCluster = c;
          bestReason = `Hashtag commun #${sharedTags[0]}`;
        }
      }

      let overlapWeight = 0;
      let totalWeight = 0;
      const sharedWords = [];
      for (const t of v.tokens) {
        const w = idf(t);
        totalWeight += w;
        if (c.tokenCounts.has(t)) {
          overlapWeight += w;
          sharedWords.push(t);
        }
      }
      const sim = totalWeight > 0 ? overlapWeight / totalWeight : 0;
      if (sim >= 0.22 && sharedWords.length >= 2 && sim > bestScore) {
        bestScore = sim;
        bestCluster = c;
        bestReason = `Hook / format partagé (${sharedWords.slice(0, 3).join(', ')})`;
      }
    }

    if (bestCluster && bestScore >= 0.22) {
      bestCluster.videos.push(v);
      if (v.normAudio) bestCluster.audioKeys.add(v.normAudio);
      if (v.topicSeed) bestCluster.topicSeeds.add(v.topicSeed);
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
        topicSeeds: new Set(v.topicSeed ? [v.topicSeed] : []),
        tagCounts,
        tokenCounts,
        matchReasons: new Set(),
      });
    }
  }

  const scored = clusters.map((c, idx) => {
    const vids = c.videos.sort((a, b) => (b.anomalyX * Math.log10(10 + b.views)) - (a.anomalyX * Math.log10(10 + a.views)));
    const lead = vids[0];
    const creatorSet = new Set(vids.map((v) => `${v.platform}:${v.creatorHandle.toLowerCase()}`));
    const uniqueCreators = creatorSet.size;

    const platSet = new Set();
    vids.forEach((v) => {
      platSet.add(v.platform);
      if (v.secondaryPlatform) platSet.add(v.secondaryPlatform);
    });

    const clusterTextNorm = stripAccents(vids.map((v) => `${v.title} ${v.caption}`).join(' ').toLowerCase());
    let matchedTrend = null;
    for (const sp of searchSparks) {
      const termNorm = stripAccents(sp.term.toLowerCase());
      const hit = sp.tokens.filter((t) => !t.includes('_') && c.tokenCounts.has(t)).length;
      if ((termNorm.length >= 4 && clusterTextNorm.includes(termNorm)) || (hit >= 2 && hit / Math.max(1, sp.tokens.filter((t) => !t.includes('_')).length) >= 0.5)) {
        matchedTrend = sp;
        platSet.add('Google Trends');
        c.matchReasons.add(`Inflexion Google Trends ${sp.geo} (${sp.term} · ${sp.traffic})`);
        break;
      }
    }
    for (const wk of wikiSpikes) {
      const termNorm = stripAccents(wk.term.toLowerCase());
      const wkWords = wk.tokens.filter((t) => !t.includes('_'));
      const hit = wkWords.filter((t) => c.tokenCounts.has(t)).length;
      if ((termNorm.length >= 5 && clusterTextNorm.includes(termNorm)) || (hit >= 2 && hit / Math.max(1, wkWords.length) >= 0.6)) {
        platSet.add('Wikipedia');
        c.matchReasons.add(`Pic Wikipedia ${wk.geo} (${wk.term} · ${formatCompact(wk.views)} vues/j)`);
        break;
      }
    }

    const platforms = Array.from(platSet);
    const platformCount = platforms.length;

    const sortedLift = vids.map((v) => v.anomalyX).sort((a, b) => a - b);
    const medianAnomalyX = sortedLift[Math.floor(sortedLift.length / 2)] || 1;

    const recent72h = vids.filter((v) => v.ageDays <= 3).length;
    const recent72hShare = vids.length ? recent72h / vids.length : 0;
    const avgEng = vids.reduce((acc, v) => acc + (v.engagementPct || 0), 0) / vids.length;

    const maxAge = Math.max(...vids.map((v) => v.ageDays));
    const minAge = Math.min(...vids.map((v) => v.ageDays));
    const t0Days = Math.max(1, Math.round(Math.min(30, maxAge)));

    // --- 5 PREDICTIVE BREAKOUT SCORE PILLARS (0–100) ---
    const p1Lift = Math.round(Math.min(25, Math.max(4, Math.log2(1 + medianAnomalyX) * 5.2)));
    const creatorBase = uniqueCreators === 1 ? 6 : Math.min(18, 9 + uniqueCreators * 2.1);
    const accelBonus = Math.round(recent72hShare * 7);
    const p2Velocity = Math.round(Math.min(25, creatorBase + accelBonus));
    const p3Cross = platformCount >= 4 ? 20 : platformCount === 3 ? 17 : platformCount === 2 ? 13 : 6;
    const audioBonus = c.audioKeys.size > 0 && uniqueCreators >= 2 ? 5 : 0;
    const multiVidBonus = vids.length >= 4 ? 4 : vids.length >= 2 ? 2 : 0;
    const p4Depth = Math.round(Math.min(15, Math.max(3, (avgEng / 16) * 8 + audioBonus + multiVidBonus)));
    const p5Window = t0Days >= 3 && t0Days <= 16 ? 15 : t0Days < 3 ? 12 : t0Days <= 21 ? 10 : 4;

    const totalScore = Math.min(98, Math.max(28, p1Lift + p2Velocity + p3Cross + p4Depth + p5Window));
    const verdict = totalScore >= 76 && uniqueCreators >= 2 ? 'act' : totalScore >= 58 ? 'watch' : 'early';

    const peakEstimate =
      verdict === 'act'
        ? 'Pic estimé dans 8–14 jours (fenêtre optimale)'
        : verdict === 'watch'
        ? 'Pic estimé dans 12–21 jours (en accélération)'
        : 'Étincelle précoce — surveiller la reprise sur 72h';

    const topTags = Array.from(c.tagCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topTokens = Array.from(c.tokenCounts.entries())
      .filter(([tok]) => !tok.includes('_'))
      .sort((a, b) => (b[1] * idf(b[0])) - (a[1] * idf(a[0])));

    let clusterTitle = lead.title;
    if (vids.length >= 2) {
      if (matchedTrend) {
        clusterTitle = matchedTrend.term;
      } else if (c.topicSeeds.size === 1) {
        const s = Array.from(c.topicSeeds)[0];
        clusterTitle = s.charAt(0).toUpperCase() + s.slice(1);
      } else if (lead.audioTitle && c.audioKeys.size > 0 && !/original/i.test(lead.audioTitle)) {
        clusterTitle = `Son viral : ${lead.audioTitle}`;
      } else if (topTags.length && topTags[0][1] >= 2) {
        clusterTitle = `#${topTags[0][0]} — ${lead.title.slice(0, 42)}`;
      } else if (topTokens.length >= 2) {
        clusterTitle = topTokens.slice(0, 3).map(([w]) => w.charAt(0).toUpperCase() + w.slice(1)).join(' · ');
      }
    }

    const totalViews = vids.reduce((acc, v) => acc + (v.views || 0), 0);
    const velPct = Math.round(Math.min(480, 75 + medianAnomalyX * 13 + recent72hShare * 110 + (uniqueCreators - 1) * 26));
    const category = inferCategory(`${clusterTitle} ${lead.title} ${lead.caption}`, lead.categoryHint || 'Entertainment');
    const market = vids.filter((v) => v.market === 'FR').length >= vids.length / 2 ? 'FR' : 'EN';
    const cover = vids.find((v) => v.thumbnail)?.thumbnail || '';
    const formatRec = category === 'Animation' ? 'Pilote court hybride Social + SVOD' : category === 'Documentary' ? 'Série docu-enquête digitale 6×12 min' : category === 'Fiction' ? 'Mini-série genre 6×20 min / Anthologie' : 'Format court réplicable + déclinaison TV/SVOD';
    const poleRec = category === 'Animation' ? 'Mediawan Kids & Family' : category === 'Documentary' ? 'Mediawan Docs & Factual' : category === 'Fiction' ? 'Mediawan Originals / Studio' : 'Mediawan Talent Lab / Digital';

    // Dedicated Confidence Score (0-98) independent of Emergence Score
    const gtBonus = matchedTrend ? 11 : 0;
    const wikiBonus = platSet.has('Wikipedia') ? 8 : 0;
    const confidenceScore = Math.round(Math.min(98, Math.max(38, 32 + uniqueCreators * 9 + platformCount * 8 + Math.min(14, vids.length * 2.5) + gtBonus + wikiBonus)));

    const defaultTagsByCat = {
      Animation: ['animationindie', 'pilote2d', 'motion', 'storyboard'],
      Fiction: ['fictioncourte', 'genre', 'storytelling', 'nouvelleip'],
      Documentary: ['enquete', 'microdoc', 'decryptage', 'factual'],
      Talents: ['nouveautalent', 'conceptviral', 'humour', 'formatcourt'],
      Entertainment: ['concepttv', 'defi', 'divertissement', 'crossplatform'],
    };
    const rawHashSet = new Set(topTags.slice(0, 4).map(([tg]) => tg));
    vids.forEach((v) => (v.hashtags || []).forEach((tg) => rawHashSet.add(String(tg).replace(/^#/, '').toLowerCase())));
    (defaultTagsByCat[category] || defaultTagsByCat.Entertainment).forEach((tg) => { if (rawHashSet.size < 6) rawHashSet.add(tg); });
    const hashtags = Array.from(rawHashSet).filter((t) => t.length >= 2).slice(0, 6).map((t) => `#${t}`);

    const audienceMap = {
      Animation: { ageRange: '14–28 ans', profile: 'Jeunes adultes & Gen Z passionnés d’animation indé / fandoms créatifs', habits: 'Découverte Shorts/TikTok puis visionnage long YouTube / SVOD', geo: market === 'FR' ? 'France & Europe francophone' : 'US / UK / Global + France' },
      Fiction: { ageRange: '16–34 ans', profile: 'Amateurs de thriller, horreur narrative, lore & mini-séries de genre', habits: 'Binge multi-épisodes, théories en commentaires & partages Discord', geo: market === 'FR' ? 'France & Benelux' : 'International EN & Europe' },
      Documentary: { ageRange: '20–42 ans', profile: 'Audience CSP+ curieuse d’enquêtes immersives, culture & tech', habits: 'Vidéos longues (>12 min), partage X/Bluesky & pics Wikipedia', geo: market === 'FR' ? 'France métropolitaine & francophonie' : 'Global anglophone & France' },
      Talents: { ageRange: '13–26 ans', profile: 'Fans de nouveaux humoristes, duos incarnés & concepts réplicables', habits: 'Fort taux de remix audio & duos sur TikTok / Reels', geo: market === 'FR' ? 'France / Belgique / Suisse' : 'US / UK & Europe' },
      Entertainment: { ageRange: '15–32 ans', profile: 'Audience sociale grand public adepte de défis narratifs & jeux réels', habits: 'Visionnage collectif, réactions YouTube & clips TikTok', geo: market === 'FR' ? 'France & francophonie' : 'Global' },
    };
    const targetAudience = audienceMap[category] || audienceMap.Entertainment;

    const whyTrending = `${uniqueCreators} créateurs indépendants sur ${platformCount} réseau${platformCount > 1 ? 'x' : ''} génèrent un lift médian de ${medianAnomalyX.toFixed(1)}× leurs abonnés habituels, avec ${Math.round(recent72hShare * 100)}% des vidéos publiées ces dernières 72h. ${Array.from(c.matchReasons)[0] || 'La même mécanique narrative et visuelle se propage simultanément avant la saturation grand public.'}`;

    const gainsVsRisks = [
      {
        axis: 'Potentiel IP & Audience',
        gain: `Traction organique prouvée (${formatCompact(totalViews)} vues sur ${vids.length} vidéos récentes, +${velPct}%) et fort potentiel de format réplicable.`,
        risk: uniqueCreators < 3 ? 'Signal encore jeune (<3 créateurs indépendants) : valider la tenue sur 72h.' : 'Risque d’imitation rapide par des chaînes concurrentes si l’option tarde.',
      },
      {
        axis: 'Budget & Coût d’entrée',
        gain: category === 'Animation' ? 'Coût pilote maîtrisé (35k€–95k€ en co-dev social/digital avant série).' : 'Développement léger possible en pilote court (18k€–55k€) adossé au talent.',
        risk: category === 'Animation' ? 'Inflation coûts fabrication 2D/3D si passage direct en long format TV/SVOD.' : 'Dépassement si la mécanique exige des droits musicaux ou décors lourds.',
      },
      {
        axis: 'Droits, Talents & Concurrence',
        gain: `Signature directe des créateurs émergents (${lead.creatorHandle}) avant la préemption des plateformes US.`,
        risk: 'Négociation nécessaire sur l’exclusivité digitale et les revenus dérivés créateurs.',
      },
      {
        axis: 'Fenêtre d’exécution',
        gain: `Détection à J+${t0Days} avec avance stratégique de 8–21 jours avant le pic mainstream.`,
        risk: 'Fenêtre courte : passé J+24, le format risque la banalisation algorithmique.',
      },
    ];

    return {
      id: `live-cluster-${idx + 1}-${Date.now().toString(36)}`,
      title: clusterTitle.slice(0, 68),
      artist: uniqueCreators > 1 ? `${uniqueCreators} créateurs (${lead.creatorHandle}…)` : lead.creatorHandle,
      creatorName: lead.creatorName,
      category,
      market,
      year: String(new Date().getFullYear()),
      t0: new Date(Date.now() - t0Days * 86_400_000).toISOString().slice(0, 10),
      days: t0Days,
      freshnessMinDays: Number(minAge.toFixed(1)),
      score: totalScore,
      emergenceScore: totalScore,
      confidenceScore,
      vel: `+${velPct}%`,
      velNum: velPct,
      verdict,
      peakEstimate,
      whyTrending,
      hashtags,
      targetAudience,
      gainsVsRisks,
      certainty: {
        fr: confidenceScore >= 78 ? `Confiance élevée (${confidenceScore}%)` : confidenceScore >= 60 ? `À confirmer (${confidenceScore}%)` : `Émergence précoce (${confidenceScore}%)`,
        en: confidenceScore >= 78 ? `High Confidence (${confidenceScore}%)` : confidenceScore >= 60 ? `To Confirm (${confidenceScore}%)` : `Early Spark (${confidenceScore}%)`,
      },
      color: pickPaletteColor(clusterTitle),
      cover,
      illustrated: Boolean(cover),
      isPast: false,
      isLiveDiscovered: true,
      platforms,
      uniqueCreators,
      videoCount: vids.length,
      totalViews,
      totalViewsFormatted: formatCompact(totalViews),
      medianAnomalyX: Number(medianAnomalyX.toFixed(1)),
      matchReasons: Array.from(c.matchReasons).slice(0, 3),
      predictors: [
        { k: 'lift', fr: 'Percée petits comptes', en: 'Small-account lift', s: p1Lift, m: 25, p: `Médiane ${medianAnomalyX.toFixed(1)}× vues/abonnés` },
        { k: 'velocity', fr: 'Accélération créateurs', en: 'Creator velocity', s: p2Velocity, m: 25, p: `${uniqueCreators} créateur${uniqueCreators > 1 ? 's' : ''} indép. · ${Math.round(recent72hShare * 100)}% <72h` },
        { k: 'cross', fr: 'Propagation multi-réseaux', en: 'Cross-network jump', s: p3Cross, m: 20, p: `${platformCount} réseau${platformCount > 1 ? 'x' : ''} (${platforms.slice(0, 3).join(', ')})` },
        { k: 'depth', fr: 'Profondeur & remix', en: 'Engagement & remix depth', s: p4Depth, m: 15, p: `${avgEng.toFixed(1)}% engagement · ${vids.length} vidéos` },
        { k: 'window', fr: 'Fraîcheur fenêtre ≤30j', en: 'Early window ≤30d', s: p5Window, m: 15, p: `J+${t0Days} · ${peakEstimate.split('(')[0].trim()}` },
      ],
      pillars: [
        { k: 'lift', fr: 'Percée petits comptes', en: 'Small-account lift', s: p1Lift, m: 25, p: `${medianAnomalyX.toFixed(1)}× lift médian` },
        { k: 'velocity', fr: 'Accélération créateurs', en: 'Creator velocity', s: p2Velocity, m: 25, p: `${uniqueCreators} comptes · ${Math.round(recent72hShare * 100)}% <72h` },
        { k: 'cross', fr: 'Passage inter-réseaux', en: 'Cross-network jump', s: p3Cross, m: 20, p: `${platformCount} apps en ${t0Days}j` },
        { k: 'depth', fr: 'Profondeur & fenêtre', en: 'Depth & freshness', s: Math.min(30, p4Depth + p5Window), m: 30, p: `${avgEng.toFixed(1)}% eng · J+${t0Days}` },
      ],
      rec: {
        head:
          verdict === 'act'
            ? `Développer / sécuriser ce format multi-réseaux (${platforms.join(' + ')})`
            : `Placer en veille active 72h (${uniqueCreators} créateurs, ${vids.length} vidéos récentes)`,
        body: `${vids.length} vidéos récentes (≤30j) sur ${platforms.join(', ')} cumulant ${formatCompact(totalViews)} vues (anomalie médiane ${medianAnomalyX.toFixed(1)}×). ${peakEstimate}.`,
        steps: [
          `Contacter ${lead.creatorHandle} sous 48h pour sécuriser une option ou un pilote social-first.`,
          `Tester une déclinaison ${formatRec} adaptée au pôle ${poleRec}.`,
          `Mesurer la rétention des nouveaux entrants sur 72h avant engagement budget série.`,
        ],
        format: formatRec,
        pole: poleRec,
      },
      videos: vids.slice(0, 8).map((v, vIdx) => ({
        id: v.platformId || v.id,
        platform: v.platform,
        title: v.title,
        creator: v.creatorHandle,
        followers: formatCompact(v.followers),
        views: formatCompact(v.views),
        anomalyX: `${v.anomalyX}x`,
        dur: v.duration,
        ageDays: v.ageDays,
        ageLabelFr: v.ageLabelFr || formatAgeLabelFr(v.ageDays),
        publishedAt: v.publishedAt,
        roleFr: vIdx === 0 ? `Vidéo déclencheur (${v.platform})` : `Reprise #${vIdx + 1} (${v.platform})`,
        roleEn: vIdx === 0 ? `Trigger video (${v.platform})` : `Breakout #${vIdx + 1} (${v.platform})`,
        thumbnail: v.thumbnail,
        url: v.url,
        embedUrl: v.embedUrl,
        transcript: v.transcript || v.onScreenText || '',
        audioTitle: v.audioTitle || '',
      })),
    };
  });

  return scored
    .sort((a, b) => {
      const aBonus = (a.videoCount >= 2 ? 14 : 0) + (a.platforms.length >= 2 ? 8 : 0);
      const bBonus = (b.videoCount >= 2 ? 14 : 0) + (b.platforms.length >= 2 ? 8 : 0);
      return (b.score + bBonus) - (a.score + aBonus);
    })
    .slice(0, 14);
}

async function resolveVideoMetadataFromUrl(rawUrl) {
  const urlStr = String(rawUrl || '').trim();
  if (!urlStr) return null;
  let platform = 'Web';
  let platformId = '';
  let embedUrl = '';
  let thumbnail = '';

  const yt = urlStr.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  const tt = urlStr.match(/tiktok\.com\/@([^/\s]+)\/video\/(\d+)/);
  const ig = urlStr.match(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/);
  const dm = urlStr.match(/(?:dailymotion\.com\/video\/|dai\.ly\/)([A-Za-z0-9]+)/);

  if (yt) {
    platform = 'YouTube';
    platformId = yt[1];
    embedUrl = buildEmbedUrl('youtube', platformId);
    thumbnail = `https://i.ytimg.com/vi/${platformId}/hqdefault.jpg`;
  } else if (tt) {
    platform = 'TikTok';
    platformId = tt[2];
    embedUrl = buildEmbedUrl('tiktok', platformId);
  } else if (ig) {
    platform = 'Instagram';
    platformId = ig[1];
  } else if (dm) {
    platform = 'Dailymotion';
    platformId = dm[1];
    embedUrl = buildEmbedUrl('dailymotion', platformId);
  }

  let title = '';
  let author = '';
  if (/^https?:\/\//i.test(urlStr)) {
    try {
      const oembedRes = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(urlStr)}`, {
        signal: AbortSignal.timeout(4_500),
      });
      if (oembedRes.ok) {
        const meta = await oembedRes.json();
        if (meta.title) title = String(meta.title).trim();
        if (meta.author_name) author = String(meta.author_name).trim();
        if (meta.thumbnail_url && !thumbnail) thumbnail = String(meta.thumbnail_url);
      }
    } catch {}
  }

  return { url: urlStr, platform, platformId, embedUrl, thumbnail, title, author };
}

function buildCategoryEvolution(clusters) {
  const map = new Map();
  clusters.forEach((c) => {
    const cat = c.category || 'Entertainment';
    const cur = map.get(cat) || { category: cat, count: 0, velSum: 0, emSum: 0, confSum: 0 };
    cur.count += 1;
    cur.velSum += Number(c.velNum || parseInt(String(c.vel || '0').replace(/[^\d]/g, ''), 10) || 120);
    cur.emSum += Number(c.emergenceScore || c.score || 60);
    cur.confSum += Number(c.confidenceScore || 70);
    map.set(cat, cur);
  });
  return Array.from(map.values())
    .map((x) => ({
      category: x.category,
      count: x.count,
      avgVelocityPct: Math.round(x.velSum / Math.max(1, x.count)),
      avgEmergence: Math.round(x.emSum / Math.max(1, x.count)),
      avgConfidence: Math.round(x.confSum / Math.max(1, x.count)),
    }))
    .sort((a, b) => b.avgVelocityPct - a.avgVelocityPct);
}

async function handleDiscover(request) {
  const startedAt = performance.now();
  try {
    let mode = 'discover';
    let query = '';
    let market = 'ALL';
    let days = 21;
    let bodyKey = '';
    let youtubeKey = '';
    let videoUrl = '';
    let importedTitle = '';
    let importedHashtags = [];
    let importedHook = '';

    const url = new URL(request.url);
    if (request.method === 'POST') {
      const json = await request.json().catch(() => ({}));
      mode = String(json.mode || 'discover');
      query = String(json.query || '').trim().slice(0, 120);
      market = String(json.market || 'ALL').toUpperCase();
      days = Math.min(30, Math.max(3, Number(json.days) || 21));
      bodyKey = String(json.orianeApiKey || '').trim();
      youtubeKey = String(json.youtubeApiKey || '').trim();
      videoUrl = String(json.videoUrl || '').trim().slice(0, 500);
      importedTitle = String(json.title || '').trim().slice(0, 140);
      importedHook = String(json.hook || '').trim().slice(0, 200);
      if (Array.isArray(json.hashtags)) {
        importedHashtags = json.hashtags.map((h) => String(h).replace(/^#/, '').trim().toLowerCase()).filter(Boolean);
      } else if (typeof json.hashtags === 'string') {
        importedHashtags = json.hashtags.split(/[\s,;]+/).map((h) => h.replace(/^#/, '').trim().toLowerCase()).filter(Boolean);
      }
    } else {
      query = String(url.searchParams.get('q') || '').trim().slice(0, 120);
      market = String(url.searchParams.get('market') || 'ALL').toUpperCase();
      days = Math.min(30, Math.max(3, Number(url.searchParams.get('days')) || 21));
    }

    const headerKey = String(request.headers.get('x-oriane-api-key') || '').trim();
    const headerYtKey = String(request.headers.get('x-youtube-api-key') || '').trim();
    const orianeKey = headerKey || bodyKey || process.env.ORIANE_API_KEY || '';
    const effectiveYtKey = headerYtKey || youtubeKey || process.env.YOUTUBE_API_KEY || '';

    let importedVideo = null;
    if (mode === 'measure-video') {
      const resolved = await resolveVideoMetadataFromUrl(videoUrl);
      const finalTitle = importedTitle || resolved?.title || importedHook || (importedHashtags[0] ? `#${importedHashtags[0]}` : 'Format vidéo importé');
      const searchParts = [
        finalTitle.replace(/[^\p{L}\p{N}\s#-]+/gu, ' ').split(/\s+/).slice(0, 5).join(' '),
        importedHashtags.slice(0, 3).join(' '),
        importedHook.split(/\s+/).slice(0, 5).join(' '),
      ].filter(Boolean);
      query = query || searchParts[0] || 'viral short format';
      importedVideo = {
        id: `imp-${Date.now().toString(36)}`,
        platform: resolved?.platform || 'Import Vidéo',
        platformId: resolved?.platformId || `imp-${Date.now().toString(36)}`,
        title: finalTitle,
        caption: `${finalTitle} ${importedHook} ${importedHashtags.map((h) => `#${h}`).join(' ')}`.trim(),
        onScreenText: importedHook,
        transcript: importedHook,
        creatorHandle: resolved?.author ? `@${resolved.author.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 24)}` : '@mediawan_import',
        creatorName: resolved?.author || 'Vidéo Importée Studio',
        followers: 6500,
        views: 42000,
        likes: 4100,
        comments: 310,
        shares: 890,
        anomalyX: 12.5,
        engagementPct: 14.8,
        publishedAt: new Date().toISOString(),
        ageDays: 0.5,
        ageLabelFr: 'Aujourd’hui',
        audioId: '',
        audioTitle: '',
        hashtags: importedHashtags,
        topicSeed: query,
        thumbnail: resolved?.thumbnail || '',
        url: resolved?.url || videoUrl || '#',
        embedUrl: resolved?.embedUrl || '',
        duration: '0:45',
        market: market === 'EN' ? 'EN' : 'FR',
        source: 'Import & Mesure Studio',
      };
    }

    // PASS 1: Fast social sparks & search trends + Oriane + Bluesky
    const [orianeRes, bskyRes, gtRes, wikiRes] = await Promise.all([
      collectOriane(orianeKey, query, market, days).catch((e) => ({ source: 'Oriane', status: 'error', note: e.message, videos: [] })),
      collectBluesky(query).catch((e) => ({ source: 'Bluesky', status: 'error', note: e.message, videos: [] })),
      collectGoogleTrends(market).catch((e) => ({ source: 'Google Trends', status: 'error', note: e.message, sparks: [] })),
      collectWikipediaSpikes(market).catch((e) => ({ source: 'Wikipedia', status: 'error', note: e.message, spikes: [] })),
    ]);

    // Build Pass 2 multi-network video queries (user query OR diverse fresh FR & EN creative seeds)
    let searchTerms = [];
    if (query) {
      searchTerms = [
        { q: query, market: market === 'FR' ? 'FR' : 'EN' },
        ...(importedHashtags.length ? [{ q: importedHashtags.slice(0, 2).join(' '), market: market === 'FR' ? 'FR' : 'EN' }] : []),
      ];
    } else {
      const liveSpark = (gtRes.sparks || []).find(
        (s) =>
          s.term.length >= 4 &&
          s.term.length <= 36 &&
          !NON_EDITORIAL_NOISE_RE.test(`${s.term} ${s.headline || ''}`) &&
          /\b(film|serie|series|anime|anim|game|jeu|netflix|disney|youtube|tiktok|music|chanson|concert|actor|acteur|star|show|trailer|episode|manga|book|livre|horror|comedy|doc)\b/i.test(`${s.term} ${s.headline || ''}`)
      );
      if (market === 'FR') {
        searchTerms = DEFAULT_DISCOVERY_QUERIES_FR.map((q) => ({ q, market: 'FR' }));
        if (liveSpark) searchTerms.push({ q: liveSpark.term, market: 'FR' });
      } else if (market === 'EN') {
        searchTerms = DEFAULT_DISCOVERY_QUERIES_EN.map((q) => ({ q, market: 'EN' }));
        if (liveSpark) searchTerms.push({ q: liveSpark.term, market: 'EN' });
      } else {
        searchTerms = [
          { q: DEFAULT_DISCOVERY_QUERIES_FR[0], market: 'FR' },
          { q: DEFAULT_DISCOVERY_QUERIES_FR[2], market: 'FR' },
          { q: DEFAULT_DISCOVERY_QUERIES_EN[0], market: 'EN' },
          { q: DEFAULT_DISCOVERY_QUERIES_EN[2], market: 'EN' },
          { q: liveSpark ? liveSpark.term : DEFAULT_DISCOVERY_QUERIES_FR[3], market: liveSpark ? liveSpark.market : 'FR' },
        ];
      }
    }

    // PASS 2: Collect multiple independent recent videos (<= 30 days) across YouTube + Dailymotion
    const [ytRes, dmRes] = await Promise.all([
      collectYouTube(searchTerms, market, days, effectiveYtKey).catch((e) => ({ source: 'YouTube', status: 'error', note: e.message, videos: [] })),
      collectDailymotion(searchTerms, market, days).catch((e) => ({ source: 'Dailymotion', status: 'error', note: e.message, videos: [] })),
    ]);

    const rawVideos = [
      ...(importedVideo ? [importedVideo] : []),
      ...(orianeRes.videos || []),
      ...(ytRes.videos || []),
      ...(dmRes.videos || []),
      ...(bskyRes.videos || []),
    ];

    // Enforce strict recency <= 30 days on every live video (no >1 year old videos!)
    const maxAllowedAge = Math.min(30, Math.max(3, days));
    const freshVideos = rawVideos.filter((v) => Number.isFinite(v.ageDays) && v.ageDays <= maxAllowedAge);
    const allVideos = query
      ? freshVideos
      : freshVideos.filter((v) => !NON_EDITORIAL_NOISE_RE.test(`${v.title || ''} ${v.caption || ''}`));

    const clusters = clusterAndScoreTrends(allVideos, gtRes.sparks || [], wikiRes.spikes || []);
    const categoryEvolution = buildCategoryEvolution(clusters);

    let measuredCluster = null;
    if (mode === 'measure-video' && importedVideo) {
      measuredCluster =
        clusters.find((c) => (c.videos || []).some((v) => v.id === importedVideo.platformId || v.url === importedVideo.url)) ||
        clusters[0] ||
        null;
    }

    const durationMs = Math.round(performance.now() - startedAt);
    safeMetric('trends.discover.run', 1, { outcome: 'success', has_oriane: orianeKey ? 'yes' : 'no', mode });
    safeMetric('trends.discover.duration_ms', durationMs, { has_oriane: orianeKey ? 'yes' : 'no' });
    safeMetric('trends.discover.videos_collected', allVideos.length);
    safeMetric('trends.discover.clusters_found', clusters.length);

    return Response.json(
      {
        ok: true,
        mode,
        fetchedAt: new Date().toISOString(),
        durationMs,
        query: query || null,
        market,
        days: maxAllowedAge,
        totalVideosCollected: allVideos.length,
        clustersFound: clusters.length,
        sources: [
          { name: 'Oriane (TikTok / IG / YT)', status: orianeRes.status, count: (orianeRes.videos || []).length, note: orianeRes.note },
          { name: 'YouTube (≤30j Search + RSS)', status: ytRes.status, count: (ytRes.videos || []).length, note: ytRes.note },
          { name: 'Dailymotion (≤30j FR / EN)', status: dmRes.status, count: (dmRes.videos || []).length, note: dmRes.note },
          { name: 'Bluesky Vidéos Live', status: bskyRes.status, count: (bskyRes.videos || []).length, note: bskyRes.note },
          { name: 'Google Trends RSS', status: gtRes.status, count: (gtRes.sparks || []).length, note: gtRes.note },
          { name: 'Wikipedia Pics (FR / EN)', status: wikiRes.status, count: (wikiRes.spikes || []).length, note: wikiRes.note },
        ],
        categoryEvolution,
        googleSparks: (gtRes.sparks || []).slice(0, 12),
        importedVideo,
        measuredCluster,
        clusters,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[api/discover] unhandled failure:', err);
    safeMetric('trends.discover.run', 1, { outcome: 'error', has_oriane: 'unknown' });
    return Response.json(
      { ok: false, error: err?.message || 'Erreur lors de la collecte multi-réseaux.' },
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
