/* ===========================================================================
   MEDIAWAN SIGNAL WALL — IMPORTER DES TENDANCES (bouton « Importer »)
   POST /api/import  { items: [{ title, url, category }], fresh }
   Chaque tendance importée (un nom, ou un lien Wikipédia, YouTube ou TikTok) passe dans le même algorithme que les
   tendances relevées par Release :
   - Wikipédia (sans clé) : la page de l'œuvre en français et en anglais, ses pages vues sur 3 semaines → élan 7 j,
     niveau habituel, début de la hausse, pays (FR, UK · US) ; Wikidata → type d'œuvre, année, chaîne, image ;
   - Oriane (clé x-oriane-api-key ou ORIANE_API_KEY) : reprises sur TikTok, Reels et Shorts → plateformes, créateurs,
     reprises de la semaine, percée chez les petits comptes ; sans page Wikipédia, Oriane mesure seule la tendance ;
   - YouTube (clé x-youtube-api-key ou YOUTUBE_API_KEY) : lien d'une vidéo → vues, chaîne, vues / abonnés
     (videos.list et channels.list : aucune recherche, le quota de recherches du jour n'est pas touché).
   Pas de score ici : le mur applique sa formule (4 piliers, verdict) à ces mesures.
   Aucune donnée personnelle n'est envoyée aux services.
   =========================================================================== */
import { createHash } from 'node:crypto';
import { orianeCorroborate } from './discover.js';
import {
  UA, DAY, getJson, wmGet, sleep, ymdParts, clamp, norm, compact, cleanTitle, marketsText, stageOf,
  REC, cached, safe, tvmazeImage, anilistCover, openLibraryCover, WORK_TYPES, wikiMeasures, wikiSummaries,
  videoQueryFor, orianeQueryFor, applyOriane, googleTrending, googleHits, applyGoogleTrending,
} from './trends.js';
import { verifyTrends } from './verify.js';

const MAX_ITEMS = 10;
const CATEGORIES = ['Fiction', 'Animation', 'Divertissement', 'Documentary', 'Talents'];
const REC_IMPORT = { pole: 'Mediawan Entertainment', format: 'À qualifier', head: 'Tendance importée : qualifier l’angle (format, droits ou talent) avant d’approcher les ayants droit.' };
const REC_TALENT = { pole: 'Mediawan Talents', format: 'Programme incarné', head: 'Rencontrer la personnalité ou son agent avant que les grands diffuseurs s’en emparent.' };
const STREAMERS = /netflix|prime video|disney|apple tv|\bmax\b|hulu|paramount|peacock/i;
const slug = (s) => norm(s).replace(/ /g, '-').slice(0, 60);
const hash = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 12);

/* ------------------------------------------------------------------ liens reconnus */
function parseLink(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const wp = host.match(/^([a-z-]{2,12})\.(?:m\.)?wikipedia\.org$/);
  if (wp && u.pathname.startsWith('/wiki/')) {
    let article = u.pathname.slice(6);
    try { article = decodeURIComponent(article); } catch { /* lien déjà décodé */ }
    return { kind: 'wikipedia', wiki: wp[1], article };
  }
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1, 12);
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? { kind: 'youtube', id } : null;
  }
  if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    const id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/) || [])[1];
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? { kind: 'youtube', id } : null;
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return { kind: 'tiktok', url: `${u.origin}${u.pathname}` };
  return { kind: 'other', url: u.toString() };
}

/* ------------------------------------------------------------------ Wikipédia et Wikidata */
const WIKI_PROPS = 'prop=pageprops|pageimages&ppprop=wikibase_item|disambiguation&piprop=thumbnail&pithumbsize=640&redirects=1&format=json&formatversion=2';
const pageOf = (wiki, p, index = 0) => ({ wiki, title: p.title, article: p.title.replace(/ /g, '_'), qid: p.pageprops?.wikibase_item || '', thumb: p.thumbnail?.source || '', index });
const isDisambig = (p) => !!p.pageprops && 'disambiguation' in p.pageprops;

// Wikimédia refuse les rafales (429) : wmGet espace et retente ; null ou { error } = service injoignable
async function wikiPage(wiki, article) {
  const r = await wmGet(`https://${wiki}.wikipedia.org/w/api.php?action=query&${WIKI_PROPS}&titles=${encodeURIComponent(article)}`);
  if (!r || !r.ok) return { error: true };
  const p = r.body?.query?.pages?.[0];
  if (p && isDisambig(p)) return { disambig: true };
  return p && !p.missing ? pageOf(wiki, p) : null;
}
async function wikiSearch(wiki, q) {
  const r = await wmGet(`https://${wiki}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=4&gsrnamespace=0&${WIKI_PROPS}`);
  if (!r || !r.ok) return null;
  return (r.body?.query?.pages || []).filter((p) => !isDisambig(p)).sort((a, b) => a.index - b.index).map((p) => pageOf(wiki, p, p.index));
}
// type (P31), année (P577 / P580), image (P18 / P154), chaîne (P449) et pages fr / en de chaque élément Wikidata
async function wikidataInfo(qids) {
  const out = new Map();
  if (!qids.length) return out;
  const r = await wmGet(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qids.join('|')}&props=claims|sitelinks&sitefilter=frwiki|enwiki&format=json`);
  if (!r || !r.ok) return null; // Wikidata injoignable : on ne devine pas le type de l'œuvre
  Object.values(r.body?.entities || {}).forEach((e) => {
    const c = e.claims || {};
    const vals = (p) => (c[p] || []).map((s) => s.mainsnak?.datavalue?.value).filter(Boolean);
    const years = [...vals('P577'), ...vals('P580')].map((v) => Number(String(v.time || '').slice(1, 5))).filter((y) => y > 1800);
    const img = [...vals('P18'), ...vals('P154')][0];
    out.set(e.id, {
      types: new Set(vals('P31').map((v) => v.id)),
      year: years.length ? Math.max(...years) : 0,
      img: img ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(String(img).replace(/ /g, '_'))}?width=640` : '',
      netId: vals('P449')[0]?.id || '',
      fr: e.sitelinks?.frwiki?.title || '',
      en: e.sitelinks?.enwiki?.title || '',
    });
  });
  return out;
}
async function wikidataLabel(qid) {
  if (!qid) return '';
  const r = await wmGet(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=labels&languages=en|fr&format=json`);
  const l = r?.body?.entities?.[qid]?.labels || {};
  return l.en?.value || l.fr?.value || '';
}
async function pageviews(wiki, article, D) {
  const start = ymdParts(D - 20 * DAY).join('');
  const end = ymdParts(D).join('');
  const r = await wmGet(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${wiki}.wikipedia/all-access/user/${encodeURIComponent(article.replace(/ /g, '_'))}/daily/${start}/${end}`);
  if (r && r.status === 404) return []; // page trop récente : pas encore de pages vues
  return r && r.ok ? (r.body?.items || []).map((x) => ({ d: `${x.timestamp.slice(0, 4)}-${x.timestamp.slice(4, 6)}-${x.timestamp.slice(6, 8)}`, v: x.views })) : null;
}

// la page Wikipédia qui correspond au nom importé : une œuvre récente dont le titre est ce nom passe devant
// une page homonyme (« Trinity » la série plutôt que la doctrine) ; aucune page proche : pas de page Wikipédia
async function findWikiPage(name, link) {
  if (link?.kind === 'wikipedia') {
    const p = await wikiPage(link.wiki, link.article);
    if (!p || p.error || p.disambig) return p;
    const infos = await wikidataInfo(p.qid ? [p.qid] : []);
    if (!infos) return { error: true };
    return { page: p, info: infos.get(p.qid) };
  }
  const fr = await wikiSearch('fr', name);
  await sleep(250);
  const en = await wikiSearch('en', name);
  await sleep(250);
  if (!fr && !en) return { error: true };
  const cands = [...(en || []), ...(fr || [])];
  if (!cands.length) return null;
  const infos = await wikidataInfo([...new Set(cands.map((c) => c.qid).filter(Boolean))].slice(0, 8));
  if (!infos) return { error: true };
  // titres comparés sans accents ni espaces : « Dandadan » = « Dan Da Dan »
  const tight = (s) => norm(s).replace(/ /g, '');
  const n = tight(name);
  const thisYear = new Date().getFullYear();
  const rank = (c) => {
    const t = tight(cleanTitle(c.title));
    const exact = t === n;
    const starts = t.startsWith(n) || (n.startsWith(t) && t.length >= 4);
    if (!exact && !starts && !` ${norm(c.title)} `.includes(` ${norm(name)} `)) return -1;
    const info = infos.get(c.qid);
    const work = info && [...info.types].some((x) => WORK_TYPES[x]);
    return (work ? 6 : 0) + (exact ? 4 : starts ? 2 : 1) + (info && info.year >= thisYear - 3 ? 1 : 0) + (c.wiki === 'en' ? 0.3 : 0) - c.index * 0.1;
  };
  const best = cands.map((c) => ({ c, s: rank(c) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s)[0];
  if (!best) return null;
  // vignette : celle de la page retenue, sinon celle de la même œuvre dans l'autre langue
  const twin = cands.find((c) => c !== best.c && c.qid && c.qid === best.c.qid && c.thumb);
  if (!best.c.thumb && twin) best.c.thumb = twin.thumb;
  return { page: best.c, info: infos.get(best.c.qid) };
}

async function wikiTrend(page, info, category) {
  const D = Date.now() - DAY;
  // pages fr et en de l'œuvre (et celle du lien, si c'est une autre langue) : vues additionnées jour par jour
  const arts = { [page.wiki]: page.article };
  if (info?.fr) arts.fr = arts.fr || info.fr;
  if (info?.en) arts.en = arts.en || info.en;
  const series = {};
  for (const [wiki, article] of Object.entries(arts)) {
    const s = await pageviews(wiki, article, D);
    if (s) series[wiki] = s;
    await sleep(250);
  }
  if (!Object.keys(series).length) return null; // statistiques Wikimédia injoignables
  const byDay = new Map();
  Object.values(series).flat().forEach((p) => byDay.set(p.d, (byDay.get(p.d) || 0) + p.v));
  const combined = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => ({ d, v }));
  const avg7 = (s) => (s.length ? s.slice(-7).reduce((a, p) => a + p.v, 0) / Math.min(7, s.length) : 0);
  const markets = [...((series.fr && avg7(series.fr) >= 15) ? ['FR'] : []), ...((series.en && avg7(series.en) >= 15) ? ['UK', 'US'] : [])];
  if (!markets.length) markets.push(...(page.wiki === 'fr' ? ['FR'] : page.wiki === 'en' ? ['UK', 'US'] : []));

  const hit = info ? [...info.types].find((x) => WORK_TYPES[x]) : null;
  const person = !!info?.types?.has('Q5');
  const [cat, kind, imgKind, recKey] = hit ? WORK_TYPES[hit] : [person ? 'Talents' : 'Divertissement', person ? 'Personnalité' : 'Tendance', 'none', ''];
  const network = info?.netId ? await wikidataLabel(info.netId) : '';
  const title = cleanTitle(page.article);
  let cover = page.thumb || info?.img || '';
  if (!cover) cover = imgKind === 'tv' ? await tvmazeImage(title) : imgKind === 'manga' ? await anilistCover(title) : imgKind === 'book' ? await openLibraryCover(title) : '';

  // résumé de l'œuvre pour la vue « Détails » : page française si elle existe, sinon la page retenue
  const sumKey = info?.fr ? { wiki: 'fr', article: info.fr } : { wiki: page.wiki, article: page.article };
  const sum = (await wikiSummaries([sumKey]).catch(() => new Map())).get(`${sumKey.wiki}|${sumKey.article}`);

  const v = combined.map((p) => p.v);
  const m = v.length ? wikiMeasures(v) : null;
  const rising = m && m.velocity7d >= 25 && m.anomalyX >= 1.5;
  const stage = !m ? '' : rising ? stageOf(m.anomalyX) : m.velocity7d <= -15 ? 'recule' : 'reste stable';
  const where = marketsText(markets);
  const year = info?.year || null;
  const why = !m
    ? `Importée par l’équipe. ${kind}${year ? ` (${year})` : ''} : pas encore de pages vues mesurables sur Wikipédia.`
    : `Importée par l’équipe. ${kind}${year ? ` (${year})` : ''} qui ${stage}${where ? ` ${where}` : ''} : ${compact(m.last7)} pages vues sur Wikipédia en 7 jours, ${m.velocity7d >= 0 ? '+' : ''}${m.velocity7d} % par rapport à la semaine d’avant et ${m.anomalyX}× son niveau habituel.${rising ? ` La hausse a commencé il y a ${m.days} jour${m.days > 1 ? 's' : ''}.` : ''}${m.base > 8000 ? ` Déjà très vue avant (${compact(m.base)} vues/jour) : ce n’est plus vraiment un signal faible.` : ''}`;
  return {
    id: `im-${page.wiki}-${slug(page.article)}`,
    source: 'wikipedia',
    family: recKey === 'programme' ? 'divertissement' : imgKind === 'tv' ? 'serie' : imgKind === 'manga' ? 'manga' : 'ip',
    title,
    kind,
    imgKind,
    network,
    year,
    lang: page.wiki === 'fr' ? 'fr' : 'en',
    qid: page.qid || '',
    category: CATEGORIES.includes(category) ? category : cat,
    trendType: 'universe',
    market: markets.join(' · '),
    markets,
    stage,
    rec: person ? REC_TALENT : !recKey ? REC_IMPORT : recKey === 'serie' && STREAMERS.test(network) ? REC.serieStreamer : REC[recKey],
    url: `https://${page.wiki}.wikipedia.org/wiki/${encodeURIComponent(page.article)}`,
    cover,
    measures: { velocity7d: m ? m.velocity7d : 0, anomalyX: m ? m.anomalyX : 1, creators: 0, platforms: ['Wikipedia'], daysSinceT0: m ? m.days : 7 },
    series: combined,
    description: sum ? sum.text : '',
    descriptionLang: sum ? sum.lang : '',
    descriptionSource: sum ? 'Wikipédia' : '',
    why,
    evidence: m ? [
      `Wikipédia : ${Object.entries(arts).map(([w, a]) => `${w}:${cleanTitle(a)}`).join(' · ')}`,
      `${compact(v[v.length - 1])} vues hier · ${compact(m.base)} vues/jour il y a 3 semaines`,
    ] : [],
    match: `Wikipédia (${page.wiki}) : ${page.title}`,
  };
}

/* ------------------------------------------------------------------ liens vidéo (YouTube, TikTok) */
async function youtubeVideo(id, key) {
  if (key) {
    const v = await getJson(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${id}&key=${encodeURIComponent(key)}`).catch(() => null);
    const x = v?.ok ? v.body?.items?.[0] : null;
    if (x) {
      const sn = x.snippet || {};
      const views = Number(x.statistics?.viewCount || 0);
      const c = await getJson(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${sn.channelId}&key=${encodeURIComponent(key)}`).catch(() => null);
      const subs = Number(c?.body?.items?.[0]?.statistics?.subscriberCount || 0);
      const th = sn.thumbnails || {};
      return {
        id, platform: 'YouTube', title: sn.title || '', creator: sn.channelTitle || '', views: compact(views), viewCount: views, followers: subs,
        anomalyX: subs ? Math.round(clamp(views / subs, 0.1, 60) * 10) / 10 : null, publishedAt: sn.publishedAt || '',
        url: `https://www.youtube.com/watch?v=${id}`, thumbnail: th.maxres?.url || th.standard?.url || th.high?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      };
    }
  }
  // sans clé (ou clé refusée, quota épuisé) : titre, chaîne et vignette publics de la vidéo, sans les vues
  const o = await getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { headers: { 'User-Agent': UA } }).catch(() => null);
  if (!o?.ok) return null;
  return { id, platform: 'YouTube', title: o.body?.title || '', creator: o.body?.author_name || '', views: '', viewCount: 0, url: `https://www.youtube.com/watch?v=${id}`, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
}
async function tiktokVideo(url) {
  const o = await getJson(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { headers: { 'User-Agent': UA } }).catch(() => null);
  if (!o?.ok || !o.body) return null;
  const id = String(o.body.embed_product_id || hash(url));
  return { id: `tt-${id}`, platform: 'TikTok', title: String(o.body.title || '').slice(0, 140), creator: o.body.author_name ? `@${String(o.body.author_unique_id || o.body.author_name).replace(/^@/, '')}` : '', views: '', viewCount: 0, url, thumbnail: o.body.thumbnail_url || '' };
}
// une vidéo seule (lien sans nom) : la tendance, c'est la vidéo ; son élan ne se mesure pas sur une seule vidéo
function videoTrend(vid, category) {
  const age = vid.publishedAt ? Math.max(1, Math.round((Date.now() - Date.parse(vid.publishedAt)) / DAY)) : 7;
  const lift = vid.anomalyX && vid.anomalyX >= 1 ? vid.anomalyX : 1;
  return {
    id: `im-${vid.platform === 'TikTok' ? 'tt' : 'yt'}-${slug(vid.id)}`,
    source: vid.platform === 'TikTok' ? 'tiktok' : 'youtube',
    family: 'divertissement',
    title: cleanTitle(vid.title).slice(0, 90) || vid.platform,
    artist: vid.creator,
    kind: `Vidéo ${vid.platform}`,
    imgKind: 'none',
    category: CATEGORIES.includes(category) ? category : 'Divertissement',
    trendType: 'format',
    market: '',
    markets: [],
    stage: '',
    rec: REC.ytDivert,
    url: vid.url,
    cover: vid.thumbnail,
    measures: { velocity7d: 0, anomalyX: lift, creators: 1, platforms: [vid.platform], daysSinceT0: clamp(age, 1, 21) },
    videos: [vid],
    why: `Importée par l’équipe : vidéo ${vid.platform}${vid.creator ? ` de ${vid.creator}` : ''}${vid.viewCount ? `, vue ${compact(vid.viewCount)} fois` : ''}${vid.anomalyX ? ` (${vid.anomalyX}× les abonnés de la chaîne)` : ''}. Une seule vidéo ne mesure pas l’élan : ajoutez le nom de la tendance pour la mesurer sur Wikipédia et Oriane.`,
    evidence: [vid.viewCount ? `${compact(vid.viewCount)} vues · ${vid.followers ? `${compact(vid.followers)} abonnés` : 'abonnés inconnus'}` : `${vid.platform} : vues non publiques sans clé`],
    match: `Lien ${vid.platform}`,
  };
}

/* ------------------------------------------------------------------ une tendance importée */
async function analyse(item, ctx) {
  const name = String(item.title || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const link = item.url ? parseLink(item.url) : null;
  if (item.url && !link) return { status: 'error', note: 'Lien illisible.' };
  let vid = null;
  if (link?.kind === 'youtube') vid = await youtubeVideo(link.id, ctx.ytKey);
  if (link?.kind === 'tiktok') vid = await tiktokVideo(link.url);
  if ((link?.kind === 'youtube' || link?.kind === 'tiktok') && !vid && !name) return { status: 'not_found', note: 'Vidéo introuvable (privée ou supprimée ?).' };
  if (link?.kind === 'other' && !name) return { status: 'error', note: 'Lien non pris en charge (Wikipédia, YouTube ou TikTok) : ajoutez le nom de la tendance.' };

  // lien vidéo sans nom : la vidéo est la tendance
  if (vid && !name) return { status: 'live', trend: videoTrend(vid, item.category) };

  let t = null;
  let found = name || link?.kind === 'wikipedia' ? await findWikiPage(name, link) : null;
  if (found?.disambig) {
    if (!name) return { status: 'not_found', note: 'Ce lien mène à une page d’homonymie Wikipédia : collez le lien de la page de l’œuvre.' };
    found = await findWikiPage(name, null); // nom fourni avec le lien : on cherche l'œuvre par son nom
  }
  let wikiDown = !!found?.error;
  if (found && !wikiDown) {
    t = await wikiTrend(found.page, found.info, item.category);
    if (!t) wikiDown = true;
  }

  // recoupement Oriane (TikTok, Reels, Shorts) ; sans page Wikipédia, Oriane mesure seule la tendance.
  // Œuvre (série, manga, livre) : mots de contexte contre les homonymes ; autre tendance (personnalité, objet, mème) : le nom seul
  let ori = null;
  if (ctx.orKey && (t || name)) {
    const q = t && t.imgKind !== 'none' ? orianeQueryFor(t) : { query: t ? t.title : name, must: [t ? t.title : name], ctx: [] };
    const id = t ? t.id : `im-or-${slug(name)}`;
    ori = await safe(() => cached(`or|${ctx.orTag}|${id}`, 6 * 3600_000, ctx.fresh, 60 * 60_000, () => orianeCorroborate(ctx.orKey, q)));
    if (ori.status === 'live') ctx.or.checked += 1;
    else if (ori.status === 'invalid' || ori.status === 'credits') ctx.or.status = ori.status === 'invalid' ? 'invalid' : 'error';
    if (ori.note) ctx.or.note = ori.note;
  }
  if (!t && ori?.status === 'live' && ori.matched >= 3) {
    t = {
      id: `im-or-${slug(name)}`, source: 'oriane', family: 'divertissement', title: name, kind: 'Tendance des réseaux', imgKind: 'none',
      category: CATEGORIES.includes(item.category) ? item.category : 'Divertissement', trendType: 'format', market: '', markets: [], stage: '',
      rec: REC.ytDivert, url: '', cover: '',
      measures: { velocity7d: 0, anomalyX: 1, creators: 0, platforms: [], daysSinceT0: 7 },
      why: wikiDown ? 'Importée par l’équipe. Wikipédia ne répond pas pour le moment : mesurée sur les réseaux par Oriane (Wikipédia sera relu au prochain Release).' : 'Importée par l’équipe, sans page Wikipédia : mesurée sur les réseaux par Oriane.',
      evidence: [], match: 'Oriane (TikTok, Reels, Shorts)',
    };
  }
  if (!t && wikiDown) return { status: 'error', note: 'Wikipédia ne répond pas pour le moment : réessayez dans une minute.' };
  if (!t) {
    const why = ori?.status === 'live' ? `Oriane n’en trouve que ${ori.matched} vidéo${ori.matched > 1 ? 's' : ''} en 14 jours.` : ctx.orKey ? '' : 'Ajoutez une clé Oriane pour la chercher aussi sur TikTok, Reels et Shorts.';
    return { status: 'not_found', note: `Aucune page Wikipédia ne correspond${why ? ` · ${why}` : '.'}` };
  }
  if (ori?.status === 'live') {
    applyOriane(t, ori);
    if (t.orianeConfirmed) ctx.or.count += 1;
    if (!t.cover) t.cover = (t.orianeVideos || []).map((x) => x.thumbnail).find(Boolean) || '';
  }
  // vidéo du lien : preuve en plus (et image si l'œuvre n'en a pas)
  if (vid) {
    t.extraVideos = [vid];
    if (!t.cover) t.cover = vid.thumbnail;
    t.evidence = [...(t.evidence || []), `Lien importé : ${vid.platform}${vid.creator ? ` · ${vid.creator}` : ''}${vid.viewCount ? ` · ${compact(vid.viewCount)} vues` : ''}`];
  }
  if (link?.kind === 'other' && !t.url) t.url = link.url;
  // Google Trends : dans les recherches tendance du jour (FR, UK, US) ? même relevé que Release, gardé 1 h
  if (ctx.google?.status === 'live') {
    const hits = googleHits(t, ctx.google.items || []);
    if (hits.length) { applyGoogleTrending(t, hits); ctx.googleCount = (ctx.googleCount || 0) + 1; }
  }
  if (t.source !== 'oriane') t.videoQuery = videoQueryFor(t);
  return { status: 'live', trend: t };
}

export async function POST(request) {
  let body = null;
  try { body = await request.json(); } catch { body = null; }
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, MAX_ITEMS).map((i) => ({
    title: String(i?.title || '').slice(0, 160),
    url: String(i?.url || '').slice(0, 500),
    category: String(i?.category || '').slice(0, 30),
  })).filter((i) => i.title.trim() || i.url.trim());
  if (!items.length) return Response.json({ ok: false, note: 'Aucune tendance à importer.', results: [] }, { status: 400 });

  const orKey = String(request.headers.get('x-oriane-api-key') || process.env.ORIANE_API_KEY || '').trim();
  const ctx = {
    fresh: body?.fresh === true,
    ytKey: String(request.headers.get('x-youtube-api-key') || process.env.YOUTUBE_API_KEY || '').trim(),
    orKey,
    orTag: orKey ? hash(orKey) : 'none',
    or: { status: orKey ? 'live' : 'needs_key', count: 0, checked: 0, note: orKey ? '' : 'Ajoutez une clé Oriane pour vérifier chaque tendance sur TikTok, Reels et Shorts.' },
    google: await safe(() => cached('gt-rss', 60 * 60_000, false, 20 * 60_000, () => googleTrending())),
  };
  // une à la fois, espacées : Wikimédia refuse les rafales (le mur envoie 5 tendances par appel)
  const results = [];
  for (const item of items) {
    const r = await safe(() => analyse(item, ctx));
    results.push({ input: item, status: r.status, note: r.note || '', trend: r.trend ? { ...r.trend, imported: true } : null });
    await sleep(250);
  }
  if (orKey && ctx.or.status === 'live' && !ctx.or.checked) ctx.or.status = 'error';
  // mêmes contrôles qu'avant l'affichage du mur ; une tendance importée par l'équipe n'est jamais écartée :
  // ses réserves (franchise déjà détenue, production du groupe…) sont signalées et sa recommandation corrigée
  const toCheck = results.filter((r) => r.trend);
  if (toCheck.length) {
    const checked = await verifyTrends(toCheck.map((r) => r.trend), { warnOnly: true, budgetMs: 12_000 }).catch(() => null);
    if (checked) toCheck.forEach((r, i) => { r.trend = checked.trends[i] || r.trend; });
  }
  return Response.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    sources: { oriane: ctx.or, youtube: { status: ctx.ytKey ? 'live' : 'needs_key' }, google: { status: ctx.google.status, count: ctx.googleCount || 0, note: ctx.google.note || '' } },
    results,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
