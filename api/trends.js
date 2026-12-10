/* ===========================================================================
   MEDIAWAN SIGNAL WALL — MICRO-TENDANCES EN DIRECT (bouton « Release »)
   GET /api/trends?lang=fr[&fresh=1]
   Micro-tendances MESURÉES en France, au Royaume-Uni et aux États-Unis, dans trois familles utiles à Mediawan
   (pas de score ici : le mur applique sa formule à ces mesures) :
   1. Divertissement des réseaux sociaux — YouTube (clé x-youtube-api-key ou YOUTUBE_API_KEY) : formats où de
      petits créateurs (< 150 000 abonnés) font bien plus de vues que d'habitude (jeux, micro-trottoirs,
      mini-séries, animation). Angle : développer le format, signer les créateurs.
   2. Séries télé à racheter ou adapter — Wikipédia (sans clé), classement des pages vues PAR PAYS :
      séries, mini-séries, séries animées, programmes et livres récents dont l'intérêt monte.
   3. Mangas et webtoons à racheter, adapter ou pour monter un projet — AniList (sans clé) : séries publiées
      officiellement en anglais ou en français (WEBTOON, Tapas…), encore confidentielles, sans animé existant.
   On garde ce qui COMMENCE À PERCER, ou va bientôt percer : une hausse installée depuis quelques jours,
   encore proche de son sommet, mais pas déjà en tête des classements.
   Chaque tendance a une image qui lui correspond (affiche, couverture, vignette) : sinon elle n'est pas gardée.
   Aucune donnée personnelle n'est envoyée aux services.
   =========================================================================== */
import { createHash } from 'node:crypto';
import { isDailyQuota } from './videos.js';
import { orianeCorroborate } from './discover.js';

const UA = 'MediawanSignalWall/1.1 (trend radar)';
const WM_HEADERS = { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' };
const TIMEOUT_MS = 9000;
const DAY = 86_400_000;

async function getJson(url, init = {}, ms = TIMEOUT_MS) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { ok: res.ok, status: res.status, body };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// journal de réglage des filtres (TRENDS_DEBUG=1), muet sinon
const dbg = (...a) => { if (process.env.TRENDS_DEBUG) console.error('[trends]', ...a); };
// Wikimédia refuse les rafales (429) : on espace les appels et on réessaie
async function wmGet(url, tries = 3) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const r = await getJson(url, { headers: WM_HEADERS }).catch(() => null);
    if (r && r.ok) return r;
    if (!r || r.status !== 429) return r;
    await sleep(1500 * (attempt + 1));
  }
  return null;
}
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const ymdParts = (t) => isoDay(t).split('-');
const median = (arr) => { const a = [...arr].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const compact = (n) => new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
const cleanTitle = (t) => String(t || '').replace(/_/g, ' ').replace(/\s*\([^)]*\)\s*$/, '').trim();
const MARKET_TEXT = { FR: 'en France', UK: 'au Royaume-Uni', US: 'aux États-Unis' };
const marketsText = (ms) => {
  const t = ms.map((m) => MARKET_TEXT[m] || m);
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} et ${t[t.length - 1]}` : t[0] || '';
};
const stageOf = (anomalyX) => (anomalyX >= 4 ? 'commence à percer' : 'décolle, pas encore percé');

// ce que Mediawan peut en faire, selon la famille de tendance
const REC = {
  serie: { pole: 'Mediawan Rights', format: 'Rachat des droits ou remake', head: 'Approcher le producteur pour les droits de remake ou de distribution avant que la série explose.' },
  serieStreamer: { pole: 'Mediawan Rights', format: 'Remake / adaptation française', head: 'Série d’une plateforme : la diffusion lui reste ; viser les droits de remake ou d’adaptation française auprès du producteur.' },
  serieAnim: { pole: 'Mediawan Kids & Family', format: 'Acquisition ou coproduction animation', head: 'Se positionner sur la distribution ou une coproduction de la suite.' },
  programme: { pole: 'Mediawan Entertainment', format: 'Adaptation de format', head: 'Négocier l’option sur le format pour une version française.' },
  livre: { pole: 'Mediawan Studio', format: 'Option d’adaptation en série', head: 'Optionner les droits audiovisuels du livre tant qu’ils sont libres.' },
  manga: { pole: 'Mediawan Studio', format: 'Option d’adaptation (live ou animation)', head: 'Contacter l’éditeur : aucun animé n’existe encore, les droits audiovisuels sont probablement libres.' },
  mangaProjet: { pole: 'Mediawan Kids & Family', format: 'Projet avec l’auteur ou l’éditeur', head: 'Monter un projet avec l’auteur (spin-off, coproduction) plutôt qu’un rachat.' },
  docu: { pole: 'Mediawan Rights', format: 'Distribution ou version française', head: 'Approcher le producteur pour distribuer la série documentaire ou en développer une version française.' },
  ytDivert: { pole: 'Mediawan Entertainment', format: 'Format flux 6×45’', head: 'Développer le concept en émission et signer les créateurs qui le portent.' },
  ytFiction: { pole: 'Mediawan Studio', format: 'Série courte 8×26’', head: 'Approcher les créateurs pour une adaptation en série.' },
  ytAnim: { pole: 'Mediawan Kids & Family', format: 'Série animée 10×11’', head: 'Développer un pilote avec les animateurs repérés.' },
};

// petit cache en mémoire par source (Wikimédia limite les rafales, YouTube a un quota journalier).
// Si une source échoue, on garde ses derniers résultats valides plutôt que de tout perdre.
const cache = new Map();
const inflight = new Map(); // relevé déjà en cours (deux Release en même temps) : on attend le même résultat
async function cached(key, ttlMs, fresh, minMs, fn) {
  const hit = cache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && (age < minMs || (!fresh && age < ttlMs))) return hit.data;
  if (!inflight.has(key)) inflight.set(key, Promise.resolve().then(fn).finally(() => inflight.delete(key)));
  const data = await inflight.get(key);
  if (data && data.status === 'live') { cache.set(key, { at: Date.now(), data }); return data; }
  if (hit) return { ...hit.data, stale: true, note: data?.note ? `${data.note} Derniers résultats conservés.` : 'Derniers résultats conservés.' };
  return data;
}

/* ------------------------------------------------------------------ images de secours (sans clé) */
// séries et programmes : affiche TVmaze ; mangas : couverture AniList ; livres et BD : couverture Open Library
async function tvmazeImage(title) {
  const r = await getJson(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(title)}`).catch(() => null);
  return r && r.ok ? r.body?.image?.original || r.body?.image?.medium || '' : '';
}
async function anilistCover(title) {
  const r = await getJson('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: 'query($s:String){ Media(search:$s, type:MANGA){ coverImage { extraLarge large } } }', variables: { s: title } }),
  }).catch(() => null);
  return r && r.ok ? r.body?.data?.Media?.coverImage?.extraLarge || r.body?.data?.Media?.coverImage?.large || '' : '';
}
async function openLibraryCover(title) {
  const r = await getJson(`https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&limit=1&fields=cover_i`, { headers: { 'User-Agent': UA } }).catch(() => null);
  const id = r && r.ok ? r.body?.docs?.[0]?.cover_i : null;
  return id ? `https://covers.openlibrary.org/b/id/${id}-L.jpg` : '';
}
const commonsUrl = (fileUrl) => (fileUrl ? `${fileUrl.replace('http://', 'https://')}?width=640` : '');

/* ------------------------------------------------------------------ Wikipédia, par pays : séries et IP à racheter */
const WIKI_SKIP_RE = /^(Spécial|Special|Wikipédia|Wikipedia|Fichier|File|Portail|Portal|Catégorie|Category|Aide|Help|Modèle|Template|Utilisateur|User|Discussion|Talk|Projet|Module|MediaWiki)[:_]/i;
const WIKI_HOME = new Set(['Main_Page', 'Wikipédia:Accueil_principal', '-']);
// types Wikidata (P31) gardés : [catégorie du mur, libellé, famille d'image, recommandation]
const WORK_TYPES = {
  Q5398426: ['Fiction', 'Série télévisée', 'tv', 'serie'], Q1259759: ['Fiction', 'Mini-série', 'tv', 'serie'],
  Q526877: ['Fiction', 'Web-série', 'tv', 'serie'], Q3464665: ['Fiction', 'Saison de série', 'tv', 'serie'],
  Q581714: ['Animation', 'Série d’animation', 'tv', 'serieAnim'], Q117467246: ['Animation', 'Série d’animation', 'tv', 'serieAnim'], Q63952888: ['Animation', 'Série anime', 'tv', 'serieAnim'],
  Q1107: ['Animation', 'Anime', 'tv', 'serieAnim'],
  Q15416: ['Divertissement', 'Programme télé', 'tv', 'programme'],
  Q8274: ['Fiction', 'Manga', 'manga', 'manga'], Q21198342: ['Fiction', 'Série manga', 'manga', 'manga'], Q562214: ['Fiction', 'Manhwa', 'manga', 'manga'],
  Q7725634: ['Fiction', 'Livre', 'book', 'livre'], Q8261: ['Fiction', 'Roman', 'book', 'livre'], Q1667921: ['Fiction', 'Suite romanesque', 'book', 'livre'],
  Q277759: ['Fiction', 'Série de livres', 'book', 'livre'], Q1004: ['Fiction', 'Bande dessinée', 'book', 'livre'], Q14406742: ['Fiction', 'Série de BD', 'book', 'livre'],
  Q24634210: ['Documentary', 'Podcast', 'none', 'livre'],
};
// cap : au-delà de ces vues quotidiennes dans le pays, c'est déjà grand public ;
// baseCap : niveau habituel maximal (3 semaines avant) pour parler d'une œuvre qui perce
const WIKI_MARKETS = [
  { country: 'FR', label: 'FR', wiki: 'fr', cap: 25_000, baseCap: 2_500 },
  { country: 'GB', label: 'UK', wiki: 'en', cap: 30_000, baseCap: 8_000 },
  { country: 'US', label: 'US', wiki: 'en', cap: 60_000, baseCap: 8_000 },
];

async function wikiTopCountry(country, t) {
  const [y, m, d] = ymdParts(t);
  const r = await wmGet(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top-per-country/${country}/all-access/${y}/${m}/${d}`);
  const arts = r && r.ok ? r.body?.items?.[0]?.articles : null;
  return Array.isArray(arts) ? arts.map((a) => ({ project: a.project, article: a.article, views: a.views_ceil, rank: a.rank })) : null;
}
// secours si le classement du pays est refusé : classement de toute la Wikipédia de la langue
async function wikiTopProject(wiki, t) {
  const [y, m, d] = ymdParts(t);
  const r = await wmGet(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${wiki}.wikipedia/all-access/${y}/${m}/${d}`);
  const arts = r && r.ok ? r.body?.items?.[0]?.articles : null;
  return Array.isArray(arts) ? arts.map((a) => ({ project: `${wiki}.wikipedia`, article: a.article, views: a.views, rank: a.rank })) : null;
}

// mesure d'une courbe de pages vues sur 3 semaines (même règle pour les tendances relevées et importées)
function wikiMeasures(v) {
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  // page créée il y a moins de 3 semaines : l'œuvre est nouvelle, son niveau de départ est celui de ses premiers jours
  const isNew = v.length < 19;
  const last7 = v.slice(-7).reduce((a, b) => a + b, 0);
  const prev = v.slice(-14, -7);
  const base = Math.max(1, isNew ? Math.min(...v.slice(0, 3)) : median(v.slice(0, 7)));
  const peak = Math.max(...v);
  const recent = median(v.slice(-3));
  // croissance par jour moyen (la semaine d'avant peut être incomplète pour une page récente)
  const velocity7d = prev.length >= 3 ? Math.round((avg(v.slice(-7)) / Math.max(1, avg(prev)) - 1) * 100) : 100;
  const anomalyX = Math.round(clamp(recent / base, 0.5, 40) * 10) / 10;
  let t0 = isNew ? 0 : v.findIndex((x, i) => i >= 3 && x >= base * 2);
  if (t0 < 0) t0 = v.length - 1;
  const days = clamp(v.length - t0, 1, 21);
  return { isNew, last7, base, peak, recent, velocity7d, anomalyX, days };
}

/* ------------------------------------------------------------------ résumés des œuvres (vue « Détails ») */
// texte brut, sans balises ni mention de source, coupé à la fin d'une phrase vers 450 caractères
function cleanSynopsis(s, max = 450) {
  let t = String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[([](?:source|sources|written by|from)\s*:?[^)\]]*[)\]]/gi, '')
    .replace(/\s+/g, ' ').trim();
  if (t.length > max) {
    const cut = t.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    t = end > max * 0.45 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
  }
  return t;
}

// début de l'article (3 phrases) de plusieurs pages d'une même Wikipédia, et le titre de la page française liée
async function wikiExtracts(wiki, titles) {
  const out = new Map();
  const list = [...new Set(titles.map((t) => String(t).replace(/_/g, ' ')))].slice(0, 20);
  if (!list.length) return out;
  const r = await wmGet(`https://${wiki}.wikipedia.org/w/api.php?action=query&prop=extracts|langlinks|pageprops&ppprop=disambiguation&exintro=1&explaintext=1&exsentences=3&exlimit=20&lllang=fr&lllimit=max&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(list.join('|'))}`);
  const q = r?.body?.query;
  if (!q) return out;
  const alias = new Map([...(q.normalized || []), ...(q.redirects || [])].map((x) => [x.from, x.to]));
  const resolve = (t) => { let k = t; for (let i = 0; i < 3 && alias.has(k); i += 1) k = alias.get(k); return k; };
  const pages = new Map((q.pages || []).map((p) => [p.title, p]));
  list.forEach((t) => {
    const p = pages.get(resolve(t));
    // page d'homonymie (« Trinity est le mot anglais pour trinité ») : pas un résumé de l'œuvre
    const disambig = !!p?.pageprops && 'disambiguation' in p.pageprops;
    if (p) out.set(t, { extract: disambig ? '' : cleanSynopsis(p.extract || ''), fr: p.langlinks?.[0]?.title || '' });
  });
  return out;
}

// résumé de chaque œuvre : en français si une page française existe, sinon dans la langue de sa page.
// items : [{ wiki, article }] → Map « wiki|article » → { text, lang }
async function wikiSummaries(items) {
  const res = new Map();
  for (const wiki of ['fr', 'en']) {
    const its = items.filter((i) => i.wiki === wiki);
    if (!its.length) continue;
    const m = await wikiExtracts(wiki, its.map((i) => i.article));
    its.forEach((i) => {
      const e = m.get(String(i.article).replace(/_/g, ' '));
      if (e && (e.extract || e.fr)) res.set(`${wiki}|${i.article}`, { text: e.extract, lang: wiki, fr: e.fr });
    });
  }
  const toFr = [...res.entries()].filter(([, v]) => v.lang !== 'fr' && v.fr);
  if (toFr.length) {
    const m = await wikiExtracts('fr', toFr.map(([, v]) => v.fr));
    toFr.forEach(([k, v]) => { const e = m.get(v.fr); if (e?.extract) res.set(k, { text: e.extract, lang: 'fr' }); });
  }
  res.forEach((v, k) => { if (!v.text) res.delete(k); });
  return res;
}

async function wikipediaMicro() {
  // dernier jour publié (le classement par pays arrive parfois avec un ou deux jours de retard)
  let back = 1;
  let first = null;
  while (back <= 3 && !first) { first = await wikiTopCountry('US', Date.now() - back * DAY); if (!first) back += 1; }
  const D = Date.now() - back * DAY;

  // œuvres en hausse dans chaque pays (nettement plus vues qu'il y a 7 jours), hors tête du classement
  const byArticle = new Map();
  const fallbackDone = new Set();
  for (const mk of WIKI_MARKETS) {
    const project = `${mk.wiki}.wikipedia`;
    let l0 = mk.country === 'US' && first ? first : await wikiTopCountry(mk.country, D);
    await sleep(900);
    let l7 = await wikiTopCountry(mk.country, D - 7 * DAY);
    await sleep(900);
    let markets = [mk.label];
    if (!l0 || !l7) {
      // classement du pays indisponible : classement de la langue (UK et US réunis pour l'anglais)
      if (fallbackDone.has(mk.wiki)) continue;
      fallbackDone.add(mk.wiki);
      l0 = await wikiTopProject(mk.wiki, D);
      l7 = await wikiTopProject(mk.wiki, D - 7 * DAY);
      markets = mk.wiki === 'en' ? ['UK', 'US'] : ['FR'];
    }
    dbg('wiki', mk.country, 'listes', [l0, l7].map((l) => (l ? l.length : 'échec')).join('/'), markets.join('+'));
    if (!l0) continue;
    const keep = (a) => a.project === project && a.article && !WIKI_HOME.has(a.article) && !WIKI_SKIP_RE.test(a.article);
    const m7 = new Map((l7 || []).filter(keep).map((a) => [a.article, a.views]));
    // absent du classement il y a 7 jours : il était sous le dernier rang de ce jour-là
    const floor7 = l7 && l7.length ? Math.min(...l7.map((a) => a.views || 0)) : 0;
    l0.filter((a) => keep(a) && a.rank > 25 && a.views <= mk.cap)
      .map((a) => ({ article: a.article, v0: a.views, v7: m7.has(a.article) ? m7.get(a.article) : floor7, rank: a.rank }))
      .filter((c) => c.v7 > 0 && c.v0 >= c.v7 * 1.3)
      .sort((a, b) => b.v0 / b.v7 - a.v0 / a.v7)
      .slice(0, 40)
      .forEach((c) => {
        const key = `${mk.wiki}|${c.article}`;
        const cur = byArticle.get(key) || { wiki: mk.wiki, article: c.article, markets: [], ratio: 0, ranks: {} };
        markets.forEach((m) => { if (!cur.markets.includes(m)) cur.markets.push(m); cur.ranks[m] = c.rank; });
        cur.ratio = Math.max(cur.ratio, c.v0 / c.v7);
        byArticle.set(key, cur);
      });
  }
  const cands = [...byArticle.values()];
  dbg('wiki candidats', cands.length);
  if (!cands.length) return { status: first ? 'live' : 'error', note: first ? '' : 'Statistiques Wikimédia indisponibles pour le moment.', date: isoDay(D), trends: [] };

  // identifiants Wikidata et visuels, par Wikipédia (fr, en)
  const info = new Map();
  for (const wiki of ['fr', 'en']) {
    const titles = cands.filter((c) => c.wiki === wiki).map((c) => c.article);
    for (let i = 0; i < titles.length; i += 50) {
      const pp = await getJson(`https://${wiki}.wikipedia.org/w/api.php?action=query&prop=pageprops|pageimages&ppprop=wikibase_item&piprop=thumbnail&pithumbsize=640&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(titles.slice(i, i + 50).join('|'))}`, { headers: WM_HEADERS }).catch(() => null);
      (pp?.body?.query?.pages || []).forEach((p) => info.set(`${wiki}|${p.title.replace(/ /g, '_')}`, { qid: p.pageprops?.wikibase_item, thumb: p.thumbnail?.source || '' }));
      (pp?.body?.query?.redirects || []).forEach((r) => { const it = info.get(`${wiki}|${r.to.replace(/ /g, '_')}`); if (it) info.set(`${wiki}|${r.from.replace(/ /g, '_')}`, it); });
    }
  }
  const qids = [...new Set([...info.values()].map((i) => i.qid).filter(Boolean))];
  if (!qids.length) return { status: 'live', date: isoDay(D), trends: [] };
  // type, année, image et chaîne de diffusion (P449) ; si Wikidata est lent, on retente sans la chaîne
  const sparqlFor = (withNet) => `SELECT ?item ?type ?date ?img${withNet ? ' ?net' : ''} WHERE { VALUES ?item { ${qids.map((q) => `wd:${q}`).join(' ')} } ?item wdt:P31 ?type . OPTIONAL { ?item wdt:P577 ?date } OPTIONAL { ?item wdt:P580 ?date } OPTIONAL { ?item wdt:P18 ?img } OPTIONAL { ?item wdt:P154 ?img }${withNet ? ' OPTIONAL { ?item wdt:P449 ?n . ?n rdfs:label ?net . FILTER(LANG(?net) = "en") }' : ''} }`;
  const askWikidata = (withNet) => getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparqlFor(withNet))}`, { headers: { ...WM_HEADERS, Accept: 'application/sparql-results+json' } }, 20_000).catch(() => null);
  let sr = await askWikidata(true);
  if (!sr || !sr.ok) sr = await askWikidata(false);
  if (!sr || !sr.ok) return { status: 'error', note: 'Wikidata injoignable : impossible de trier les œuvres.', trends: [] };
  const typeOf = new Map();
  (sr.body?.results?.bindings || []).forEach((b) => {
    const q = b.item.value.split('/').pop();
    const cur = typeOf.get(q) || { types: new Set(), year: 0, img: '', net: '' };
    cur.types.add(b.type.value.split('/').pop());
    if (b.date?.value) cur.year = Math.max(cur.year, Number(b.date.value.slice(0, 4)) || 0);
    if (!cur.img && b.img?.value) cur.img = b.img.value;
    if (!cur.net && b.net?.value) cur.net = b.net.value;
    typeOf.set(q, cur);
  });
  const minYear = new Date().getFullYear() - 2;
  const perMarket = {};
  const works = cands.map((c) => {
    const i = info.get(`${c.wiki}|${c.article}`) || {};
    const t = typeOf.get(i.qid);
    if (!t || t.types.has('Q5')) return null;
    const hit = [...t.types].find((x) => WORK_TYPES[x]);
    if (!hit) return null;
    if (t.year && t.year < minYear) return null; // rediffusions et vieilles œuvres écartées
    const [cat, kind, imgKind, rec] = WORK_TYPES[hit];
    return { ...c, qid: i.qid, thumb: i.thumb || commonsUrl(t.img), cat, kind, imgKind, rec, year: t.year, network: t.net };
  }).filter(Boolean)
    // même œuvre en hausse sur la Wikipédia française et anglaise (même identifiant Wikidata) : une seule tendance,
    // pays réunis ; on garde la page anglaise, dont l'historique est en général plus long
    .reduce((acc, w) => {
      const same = acc.find((x) => x.qid === w.qid);
      if (!same) { acc.push(w); return acc; }
      w.markets.forEach((m) => { if (!same.markets.includes(m)) same.markets.push(m); });
      Object.assign(same.ranks, w.ranks);
      same.ratio = Math.max(same.ratio, w.ratio);
      if (w.wiki === 'en' && same.wiki !== 'en') { same.wiki = 'en'; same.article = w.article; if (w.thumb) same.thumb = w.thumb; }
      return acc;
    }, [])
    .map((w) => ({ ...w, markets: ['FR', 'UK', 'US'].filter((m) => w.markets.includes(m)) }))
    .sort((a, b) => b.ratio - a.ratio)
    // jusqu'à 4 œuvres par pays, 12 en tout
    .filter((w) => {
      const ok = w.markets.some((m) => (perMarket[m] || 0) < 4);
      if (ok) w.markets.forEach((m) => { perMarket[m] = (perMarket[m] || 0) + 1; });
      return ok;
    })
    .slice(0, 12);
  dbg('wiki œuvres', works.map((w) => `${w.markets.join('+')}:${w.article}[${w.kind}]`).join(' | '));

  // courbe réelle sur 21 jours (deux requêtes à la fois, espacées : Wikimédia limite les rafales)
  const start = ymdParts(D - 20 * DAY).join('');
  const end = ymdParts(D).join('');
  for (let i = 0; i < works.length; i += 2) {
    await Promise.all(works.slice(i, i + 2).map(async (w) => {
      const r = await wmGet(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${w.wiki}.wikipedia/all-access/user/${encodeURIComponent(w.article)}/daily/${start}/${end}`);
      w.series = r && r.ok ? (r.body?.items || []).map((x) => ({ d: `${x.timestamp.slice(0, 4)}-${x.timestamp.slice(4, 6)}-${x.timestamp.slice(6, 8)}`, v: x.views })) : null;
    }));
    await sleep(300);
  }

  const kept = works.filter((w) => w.series && w.series.length >= 7).map((w) => {
    // plafonds du pays dont on lit la page (Wikipédia anglaise : UK ou US)
    const mk = WIKI_MARKETS.find((m) => m.wiki === w.wiki && w.markets.includes(m.label)) || WIKI_MARKETS.find((m) => m.wiki === w.wiki);
    const v = w.series.map((p) => p.v);
    const { isNew, last7, base, peak, recent, velocity7d, anomalyX, days } = wikiMeasures(v);
    // début de percée : la hausse a commencé il y a moins de 15 jours, elle tient encore (pas un pic retombé),
    // et l'œuvre n'était pas déjà très vue avant
    const ok = velocity7d >= 25 && anomalyX >= 1.5 && (isNew || days <= 14) && recent >= peak * 0.5 && base <= mk.baseCap;
    dbg('wiki œuvre', w.article, { points: v.length, isNew, velocity7d, anomalyX, days, recentVsPeak: +(recent / peak).toFixed(2), base, ok });
    return ok ? { w, v, last7, base, velocity7d, anomalyX, days } : null;
  }).filter(Boolean);

  // une image qui correspond à chaque œuvre : affiche de la page, sinon TVmaze / AniList / Open Library
  await Promise.all(kept.map(async (k) => {
    if (k.w.thumb) return;
    const t = cleanTitle(k.w.article);
    k.w.thumb = k.w.imgKind === 'tv' ? await tvmazeImage(t)
      : k.w.imgKind === 'manga' ? await anilistCover(t)
        : k.w.imgKind === 'book' ? await openLibraryCover(t) : '';
  }));

  // résumé de l'œuvre (début de l'article, en français quand la page existe) pour la vue « Détails »
  const withThumb = kept.filter((k) => k.w.thumb);
  const summaries = await wikiSummaries(withThumb.map((k) => ({ wiki: k.w.wiki, article: k.w.article }))).catch(() => new Map());

  const trends = withThumb.map(({ w, v, last7, base, velocity7d, anomalyX, days }) => {
    const stage = stageOf(anomalyX);
    const where = marketsText(w.markets);
    const sum = summaries.get(`${w.wiki}|${w.article}`);
    return {
      description: sum ? sum.text : '',
      descriptionLang: sum ? sum.lang : '',
      descriptionSource: sum ? 'Wikipédia' : '',
      id: `wp-${w.wiki}-${norm(w.article).replace(/ /g, '-').slice(0, 60)}`,
      source: 'wikipedia',
      family: w.rec === 'programme' ? 'divertissement' : w.imgKind === 'tv' ? 'serie' : 'ip',
      title: cleanTitle(w.article),
      kind: w.kind,
      imgKind: w.imgKind,
      network: w.network || '',
      year: w.year || null,
      lang: w.wiki,
      category: w.cat,
      trendType: 'universe',
      market: w.markets.join(' · '),
      markets: w.markets,
      stage,
      rec: w.rec === 'serie' && /netflix|prime video|disney|apple tv|\bmax\b|hulu|paramount|peacock/i.test(w.network || '') ? REC.serieStreamer : REC[w.rec],
      url: `https://${w.wiki}.wikipedia.org/wiki/${encodeURIComponent(w.article)}`,
      cover: w.thumb,
      measures: { velocity7d, anomalyX, creators: 0, platforms: ['Wikipedia'], daysSinceT0: days },
      series: w.series,
      why: `${w.kind}${w.year ? ` (${w.year})` : ''} qui ${stage} ${where} : ${compact(last7)} pages vues sur Wikipédia en 7 jours, ${velocity7d >= 0 ? '+' : ''}${velocity7d} % par rapport à la semaine d’avant et ${anomalyX}× son niveau habituel. La hausse a commencé il y a ${days} jour${days > 1 ? 's' : ''}.`,
      evidence: [
        ...w.markets.map((m) => `${m} : ${w.ranks[m]}e page la plus vue`),
        `${compact(v[v.length - 1])} vues hier · ${compact(base)} vues/jour il y a 3 semaines`,
      ],
    };
  });

  return { status: 'live', date: isoDay(D), trends };
}

/* ------------------------------------------------------------------ nouvelles séries à la télé et en streaming (FR / UK / US) */
// Programme TVmaze (sans clé) des 7 derniers jours : séries en première saison, lancées il y a moins de 5 semaines.
// L'intérêt est mesuré sur leur page Wikipédia (vues jour par jour) : une série sans page n'est pas gardée,
// faute de mesure (beaucoup de téléréalités et de jeux n'en ont pas encore).
// type TVmaze → [catégorie du mur, libellé, recommandation, type de tendance]
const TV_TYPES = {
  Scripted: ['Fiction', 'Série', 'serie', 'universe'],
  Animation: ['Animation', 'Série d’animation', 'serieAnim', 'universe'],
  Reality: ['Divertissement', 'Téléréalité', 'programme', 'format'],
  'Game Show': ['Divertissement', 'Jeu télévisé', 'programme', 'format'],
  'Panel Show': ['Divertissement', 'Divertissement', 'programme', 'format'],
  Variety: ['Divertissement', 'Divertissement', 'programme', 'format'],
  Documentary: ['Documentary', 'Série documentaire', 'docu', 'universe'],
};
const TV_COUNTRY = { GB: ['UK'], US: ['US'], FR: ['FR'] };
const TV_HEADERS = { 'User-Agent': UA, Accept: 'application/json' };
// titres de page probables, du plus précis au plus simple (une seule requête groupée par Wikipédia)
// (peu de titres par série : Wikipédia freine les requêtes trop lourdes)
const tvTitleGuesses = (name, year, wiki) => (wiki === 'fr'
  ? [`${name} (série télévisée, ${year})`, `${name} (mini-série, ${year})`, `${name} (série télévisée)`, `${name} (mini-série)`, name]
  : [`${name} (${year} TV series)`, `${name} (TV series)`, `${name} (miniseries)`, name]);
const TV_DESC = /(television|tv|streaming|reality|game show|docu|series|miniseries|programme|program|série|feuilleton|émission|téléréalité|jeu télévisé|documentaire)/i;
const frDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

async function tvNewSeries() {
  // 1. programmes des 7 derniers jours : télé en France, au Royaume-Uni et aux États-Unis, plus le streaming
  const shows = new Map();
  let answered = 0;
  for (let d = 1; d <= 7; d += 1) {
    const date = isoDay(Date.now() - d * DAY);
    const rs = await Promise.all([['GB', `?country=GB&date=${date}`], ['US', `?country=US&date=${date}`], ['FR', `?country=FR&date=${date}`], ['', `/web?date=${date}`]]
      .map(([c, q]) => getJson(`https://api.tvmaze.com/schedule${q}`, { headers: TV_HEADERS }).then((r) => [c, r]).catch(() => [c, null])));
    rs.forEach(([c, r]) => {
      if (!r || !r.ok || !Array.isArray(r.body)) return;
      answered += 1;
      r.body.forEach((ep) => {
        const s = ep.show || ep._embedded?.show;
        if (!s || ep.season !== 1 || !s.premiered || !TV_TYPES[s.type] || !['English', 'French'].includes(s.language)) return;
        const age = Date.now() - Date.parse(s.premiered);
        if (!(age >= 0 && age <= 35 * DAY)) return;
        const net = s.network || s.webChannel || {};
        const ctry = net.country?.code || c;
        // plateforme mondiale (Netflix…) sans pays : la langue de la série dit où elle compte
        const markets = TV_COUNTRY[ctry] || (!ctry ? (s.language === 'French' ? ['FR'] : ['UK', 'US']) : null);
        if (!markets) return;
        const cur = shows.get(s.id) || { s, markets: new Set(), net: net.name || '', streamer: !!s.webChannel && !s.network };
        markets.forEach((m) => cur.markets.add(m));
        shows.set(s.id, cur);
      });
    });
    await sleep(1100); // TVmaze : 20 appels par tranche de 10 secondes au plus
  }
  if (!answered) return { status: 'error', note: 'Programme TVmaze injoignable.', trends: [] };
  // les 24 séries les plus suivies sur TVmaze (poids de popularité), pour borner les appels à Wikipédia
  const list = [...shows.values()].sort((a, b) => (b.s.weight || 0) - (a.s.weight || 0)).slice(0, 24)
    .map((x) => ({ ...x, markets: ['FR', 'UK', 'US'].filter((m) => x.markets.has(m)), wiki: x.s.language === 'French' ? 'fr' : 'en' }));
  dbg('tv nouvelles séries', list.length, list.map((x) => `${x.s.name}[${x.s.type}]`).join(' | '));
  if (!list.length) return { status: 'live', trends: [] };

  // 2. page Wikipédia de chaque série (titres probables vérifiés en lot ; une homonymie ou une page hors télé est écartée)
  for (const wiki of ['en', 'fr']) {
    const mine = list.filter((x) => x.wiki === wiki);
    const asks = mine.flatMap((x) => tvTitleGuesses(x.s.name, x.s.premiered.slice(0, 4), wiki).map((t) => [x, t]));
    const pages = new Map();
    for (let i = 0; i < asks.length; i += 50) {
      const titles = asks.slice(i, i + 50).map((a) => a[1]);
      const r = await wmGet(`https://${wiki}.wikipedia.org/w/api.php?action=query&redirects=1&prop=description|pageprops&ppprop=disambiguation&format=json&formatversion=2&titles=${encodeURIComponent(titles.join('|'))}`);
      const q = r?.body?.query;
      if (!q) continue;
      const alias = new Map([...(q.normalized || []), ...(q.redirects || [])].map((x) => [x.from, x.to]));
      const resolve = (t) => { let k = t; for (let j = 0; j < 3 && alias.has(k); j += 1) k = alias.get(k); return k; };
      const byTitle = new Map((q.pages || []).filter((p) => !p.missing && !p.invalid).map((p) => [p.title, p]));
      titles.forEach((t) => { const p = byTitle.get(resolve(t)); if (p) pages.set(t, p); });
      await sleep(300);
    }
    mine.forEach((x) => {
      const p = tvTitleGuesses(x.s.name, x.s.premiered.slice(0, 4), wiki).map((t) => pages.get(t))
        .find((pg) => pg && !pg.pageprops && TV_DESC.test(pg.description || ''));
      if (p) x.article = p.title.replace(/ /g, '_');
    });
  }
  const withPage = list.filter((x) => x.article);
  dbg('tv pages', withPage.map((x) => `${x.wiki}:${x.article}`).join(' | '));

  // 3. vues jour par jour depuis la semaine d'avant la première diffusion (21 jours au moins), deux pages à la fois :
  // le niveau de départ est celui d'avant la série, pas celui de son lancement
  const D = Date.now() - DAY;
  const end = ymdParts(D).join('');
  for (let i = 0; i < withPage.length; i += 2) {
    await Promise.all(withPage.slice(i, i + 2).map(async (x) => {
      const start = ymdParts(Math.min(D - 20 * DAY, Date.parse(x.s.premiered) - 7 * DAY)).join('');
      const r = await wmGet(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${x.wiki}.wikipedia/all-access/user/${encodeURIComponent(x.article)}/daily/${start}/${end}`);
      x.series = r && r.ok ? (r.body?.items || []).map((p) => ({ d: `${p.timestamp.slice(0, 4)}-${p.timestamp.slice(4, 6)}-${p.timestamp.slice(6, 8)}`, v: p.views })) : null;
    }));
    await sleep(300);
  }

  // 4. une série qui démarre bien : assez vue pour compter, pas déjà un phénomène, au-dessus de son niveau
  // d'avant la diffusion, et qui garde son public d'une semaine sur l'autre (le pic du lancement, lui, est normal)
  const kept = withPage.filter((x) => x.series && x.series.length >= 5).map((x) => {
    const v = x.series.map((p) => p.v);
    const m = wikiMeasures(v);
    const mk = WIKI_MARKETS.find((w) => w.wiki === x.wiki && x.markets.includes(w.label)) || WIKI_MARKETS.find((w) => w.wiki === x.wiki);
    const ok = m.last7 >= (x.wiki === 'fr' ? 400 : 1200) && m.recent <= mk.cap && m.velocity7d >= -20 && m.anomalyX >= 1.5;
    dbg('tv série', x.article, { last7: m.last7, velocity7d: m.velocity7d, anomalyX: m.anomalyX, recentVsPeak: +(m.recent / Math.max(1, m.peak)).toFixed(2), ok });
    return ok ? { x, v, m } : null;
  }).filter(Boolean);

  // résumé en français quand la page existe, sinon celui de la page (ou de TVmaze)
  const summaries = await wikiSummaries(kept.map(({ x }) => ({ wiki: x.wiki, article: x.article }))).catch(() => new Map());

  const trends = kept.map(({ x, v, m }) => {
    const s = x.s;
    const [cat, label, recKey, trendType] = TV_TYPES[s.type];
    const kind = s.type === 'Scripted' && /mini/i.test(x.article) ? 'Mini-série' : label;
    const days = clamp(Math.round((Date.now() - Date.parse(s.premiered)) / DAY), 1, 35);
    const anomalyX = m.anomalyX;
    const stage = stageOf(anomalyX);
    // une série lancée : on dit si son public grandit encore ou se maintient (pas « décolle » si elle plafonne)
    const momentum = m.velocity7d >= 15 ? 'qui gagne encore du public' : 'qui garde son public';
    const sum = summaries.get(`${x.wiki}|${x.article}`);
    const tvSummary = cleanSynopsis(s.summary || '');
    const rec = recKey === 'serie' && (x.streamer || /netflix|prime video|disney|apple tv|\bmax\b|hulu|paramount|peacock/i.test(x.net)) ? REC.serieStreamer : REC[recKey];
    return {
      id: `tv-${s.id}`,
      source: 'wikipedia',
      family: recKey === 'programme' ? 'divertissement' : 'serie',
      title: s.name,
      kind,
      network: x.net,
      year: Number(s.premiered.slice(0, 4)) || null,
      lang: x.wiki,
      category: cat,
      trendType,
      market: x.markets.join(' · '),
      markets: x.markets,
      stage,
      rec,
      url: `https://${x.wiki}.wikipedia.org/wiki/${encodeURIComponent(x.article)}`,
      cover: s.image?.original || s.image?.medium || '',
      description: sum ? sum.text : tvSummary,
      descriptionLang: sum ? sum.lang : tvSummary ? 'en' : '',
      descriptionSource: sum ? 'Wikipédia' : tvSummary ? 'TVmaze' : '',
      measures: { velocity7d: m.velocity7d, anomalyX, creators: 0, platforms: ['Wikipedia'], daysSinceT0: Math.min(days, 21) },
      series: x.series,
      why: `${kind}${x.net ? ` (${x.net})` : ''} lancée le ${frDate(s.premiered)} ${momentum} ${marketsText(x.markets)} : ${compact(m.last7)} pages vues sur Wikipédia en 7 jours (${m.velocity7d >= 0 ? '+' : ''}${m.velocity7d} % par rapport à la semaine d’avant), ${anomalyX}× son niveau d’avant la diffusion.`,
      evidence: [
        `Première diffusion le ${frDate(s.premiered)}${x.net ? ` sur ${x.net}` : ''}`,
        `${compact(v[v.length - 1])} vues hier sur Wikipédia`,
      ],
    };
  }).filter((t) => t.cover);
  return { status: 'live', trends };
}

/* ------------------------------------------------------------------ mangas et webtoons (sorties officielles EN / FR) */
const ANILIST_QUERY = `
fragment F on Media {
  id title { romaji english } format countryOfOrigin popularity trending averageScore status genres siteUrl description(asHtml: false)
  startDate { year month day } coverImage { extraLarge large color } externalLinks { site url language type }
  relations { edges { relationType node { type format status } } }
  trends(sort: DATE_DESC, perPage: 25) { nodes { date popularity trending } }
}
query {
  all: Page(page: 1, perPage: 30) { media(sort: TRENDING_DESC, type: MANGA, popularity_greater: 1500, popularity_lesser: 40000, isAdult: false) { ...F } }
  kr: Page(page: 1, perPage: 30) { media(sort: TRENDING_DESC, type: MANGA, countryOfOrigin: "KR", popularity_greater: 1500, popularity_lesser: 60000, isAdult: false) { ...F } }
}`;
// plateformes de lecture officielles en anglais ou en français
const OFFICIAL_SITES = /^(webtoon|tapas|manta|tappytoon|pocket comics|lezhin|manga plus|comikey|inkr|azuki|k manga|piccoma|verytoon|delitoon|izneo|viz|yen press|kodansha|seven seas|j-novel)/i;

// animés en cours de diffusion (ou annoncés), encore loin des grands succès, diffusés officiellement en France,
// au Royaume-Uni ou aux États-Unis : la catégorie Animation du mur, sans clé
const ANILIST_ANIME_QUERY = `
query {
  anime: Page(page: 1, perPage: 40) { media(sort: TRENDING_DESC, type: ANIME, popularity_greater: 2000, popularity_lesser: 80000, isAdult: false, status_in: [RELEASING, NOT_YET_RELEASED], format_in: [TV, TV_SHORT, ONA]) {
    id title { romaji english } format source popularity status genres siteUrl description(asHtml: false)
    startDate { year month day } coverImage { extraLarge large color } externalLinks { site url language type }
    studios(isMain: true) { nodes { name } }
    relations { edges { relationType node { type } } }
    trends(sort: DATE_DESC, perPage: 25) { nodes { date popularity trending } }
  } }
}`;
// plateformes de streaming : pays où l'animé est regardable officiellement
const ANIME_SITES = [
  [/^(adn|animation digital network)/i, ['FR']],
  [/^(crunchyroll|netflix|amazon prime video|prime video|disney plus|disney\+)/i, ['FR', 'UK', 'US']],
  [/^(hidive|hulu|max|hbo max|tubi|retrocrush)/i, ['UK', 'US']],
];

async function anilistAnime() {
  const r = await getJson('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_ANIME_QUERY }),
  }).catch(() => null);
  if (!r || !r.ok || !r.body?.data) return [];
  return (r.body.data.anime?.media || []).map((m) => {
    const streams = (m.externalLinks || []).filter((l) => l.type === 'STREAMING' && ANIME_SITES.some(([re]) => re.test(l.site || '')));
    if (!streams.length || !(m.coverImage?.extraLarge || m.coverImage?.large)) return null;
    // suite d'une série déjà connue (nouvelle saison, nouvelle partie) : pas une nouvelle œuvre à repérer
    if ((m.relations?.edges || []).some((e) => e.relationType === 'PREQUEL' && e.node?.type === 'ANIME')) return null;
    const ms = anilistMeasures(m);
    // un animé qui gagne vite du public pour sa taille (la diffusion fait toujours monter un peu les chiffres)
    if (!ms || ms.adds7 < 150 || !(ms.velocity7d >= 10 || ms.weekly >= 0.05)) return null;
    const mk = new Set();
    streams.forEach((l) => {
      if (/french/i.test(l.language || '')) mk.add('FR');
      else if (/english/i.test(l.language || '')) { mk.add('UK'); mk.add('US'); }
      else (ANIME_SITES.find(([re]) => re.test(l.site || ''))?.[1] || []).forEach((x) => mk.add(x));
    });
    const markets = ['FR', 'UK', 'US'].filter((x) => mk.has(x));
    if (!markets.length) return null;
    const title = m.title.english || m.title.romaji;
    const studio = m.studios?.nodes?.[0]?.name || '';
    const genres = (m.genres || []).slice(0, 2).join(', ');
    const stage = stageOf(ms.anomalyX);
    const sites = [...new Set(streams.map((l) => l.site))].slice(0, 3).join(', ');
    const origin = m.source === 'ORIGINAL' ? 'création originale' : m.source === 'MANGA' ? 'adapté d’un manga' : m.source === 'LIGHT_NOVEL' ? 'adapté d’un light novel' : m.source === 'WEB_NOVEL' ? 'adapté d’un roman web' : '';
    return {
      id: `al-${m.id}`,
      source: 'anilist',
      family: 'serie',
      title,
      kind: 'Série anime',
      category: 'Animation',
      trendType: 'universe',
      market: markets.join(' · '),
      markets,
      stage,
      rec: REC.serieAnim,
      url: m.siteUrl,
      cover: m.coverImage.extraLarge || m.coverImage.large,
      color: m.coverImage?.color || '',
      genres,
      description: cleanSynopsis(m.description),
      descriptionLang: m.description ? 'en' : '',
      descriptionSource: m.description ? 'AniList' : '',
      measures: { velocity7d: ms.velocity7d, anomalyX: ms.anomalyX, creators: 0, platforms: ['AniList'], daysSinceT0: ms.daysSinceT0 },
      series: ms.series,
      why: `Série anime${studio ? ` du studio ${studio}` : ''}${origin ? `, ${origin}` : ''}${genres ? ` (${genres})` : ''}, qui ${stage} ${marketsText(markets)} : ${compact(ms.pop)} personnes la suivent sur AniList, +${ms.adds7} en 7 jours${ms.velocity7d > 0 ? `, ${ms.velocity7d} % plus vite que la semaine d’avant` : ''}. Diffusée officiellement sur ${sites}.`,
      evidence: [`${compact(ms.pop)} personnes la suivent`, `+${ms.adds7} en 7 jours`, `Diffusion officielle : ${sites}`],
    };
  }).filter(Boolean)
    .sort((a, b) => b.measures.anomalyX * (1 + Math.max(0, b.measures.velocity7d) / 100) - a.measures.anomalyX * (1 + Math.max(0, a.measures.velocity7d) / 100))
    .slice(0, 5);
}

function anilistMeasures(m) {
  const nodes = (m.trends?.nodes || []).filter((n) => n.popularity != null).sort((a, b) => a.date - b.date);
  if (nodes.length < 4) return null;
  const now = Date.now() / 1000;
  const popAt = (daysBack) => {
    const target = now - daysBack * 86400;
    let best = null;
    nodes.forEach((n) => { if (n.date <= target && (!best || n.date > best.date)) best = n; });
    return best ? best.popularity : nodes[0].popularity;
  };
  const pop = m.popularity || nodes[nodes.length - 1].popularity;
  const p7 = popAt(7);
  const p14 = popAt(14);
  const adds7 = pop - p7;
  const addsPrev = p7 - p14;
  const velocity7d = Math.round(clamp(addsPrev > 0 ? (adds7 / addsPrev - 1) * 100 : adds7 > 0 ? 100 : 0, -100, 400));
  const weekly = adds7 / Math.max(50, p7); // part de lecteurs gagnée en une semaine
  // vitesse rapportée à la taille : ce que représenteraient ces ajouts sur une année entière
  const anomalyX = Math.round(clamp(weekly * 52, 0.5, 20) * 10) / 10;
  const started = m.startDate?.year ? Date.UTC(m.startDate.year, (m.startDate.month || 1) - 1, m.startDate.day || 1) : 0;
  const ageDays = started ? Math.round((Date.now() - started) / DAY) : 999;
  const daysSinceT0 = clamp(ageDays < 120 ? ageDays : 14, 1, 60);
  const series = nodes.slice(-21).map((n) => ({ d: isoDay(n.date * 1000), v: n.popularity }));
  return { pop, adds7, weekly, velocity7d, anomalyX, daysSinceT0, series };
}

async function anilistMicro() {
  // mangas / webtoons et animés en parallèle (deux requêtes AniList)
  const [r, anime] = await Promise.all([
    getJson('https://graphql.anilist.co', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: ANILIST_QUERY }),
    }),
    anilistAnime().catch(() => []),
  ]);
  if (!r.ok || !r.body?.data) return { status: 'error', note: `AniList injoignable (${r.status}).`, trends: [] };
  const seen = new Set();
  const media = [...(r.body.data.all?.media || []), ...(r.body.data.kr?.media || [])].filter((m) => !seen.has(m.id) && seen.add(m.id));
  const trends = media.map((m) => {
    // uniquement ce qu'un lecteur français, anglais ou américain peut lire officiellement
    const official = (m.externalLinks || []).filter((l) => OFFICIAL_SITES.test(l.site || '') && (!l.language || /english|french/i.test(l.language)));
    if (!official.length || !(m.coverImage?.extraLarge || m.coverImage?.large)) return null;
    const ms = anilistMeasures(m);
    dbg('anilist', m.title.english || m.title.romaji, ms && { pop: ms.pop, adds7: ms.adds7, weekly: +ms.weekly.toFixed(3), velocity7d: ms.velocity7d });
    // un vrai élan : ça accélère nettement, ou ça gagne vite des lecteurs pour sa taille sans ralentir
    if (!ms || ms.adds7 < 60 || !(ms.velocity7d >= 20 || (ms.weekly >= 0.025 && ms.velocity7d >= -10))) return null;
    // déjà adapté en animé : droits audiovisuels sans doute pris (projet commun possible, pas de rachat)
    const anime = (m.relations?.edges || []).find((e) => e.relationType === 'ADAPTATION' && e.node?.type === 'ANIME');
    const fr = official.some((l) => /french/i.test(l.language || ''));
    const en = official.some((l) => !l.language || /english/i.test(l.language));
    const markets = [...(fr ? ['FR'] : []), ...(en ? ['UK', 'US'] : [])];
    const wt = official.find((l) => /webtoon/i.test(l.site || '')) || null;
    const origin = m.format === 'NOVEL' ? 'Light novel' : m.countryOfOrigin === 'KR' ? (wt ? 'Webtoon coréen' : 'Manhwa') : m.countryOfOrigin === 'CN' ? 'Manhua' : 'Manga';
    const title = m.title.english || m.title.romaji;
    const genres = (m.genres || []).slice(0, 2).join(', ');
    const stage = stageOf(ms.anomalyX);
    const sites = [...new Set(official.map((l) => `${l.site}${l.language ? ` (${/french/i.test(l.language) ? 'FR' : 'EN'})` : ''}`))].slice(0, 3).join(', ');
    const rights = anime
      ? `Un animé existe déjà (${anime.node.status === 'NOT_YET_RELEASED' ? 'annoncé' : 'diffusé'}) : plutôt un projet avec l’éditeur qu’un rachat.`
      : 'Aucun animé ni adaptation connue : droits audiovisuels probablement libres.';
    return {
      id: `al-${m.id}`,
      source: wt ? 'webtoon' : 'anilist',
      family: 'manga',
      title,
      kind: origin,
      category: 'Fiction',
      trendType: 'universe',
      market: markets.join(' · '),
      markets,
      stage,
      adapted: !!anime,
      rec: anime ? REC.mangaProjet : REC.manga,
      url: wt ? wt.url : m.siteUrl,
      cover: m.coverImage.extraLarge || m.coverImage.large,
      color: m.coverImage?.color || '',
      genres,
      // synopsis AniList (en anglais) pour la vue « Détails »
      description: cleanSynopsis(m.description),
      descriptionLang: m.description ? 'en' : '',
      descriptionSource: m.description ? 'AniList' : '',
      measures: { velocity7d: ms.velocity7d, anomalyX: ms.anomalyX, creators: 0, platforms: [wt ? 'Webtoon' : 'AniList'], daysSinceT0: ms.daysSinceT0 },
      series: ms.series,
      why: `${origin}${genres ? ` (${genres})` : ''} qui ${stage} ${marketsText(markets)} : ${compact(ms.pop)} lecteurs le suivent, +${ms.adds7} en 7 jours${ms.velocity7d > 0 ? `, ${ms.velocity7d} % plus vite que la semaine d’avant` : ''}. Publié officiellement sur ${sites}. ${rights}`,
      evidence: [`${compact(ms.pop)} lecteurs suivis`, `+${ms.adds7} en 7 jours`, `Sortie officielle : ${sites}`],
    };
  }).filter(Boolean)
    // pas encore adaptés d'abord, puis les plus rapides par rapport à leur taille
    .sort((a, b) => (a.adapted - b.adapted) || (b.measures.anomalyX * (1 + Math.max(0, b.measures.velocity7d) / 100) - a.measures.anomalyX * (1 + Math.max(0, a.measures.velocity7d) / 100)));
  // jusqu'à 12 œuvres, dont 7 webtoons au plus : les mangas, manhwas et light novels gardent leur place
  let nWebtoon = 0;
  const kept = trends.filter((t) => {
    if (t.source === 'webtoon' && nWebtoon >= 7) return false;
    if (t.source === 'webtoon') nWebtoon += 1;
    return true;
  }).slice(0, 12);
  dbg('anilist gardés', `${kept.length} sur ${trends.length}`, '· animés', anime.length);
  return { status: 'live', trends: [...kept, ...anime] };
}

/* ------------------------------------------------------------------ YouTube : divertissement des réseaux sociaux (FR / UK / US) */
// mustFr / mustEn : au moins un de ces mots dans le titre, pour ne garder que des vidéos du format
const YT_FORMATS = [
  { key: 'jeu', fr: 'nouveau concept jeu', en: 'game show concept', label: 'Concepts de jeux et d’émissions', category: 'Divertissement', rec: 'ytDivert',
    mustFr: ['jeu', 'jeux', 'emission', 'concept', 'defi', 'quiz', 'qui est', 'le dernier qui', 'blind test'], mustEn: ['game show', 'game', 'quiz', 'last to', 'guess', 'who is', 'blind'] },
  { key: 'rue', fr: 'micro trottoir', en: 'street interview', label: 'Micro-trottoirs et formats de rue', category: 'Divertissement', rec: 'ytDivert',
    mustFr: ['micro trottoir', 'trottoir', 'dans la rue', 'passants', 'inconnus', 'j ai demande', 'on a demande'], mustEn: ['street interview', 'street', 'strangers', 'asking', 'asked', 'public'] },
  { key: 'mini-serie', fr: 'mini série épisode 1', en: 'web series pilot episode', label: 'Mini-séries épisodiques', category: 'Fiction', rec: 'ytFiction',
    mustFr: ['episode', 'ep', 'serie', 'saison', 'partie', 'chapitre'], mustEn: ['episode', 'ep', 'web series', 'webseries', 'season', 'part', 'chapter'] },
  { key: 'animation', fr: 'court métrage d’animation', en: 'animated short film', label: 'Courts-métrages d’animation indépendants', category: 'Animation', rec: 'ytAnim',
    mustFr: ['animation', 'anime', 'court metrage', 'animated', 'short film', 'film d animation'], mustEn: ['animated', 'animation', 'short film', 'cartoon', 'animatic'] },
];
// YouTube ne sépare pas les publics anglais et américain dans la recherche (mêmes résultats avec GB ou US) :
// une recherche en anglais vaut pour les deux. 4 formats × 2 langues = 8 recherches (environ 820 unités sur 10 000 par jour)
const YT_MARKETS = [
  { region: 'FR', rel: 'fr', label: 'FR', markets: ['FR'], countries: ['FR'] },
  { region: 'GB', rel: 'en', label: 'UK · US', markets: ['UK', 'US'], countries: ['GB', 'US'] },
];
// écritures non latines (vidéos d'autres pays remontées par la recherche) et vidéos qui ne sont pas le format
const NON_LATIN = /[Ѐ-ӿ֐-ۿऀ-෿฀-๿ᄀ-ᇿ぀-ヿ㐀-鿿가-힯]/;
const NOT_FORMAT = ['official trailer', 'trailer', 'teaser', 'bande annonce', 'recap', 'explained', 'resume', 'review', 'reaction', 'compilation', 'edit', 'amv'];
const hasWord = (text, words) => {
  const t = ` ${norm(text)} `;
  return words.some((w) => { const n = norm(w); return n && t.includes(` ${n} `); });
};

// un format dans un pays : les vidéos les plus vues des 14 derniers jours sur cette recherche
async function youtubeFormat(mk, f, key, since) {
  const q = mk.rel === 'fr' ? f.fr : f.en;
  // YouTube refuse les rafales (429) : jusqu'à deux nouvelles tentatives espacées,
  // sauf si c'est le quota du jour qui est épuisé
  let s = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    s = await getJson(`https://www.googleapis.com/youtube/v3/search?part=id&type=video&order=viewCount&maxResults=25&publishedAfter=${encodeURIComponent(since)}&regionCode=${mk.region}&relevanceLanguage=${mk.rel}&q=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`);
    if (s.status !== 429 || isDailyQuota(s.body)) break;
    await sleep(2000 * (attempt + 1));
  }
  if (!s.ok) {
    if (isDailyQuota(s.body)) return { error: { quota: true, note: 'Quota de recherches YouTube du jour épuisé (rechargé à 9 h, heure de Paris).' } };
    const denied = s.status === 400 || s.status === 403;
    return { error: { status: denied ? 'invalid' : 'error', note: denied ? 'Clé YouTube refusée par Google.' : `YouTube a répondu ${s.status}.` } };
  }
  const ids = (s.body?.items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (!ids.length) return null;
  const v = await getJson(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(',')}&key=${encodeURIComponent(key)}`);
  const vids = v.body?.items || [];
  const chIds = [...new Set(vids.map((x) => x.snippet?.channelId).filter(Boolean))];
  const c = chIds.length ? await getJson(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${chIds.join(',')}&key=${encodeURIComponent(key)}`) : { body: { items: [] } };
  const subs = new Map((c.body?.items || []).map((x) => [x.id, Number(x.statistics?.subscriberCount || 0)]));
  // pays déclaré par la chaîne : on écarte les chaînes d'autres pays (une chaîne sans pays déclaré reste)
  const country = new Map((c.body?.items || []).map((x) => [x.id, x.snippet?.country || '']));
  const all = vids.map((x) => {
    const views = Number(x.statistics?.viewCount || 0);
    const sub = subs.get(x.snippet?.channelId) || 0;
    const ageDays = (Date.now() - new Date(x.snippet?.publishedAt || Date.now()).getTime()) / DAY;
    const th = x.snippet?.thumbnails || {};
    return { id: x.id, title: x.snippet?.title || '', channel: x.snippet?.channelTitle || '', channelId: x.snippet?.channelId, lang: x.snippet?.defaultAudioLanguage || x.snippet?.defaultLanguage || '', views, sub, ageDays, ratio: views / Math.max(100, sub), thumb: th.maxres?.url || th.standard?.url || th.high?.url || th.medium?.url || '' };
  });
  // seulement des vidéos du format, dans la langue du pays (la recherche remonte aussi des bandes-annonces,
  // des résumés de films ou des vidéos d'autres pays)
  const must = mk.rel === 'fr' ? f.mustFr : f.mustEn;
  const onTopic = all.filter((h) => {
    const ctry = country.get(h.channelId);
    // la chaîne doit déclarer le pays (sinon la recherche en français remonte surtout l'Afrique francophone)
    return !NON_LATIN.test(h.title) && (!h.lang || h.lang.toLowerCase().startsWith(mk.rel)) && mk.countries.includes(ctry)
      && !hasWord(h.title, NOT_FORMAT) && hasWord(h.title, must);
  });
  // percée de petits comptes : moins de 150 000 abonnés et au moins 2× leur nombre d'abonnés en vues
  const hits = onTopic.filter((h) => h.sub > 0 && h.sub < 150_000 && h.views >= 5000 && h.ratio >= 2).sort((a, b) => b.ratio - a.ratio);
  const creators = new Set(hits.map((h) => h.channelId)).size;
  // élan : vues par jour des vidéos de la semaine, comparées à celles de la semaine d'avant
  // (comparer les vues totales avantagerait toujours les vidéos plus anciennes)
  const rate = (list) => (list.length ? list.reduce((a, h) => a + h.views / Math.max(1, h.ageDays), 0) / list.length : 0);
  const recentRate = rate(hits.filter((h) => h.ageDays <= 7));
  const olderRate = rate(hits.filter((h) => h.ageDays > 7));
  const velocity7d = Math.round(clamp(olderRate > 0 ? (recentRate / olderRate - 1) * 100 : recentRate > 0 ? 150 : -100, -100, 400));
  dbg('youtube', mk.region, f.key, { vidéos: all.length, duFormat: onTopic.length, petitsComptes: hits.length, creators, velocity7d });
  if (creators < 2) return null;
  // un format qui retombe nettement n'est plus « en train de percer »
  if (velocity7d < -30) return null;
  const anomalyX = Math.round(clamp(median(hits.map((h) => h.ratio)), 0.5, 40) * 10) / 10;
  const daysSinceT0 = clamp(Math.ceil(Math.max(...hits.map((h) => h.ageDays))), 1, 21);
  // courbe : vues cumulées des vidéos du format, jour après jour
  const series = [];
  for (let d = 13; d >= 0; d -= 1) series.push({ d: isoDay(Date.now() - d * DAY), v: hits.filter((h) => h.ageDays >= d).reduce((a, h) => a + h.views, 0) });
  const stage = stageOf(anomalyX);
  // les 5 vidéos les plus vues du format dans ce pays (créateurs de moins d'un million d'abonnés, pas les grands studios)
  const top5 = onTopic.filter((h) => h.views > 0 && h.sub < 1_000_000).sort((a, b) => b.views - a.views).slice(0, 5);
  return {
    id: `yt-${mk.region.toLowerCase()}-${f.key}`,
    source: 'youtube',
    family: 'divertissement',
    title: f.label,
    kind: f.category === 'Divertissement' ? 'Format réseaux sociaux' : 'Format web',
    category: f.category,
    trendType: 'format',
    market: mk.label,
    markets: mk.markets,
    stage,
    rec: REC[f.rec],
    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=CAMSAggE`,
    // image : la vignette de la vidéo qui perce le plus sur ce format
    cover: hits[0].thumb,
    measures: { velocity7d, anomalyX, creators, platforms: ['YouTube'], daysSinceT0 },
    series,
    why: `Format qui ${stage} ${marketsText(mk.markets)} :${creators} petits créateurs (moins de 150 000 abonnés) font en moyenne ${anomalyX}× leur nombre d’abonnés en vues en 14 jours. Meilleure percée : « ${hits[0].title.slice(0, 70)} » (${hits[0].channel}).`,
    evidence: hits.slice(0, 3).map((h) => `${h.channel} : ${compact(h.views)} vues pour ${compact(h.sub)} abonnés`),
    // même format cherché sur TikTok, Reels et Shorts par Oriane
    socialQuery: { query: q, must },
    videos: top5.map((h) => ({ id: h.id, platform: 'YouTube', title: h.title, creator: h.channel, views: compact(h.views), viewCount: h.views, followers: compact(h.sub), anomalyX: `${h.ratio.toFixed(1)}x`, url: `https://www.youtube.com/watch?v=${h.id}`, thumbnail: h.thumb })),
  };
}

async function youtubeMicro(key) {
  if (!key) return { status: 'needs_key', note: 'Ajoutez une clé YouTube Data API pour mesurer les petits créateurs.', trends: [] };
  const since = new Date(Date.now() - 14 * DAY).toISOString();
  const out = [];
  let stop = null;
  // les trois pays en parallèle, les formats l'un après l'autre dans chaque pays
  await Promise.all(YT_MARKETS.map(async (mk, mi) => {
    for (const [fi, f] of YT_FORMATS.entries()) {
      if (stop) return;
      const r = await youtubeFormat(mk, f, key, since);
      if (r && r.error) { stop = stop || r.error; return; }
      if (r) out.push({ ...r, order: mi * 10 + fi });
    }
  }));
  const trends = out.sort((a, b) => a.order - b.order).map(({ order, ...t }) => t);
  if (stop) return { status: stop.quota ? (trends.length ? 'live' : 'error') : stop.status, note: stop.note, trends };
  return { status: 'live', trends };
}

/* ------------------------------------------------------------------ vidéos de chaque œuvre */
// mots dont l'un doit apparaître dans la vidéo, pour écarter les homonymes (« Trinity » le film, la chanson…)
const VIDEO_CTX = {
  tv: ['trailer', 'bande annonce', 'teaser', 'serie', 'series', 'episode', 'saison', 'season', 'extrait', 'clip', 'promo', 'netflix', 'hbo', 'max', 'prime video', 'disney', 'apple tv', 'bbc', 'itv', 'channel 4', 'canal', 'tf1', 'france 2', 'm6', 'arte', 'hulu', 'peacock', 'paramount'],
  book: ['livre', 'roman', 'book', 'novel', 'booktok', 'review', 'avis', 'chronique', 'resume', 'summary', 'auteur', 'author', 'lecture', 'reading', 'bd', 'comic'],
  manga: ['webtoon', 'manhwa', 'manga', 'manhua', 'chapter', 'chapitre', 'recap', 'resume', 'comic', 'animation', 'review', 'explained'],
};
const VIDEO_TV_TITLE = ['trailer', 'teaser', 'bande annonce', 'official', 'officiel', 'episode', 'season', 'saison', 'series', 'serie', 'clip', 'extrait', 'first look', 'review', 'critique', 'premiere', 'interview', 'behind the scenes'];
// chansons, génériques d'animé, jeux vidéo : homonymes fréquents d'un titre de série
const VIDEO_TV_NOT = ['opening', 'ending', 'lyrics', 'lyric', 'music video', 'official audio', 'audio', 'remix', 'cover', 'amv', 'ost', 'gameplay', 'karaoke', 'song', 'feat', 'ft'];
function videoQueryFor(t) {
  const en = t.lang ? t.lang === 'en' : !(t.markets || []).includes('FR');
  const base = { must: [t.title], mustIn: 'title', lang: en ? 'en' : 'fr' };
  if (t.family === 'manga') return { ...base, q: `${t.title} ${/webtoon|manhwa/i.test(t.kind || '') ? 'manhwa' : 'manga'}`, ctx: VIDEO_CTX.manga, lang: '' };
  if (t.imgKind === 'book') return { ...base, q: `${t.title} ${en ? 'book' : 'livre'}`, ctx: VIDEO_CTX.book };
  // série ou programme : une vidéo de la série (bande-annonce, extrait, critique) publiée depuis l'an d'avant sa sortie ;
  // la chaîne de diffusion (Wikidata) ou l'année écartent les homonymes bien mieux qu'un mot générique
  const tv = { ...base, titleAny: VIDEO_TV_TITLE, titleNone: VIDEO_TV_NOT, after: t.year ? `${t.year - 1}-01-01T00:00:00Z` : '' };
  if (t.network) {
    const net = t.network.replace(/^Amazon\s+/i, '');
    const alias = [t.network, net, net.replace(/\+$/, '')];
    const first = t.network.split(/\s+/)[0];
    if (/^[A-Z0-9]{2,5}$/.test(first)) alias.push(first); // BBC One → BBC, HBO Max → HBO
    return { ...tv, q: `${t.title} ${net} ${en ? 'trailer' : 'bande annonce'}`, ctx: [...new Set(alias)] };
  }
  return { ...tv, q: `${t.title} ${t.year || ''} ${en ? 'TV series trailer' : 'série bande annonce'}`, ctx: t.year ? [String(t.year), 'series', 'serie', 'episode', 'saison', 'season'] : VIDEO_CTX.tv };
}

/* ------------------------------------------------------------------ recoupement Oriane (TikTok, Reels, Shorts) */
// recherche Oriane d'une tendance : son titre (ou les mots du format), et pour un titre court ou ambigu,
// un mot de contexte en plus (série, webtoon, livre…) pour écarter les homonymes
function orianeQueryFor(t) {
  if (t.socialQuery) return t.socialQuery;
  const short = t.title.split(/\s+/).length < 2 || t.title.length < 10;
  const ctx = !short ? []
    : t.family === 'manga' ? VIDEO_CTX.manga
      : t.imgKind === 'book' ? VIDEO_CTX.book
        : [...(t.network ? [t.network, t.network.replace(/^Amazon\s+/i, '')] : []), ...VIDEO_CTX.tv, 'show', 'tv'];
  return { query: t.title, must: [t.title], ctx };
}

// ce qu'Oriane ajoute à l'algorithme (même formule de score pour toutes les sources) :
// - plateformes : TikTok, Instagram, YouTube Shorts où la tendance est reprise (au moins 2 vidéos) → « Passage inter-apps » ;
// - créateurs et reprises des 7 derniers jours → « Remix » et critère « Les créateurs s'en emparent » ;
// - vues / abonnés des petits comptes, si c'est plus fort que la mesure d'origine → « Percée petits comptes » ;
// - élan social (vidéos de la semaine contre la semaine d'avant), s'il est plus fort que l'élan d'origine.
function applyOriane(t, r) {
  const m = t.measures;
  const plats = r.platforms || [];
  t.oriane = { matched: r.matched, last7: r.last7, creators: r.creators, smallCreators: r.smallCreators, smallLift: r.smallLift, socialVelocity: r.socialVelocity, saturated: r.saturated, platforms: plats, perPlatform: r.perPlatform };
  if (r.matched < 3) {
    t.why = `${t.why} Oriane : pas encore reprise sur TikTok, Reels ou Shorts (${r.matched} vidéo${r.matched > 1 ? 's' : ''} en 14 jours).`;
    return;
  }
  t.orianeConfirmed = true;
  plats.forEach((p) => { if (!m.platforms.includes(p)) m.platforms.push(p); });
  m.creators = (m.creators || 0) + r.creators;
  m.remixes7d = (m.remixes7d || 0) + (r.saturated ? Math.max(r.last7, r.matched) : r.last7);
  if (r.smallCreators >= 3 && r.smallLift > (m.anomalyX || 0)) m.anomalyX = r.smallLift;
  if (r.socialVelocity != null && r.matched >= 8 && r.socialVelocity > (m.velocity7d || 0)) m.velocity7d = r.socialVelocity;
  const where = plats.length ? plats.join(', ') : Object.keys(r.perPlatform || {}).join(', ');
  t.why = `${t.why} Recoupé par Oriane : ${r.creators} créateur${r.creators > 1 ? 's' : ''} en parle${r.creators > 1 ? 'nt' : ''} sur ${where} depuis 14 jours, dont ${r.saturated ? 'au moins ' : ''}${r.last7} vidéo${r.last7 > 1 ? 's' : ''} cette semaine${r.smallCreators >= 3 ? ` ; chez les petits comptes, ${r.smallLift}× leur audience` : ''}.`;
  t.evidence = [...(t.evidence || []), `Oriane : ${r.saturated ? 'plus de ' : ''}${r.matched} vidéos en 14 j (${Object.entries(r.perPlatform || {}).map(([p, n]) => `${p} ${n}`).join(', ')})`];
  t.orianeVideos = r.videos || [];
}

/* ------------------------------------------------------------------ Google Trends (sans clé) */
// 1. « Recherches tendance » du jour en France, au Royaume-Uni et aux États-Unis (flux RSS public de Google Trends) :
//    une tendance du mur qui y figure gagne la plateforme « Google Trends », le pays et une preuve (volume de recherches).
// 2. Courbe d'intérêt sur 30 jours (trends.google.com/trends/api, non documentée) : 3 tendances au plus par Release,
//    gardée 12 h, et 6 h de pause dès que Google répond 429. Pas de contournement : si Google refuse, le mur s'en passe.
const GT_GEO = { FR: 'FR', UK: 'GB', US: 'US' };
const xmlText = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
const xmlTag = (chunk, name) => xmlText((chunk.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)) || [])[1]);
// « 20K+ », « 2 000+ », « 1M+ » → 20000, 2000, 1000000
const trafficNum = (s) => {
  const m = String(s || '').replace(/[\s,.  ]/g, '').match(/^(\d+)([KM])?/i);
  return m ? Number(m[1]) * (m[2] ? (m[2].toUpperCase() === 'M' ? 1e6 : 1e3) : 1) : 0;
};

async function googleTrendingMarket(market) {
  const res = await fetch(`https://trends.google.com/trending/rss?geo=${GT_GEO[market]}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return { market, ok: false, status: res.status, items: [] };
  const xml = await res.text();
  const items = xml.split('<item>').slice(1).map((c) => ({
    market,
    query: xmlTag(c, 'title'),
    traffic: xmlTag(c, 'ht:approx_traffic'),
    news: [...c.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/g)]
      .map((m) => ({ title: xmlTag(m[1], 'ht:news_item_title'), url: xmlTag(m[1], 'ht:news_item_url'), source: xmlTag(m[1], 'ht:news_item_source') }))
      .filter((n) => n.title),
  })).filter((i) => i.query);
  return { market, ok: true, items };
}

async function googleTrending() {
  const lists = await Promise.all(Object.keys(GT_GEO).map((m) => googleTrendingMarket(m).catch(() => ({ market: m, ok: false, items: [] }))));
  const okMarkets = lists.filter((l) => l.ok).map((l) => l.market);
  const items = lists.flatMap((l) => l.items);
  if (!okMarkets.length) return { status: 'error', items: [], markets: [], note: 'Google Trends ne répond pas pour le moment.' };
  return { status: 'live', items, markets: okMarkets, note: `${items.length} recherches tendance du jour (${okMarkets.join(', ')})` };
}

// une recherche tendance parle de cette œuvre : son titre est la recherche, ou y figure en entier
// (« squid game saison 3 »), ou figure dans les titres d'actualité liés si le titre est assez long pour être sans ambiguïté
function googleHits(t, items) {
  const n = norm(t.title);
  if (n.length < 4) return [];
  const has = (text) => ` ${norm(text)} `.includes(` ${n} `);
  const longTitle = n.length >= 8 && n.includes(' ');
  return items.filter((i) => norm(i.query) === n || (n.length >= 6 && has(i.query)) || (longTitle && i.news.some((x) => has(x.title))));
}

// Google Trends reste discret : il compte dans le score (plateforme en plus, pays) mais n'ajoute aucun texte
// aux raisons ni aux preuves affichées ; ses données restent dans t.google
function applyGoogleTrending(t, hits) {
  if (!hits.length) return;
  const m = t.measures;
  const markets = [...new Set(hits.map((h) => h.market))];
  const total = hits.reduce((s, h) => s + trafficNum(h.traffic), 0);
  t.google = { ...(t.google || {}), trending: hits.map((h) => ({ market: h.market, query: h.query, traffic: h.traffic })), markets, total };
  if (!m.platforms.includes('Google Trends')) m.platforms.push('Google Trends');
  t.markets = ['FR', 'UK', 'US'].filter((x) => (t.markets || []).includes(x) || markets.includes(x));
  t.market = t.markets.join(' · ');
  const news = hits.flatMap((h) => h.news).find((x) => x.url);
  if (news) t.google.news = news;
}

let gtPausedUntil = 0; // Google a répondu 429 : plus d'appel à la courbe d'intérêt pendant 6 h
const gtStrip = (txt) => JSON.parse(String(txt).replace(/^\)\]\}',?\s*/, ''));
async function googleInterest(keyword, market) {
  if (Date.now() < gtPausedUntil) return { status: 'paused', note: 'Courbe Google en pause (limite atteinte).' };
  const pause = () => { gtPausedUntil = Date.now() + 6 * 3600_000; return { status: 'limited', note: 'Google limite les demandes de courbe : nouvel essai dans 6 h.' }; };
  const req = { comparisonItem: [{ keyword, geo: GT_GEO[market] || '', time: 'today 1-m' }], category: 0, property: '' };
  const ex = await fetch(`https://trends.google.com/trends/api/explore?hl=fr&tz=-60&req=${encodeURIComponent(JSON.stringify(req))}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (ex.status === 429) return pause();
  if (!ex.ok) return { status: 'error', note: `Google Trends a répondu ${ex.status}.` };
  const w = (gtStrip(await ex.text()).widgets || []).find((x) => x.id === 'TIMESERIES');
  if (!w) return { status: 'error', note: 'Courbe Google introuvable.' };
  await sleep(800);
  const ml = await fetch(`https://trends.google.com/trends/api/widgetdata/multiline?hl=fr&tz=-60&req=${encodeURIComponent(JSON.stringify(w.request))}&token=${encodeURIComponent(w.token)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (ml.status === 429) return pause();
  if (!ml.ok) return { status: 'error', note: `Google Trends a répondu ${ml.status}.` };
  const rows = gtStrip(await ml.text()).default?.timelineData || [];
  const points = rows.map((p) => Number(p.value?.[0]) || 0);
  if (points.length < 14 || !points.some((v) => v > 0)) return { status: 'empty', note: 'Pas assez de recherches Google pour tracer une courbe.' };
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const last7 = avg(points.slice(-7));
  const prev7 = avg(points.slice(-14, -7));
  return { status: 'live', market, points, dates: rows.map((p) => p.formattedAxisTime || p.formattedTime || ''), last7: Math.round(last7), prev7: Math.round(prev7), velocity: prev7 > 0 ? Math.round((last7 / prev7 - 1) * 100) : null };
}

// courbe Google : une hausse nette des recherches sur 7 jours (et un volume qui n'est pas négligeable) compte comme une plateforme de plus
function applyGoogleInterest(t, r) {
  t.google = { ...(t.google || {}), interest: { market: r.market, points: r.points, dates: r.dates, last7: r.last7, prev7: r.prev7, velocity: r.velocity } };
  if (r.velocity == null) return;
  const rising = r.velocity >= 50 && r.last7 >= 15;
  if (rising && !t.measures.platforms.includes('Google Trends')) t.measures.platforms.push('Google Trends');
}

/* ------------------------------------------------------------------ point d'entrée */
const safe = async (fn) => {
  try { return await fn(); } catch (err) {
    return { status: 'error', note: err?.name === 'TimeoutError' ? 'Délai dépassé.' : 'Service injoignable.', trends: [] };
  }
};

// partagé avec /api/import : une tendance importée à la main est mesurée exactement comme celles de Release
export {
  UA, WM_HEADERS, DAY, getJson, wmGet, sleep, isoDay, ymdParts, clamp, norm, compact, cleanTitle, marketsText, stageOf,
  REC, cached, safe, tvmazeImage, anilistCover, openLibraryCover, commonsUrl, WORK_TYPES, WIKI_MARKETS, wikiMeasures, wikiSummaries,
  videoQueryFor, orianeQueryFor, applyOriane, googleTrending, googleHits, applyGoogleTrending, tvNewSeries,
};

export async function GET(request) {
  const url = new URL(request.url);
  const fresh = url.searchParams.get('fresh') === '1';
  const ytKey = String(request.headers.get('x-youtube-api-key') || process.env.YOUTUBE_API_KEY || '').trim();
  const ytTag = ytKey ? createHash('sha256').update(ytKey).digest('hex').slice(0, 12) : 'none';

  const [wikipedia, anilist, youtube, gTrending, tvSeries] = await Promise.all([
    safe(() => cached('wp-country', 60 * 60_000, fresh, 20 * 60_000, () => wikipediaMicro())),
    safe(() => cached('al-official', 10 * 60_000, fresh, 2 * 60_000, () => anilistMicro())),
    // YouTube : relevé gardé 6 h (45 min minimum entre deux Release) pour tenir dans le quota quotidien
    safe(() => cached(`yt-v4-${ytTag}`, 6 * 3600_000, fresh, 45 * 60_000, () => youtubeMicro(ytKey))),
    // Google Trends : recherches tendance du jour, gardées 1 h (20 min minimum entre deux relevés)
    safe(() => cached('gt-rss', 60 * 60_000, fresh, 20 * 60_000, () => googleTrending())),
    // nouvelles séries de la semaine (programme TVmaze + vues Wikipédia), gardées 3 h (30 min minimum entre deux relevés)
    safe(() => cached('tv-new', 3 * 3600_000, fresh, 30 * 60_000, () => tvNewSeries())),
  ]);

  // une série déjà repérée dans les classements Wikipédia n'est pas ajoutée une seconde fois
  const wikiTitles = new Set((wikipedia.trends || []).map((t) => norm(t.title)));
  const newSeries = (tvSeries.trends || []).filter((t) => !wikiTitles.has(norm(t.title)));
  const trends = [...(wikipedia.trends || []), ...newSeries, ...(anilist.trends || []), ...(youtube.trends || [])]
    .filter((t) => t.cover) // pas d'image correspondante : la tendance n'est pas affichée
    .map((t) => ({ ...t, measures: { ...t.measures, platforms: [...t.measures.platforms] } }));

  // recoupement : une œuvre citée dans des vidéos de petits créateurs gagne une plateforme et des créateurs
  const ytVideos = (youtube.trends || []).flatMap((t) => t.videos || []);
  trends.forEach((t) => {
    if (t.source === 'youtube') return;
    const n = norm(t.title);
    if (n.length < 6) return;
    const hits = ytVideos.filter((v) => norm(v.title).includes(n));
    if (hits.length) {
      t.measures.platforms.push('YouTube');
      t.measures.creators += new Set(hits.map((h) => h.creator)).size;
    }
  });
  // une même œuvre montée sur Wikipédia et sur Webtoon / AniList : plateformes et pays réunis
  const byNorm = new Map();
  trends.forEach((t) => { if (t.source !== 'youtube') byNorm.set(norm(t.title), [...(byNorm.get(norm(t.title)) || []), t]); });
  byNorm.forEach((group) => {
    if (group.length < 2) return;
    const plats = [...new Set(group.flatMap((g) => g.measures.platforms))];
    const markets = ['FR', 'UK', 'US'].filter((m) => group.some((g) => (g.markets || []).includes(m)));
    group.forEach((g) => { g.measures.platforms = plats; g.markets = markets; g.market = markets.join(' · '); });
  });

  // les 5 vidéos YouTube les plus vues sur chaque œuvre (bandes-annonces, extraits, résumés) : la preuve en images.
  // Le navigateur les demande à /api/videos avec cette recherche, une seule fois par nouvelle tendance (gardées 7 jours) :
  // le quota de recherches YouTube (environ 100 par jour) n'est pas dépensé à chaque Release.
  // Elles servent de preuves visibles, pas de mesure : elles ne changent ni les plateformes ni le score.
  trends.forEach((t) => { if (t.source !== 'youtube') t.videoQuery = videoQueryFor(t); });

  // recoupement Oriane de chaque tendance (gardé 6 h, une heure au moins entre deux recherches : Oriane compte des crédits)
  const orKey = String(request.headers.get('x-oriane-api-key') || process.env.ORIANE_API_KEY || '').trim();
  const orTag = orKey ? createHash('sha256').update(orKey).digest('hex').slice(0, 12) : 'none';
  const orStats = { status: orKey ? 'live' : 'needs_key', count: 0, checked: 0, note: orKey ? '' : 'Ajoutez une clé Oriane pour vérifier chaque tendance sur TikTok, Reels et Shorts.' };
  if (orKey) {
    let stop = '';
    for (let i = 0; i < trends.length && !stop; i += 3) {
      await Promise.all(trends.slice(i, i + 3).map(async (t) => {
        if (stop) return;
        const r = await safe(() => cached(`or|${orTag}|${t.id}`, 6 * 3600_000, fresh, 60 * 60_000, () => orianeCorroborate(orKey, orianeQueryFor(t))));
        if (r.status === 'live') { orStats.checked += 1; applyOriane(t, r); if (t.orianeConfirmed) orStats.count += 1; return; }
        if (r.status === 'invalid' || r.status === 'credits') stop = r.status;
        orStats.note = r.note || orStats.note;
      }));
    }
    if (stop) orStats.status = stop === 'invalid' ? 'invalid' : 'error';
    else if (!orStats.checked) orStats.status = 'error';
  }

  // Google Trends : recherches tendance du jour, puis courbe d'intérêt des 3 tendances qui montent le plus vite
  // (hors formats YouTube : leurs mots-clés sont trop vagues pour une recherche Google)
  const gStats = { status: gTrending.status, count: 0, curves: 0, note: gTrending.note || '' };
  if (gTrending.status === 'live') {
    trends.forEach((t) => { const hits = googleHits(t, gTrending.items || []); if (hits.length) { applyGoogleTrending(t, hits); gStats.count += 1; } });
  }
  const curveFor = trends.filter((t) => t.source !== 'youtube' && norm(t.title).length >= 4)
    .sort((a, b) => (b.measures.velocity7d || 0) - (a.measures.velocity7d || 0)).slice(0, 3);
  for (const t of curveFor) {
    const market = (t.markets || [])[0] || 'FR';
    const r = await safe(() => cached(`gti|${norm(t.title)}|${market}`, 12 * 3600_000, fresh, 12 * 3600_000, () => googleInterest(t.title, market)));
    if (r.status === 'live') { applyGoogleInterest(t, r); gStats.curves += 1; continue; }
    if (r.status === 'limited' || r.status === 'paused') { gStats.curveNote = r.note; break; }
  }

  const status = (s) => ({ status: s.status, count: (s.trends || []).length, note: s.note || '' });
  const webtoonCount = (anilist.trends || []).filter((t) => t.source === 'webtoon').length;
  const count = (fn) => trends.filter(fn).length;
  return Response.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    markets: Object.fromEntries(['FR', 'UK', 'US'].map((m) => [m, count((t) => (t.markets || []).includes(m))])),
    families: { divertissement: count((t) => t.family === 'divertissement'), serie: count((t) => t.family === 'serie'), manga: count((t) => t.family === 'manga'), ip: count((t) => t.family === 'ip') },
    sources: {
      wikipedia: { ...status(wikipedia), date: wikipedia.date || null },
      // nouvelles séries de la semaine, mesurées sur Wikipédia (affichées avec la source Wikipédia)
      tv: { status: tvSeries.status, count: newSeries.length, note: tvSeries.note || '' },
      anilist: { status: anilist.status, count: (anilist.trends || []).length - webtoonCount, note: anilist.note || '' },
      webtoon: { status: anilist.status, count: webtoonCount, note: anilist.status === 'live' ? 'Séries WEBTOON publiées en anglais ou en français, repérées via AniList' : anilist.note || '' },
      youtube: status(youtube),
      // count : tendances confirmées sur TikTok / Reels / Shorts ; checked : tendances vérifiées
      oriane: orStats,
      // count : tendances du mur présentes dans les recherches tendance du jour ; curves : courbes d'intérêt obtenues
      google: gStats,
    },
    trends,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
