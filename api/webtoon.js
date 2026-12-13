/* ===========================================================================
   MEDIAWAN SIGNAL WALL — FOCUS WEBTOON
   GET /api/webtoon[?fresh=1]
   Les webtoons coréens et chinois lisibles officiellement en anglais ou en français (WEBTOON, Tapas, Tappytoon…),
   classés selon leur élan sur AniList (sans clé) : lecteurs qui les suivent, lecteurs gagnés en 7 jours,
   accélération par rapport à la semaine d'avant. Pour chaque série : thèmes (tags AniList), plateformes et langues,
   adaptation animée existante ou non, auteurs et contacts. Plus trois vues d'ensemble : thèmes, genres et
   plateformes qui gagnent des lecteurs cette semaine.
   Mêmes mesures que les webtoons du mur (fonctions partagées avec /api/trends). Aucune donnée personnelle envoyée.
   =========================================================================== */
import {
  getJson, cached, clamp, compact, REC, marketsText, stageOf, anilistMeasures, anilistContacts, cleanSynopsis,
} from './trends.js';
import { verifyTrends } from './verify.js';

const DAY = 86_400_000;
const FRAG = `fragment W on Media {
  id title { romaji english } format countryOfOrigin popularity averageScore status chapters genres siteUrl description(asHtml: false)
  startDate { year month day } coverImage { extraLarge large color } externalLinks { site url language type }
  tags { name rank category isMediaSpoiler isGeneralSpoiler }
  relations { edges { relationType node { type status title { romaji english } } } }
  staff(perPage: 4, sort: [RELEVANCE, ROLE]) { edges { role node { name { full } siteUrl } } }
  trends(sort: DATE_DESC, perPage: 25) { nodes { date popularity trending } }
}`;
const page = (alias, args) => `${alias}: Page(page: 1, perPage: 50) { media(sort: TRENDING_DESC, type: MANGA, isAdult: false, ${args}) { ...W } }`;
// deux requêtes en parallèle (taille maximale d'une requête AniList) : les plus en vogue toutes tailles confondues,
// les plus petites qui montent, la romance (sous-représentée dans les tendances AniList) et les webtoons chinois
const QUERIES = [
  `${FRAG}\nquery { ${page('kr', 'countryOfOrigin: "KR", popularity_greater: 800')} ${page('krSmall', 'countryOfOrigin: "KR", popularity_greater: 800, popularity_lesser: 40000')} }`,
  `${FRAG}\nquery { ${page('krRomance', 'countryOfOrigin: "KR", genre_in: ["Romance"], popularity_greater: 500')} ${page('cn', 'countryOfOrigin: "CN", popularity_greater: 800')} }`,
];

// applications de lecture officielles : seules leurs pages en anglais ou en français comptent (France, Royaume-Uni, États-Unis)
const PLATFORMS = [
  [/^webtoon$/i, 'WEBTOON'], [/^tapas/i, 'Tapas'], [/^tappytoon/i, 'Tappytoon'], [/^manta/i, 'Manta'], [/^lezhin/i, 'Lezhin'],
  [/^piccoma/i, 'Piccoma'], [/^webcomics/i, 'WebComics'], [/^inkr/i, 'INKR'], [/^comikey/i, 'Comikey'], [/^mangatoon/i, 'MangaToon'],
  [/^mangas\.io/i, 'Mangas.io'], [/^webnovel/i, 'Webnovel'], [/^lalatoon/i, 'Lalatoon'], [/^ono$/i, 'ONO'], [/^delitoon/i, 'Delitoon'],
  [/^verytoon/i, 'Verytoon'], [/^toomics/i, 'Toomics'], [/^pocket comics/i, 'Pocket Comics'], [/^bilibili comics/i, 'Bilibili Comics'],
  [/^izneo/i, 'izneo'], [/^azuki/i, 'Azuki'], [/^k manga/i, 'K MANGA'], [/^kakao/i, 'Kakao'],
];
// tags qui décrivent la forme ou le casting plutôt qu'un thème
const TAG_SKIP = new Set(['Full Color', 'Long Strip', 'Male Protagonist', 'Female Protagonist', 'Primarily Adult Cast', 'Primarily Male Cast',
  'Primarily Female Cast', 'Primarily Teen Cast', 'Primarily Child Cast', 'Ensemble Cast', 'Heterosexual', 'Adapted', 'Episodic']);
const TAG_SKIP_CAT = /^(Technical|Sexual Content|Demographic)$/;
const ORIGIN = { KR: 'Webtoon coréen', CN: 'Webtoon chinois', TW: 'Webtoon taïwanais' };
const BIG = 60_000; // au-delà, un succès installé : ses droits sont sans doute déjà sollicités

function platformLinks(m) {
  const out = [];
  (m.externalLinks || []).forEach((l) => {
    const p = PLATFORMS.find(([re]) => re.test(String(l.site || '').trim()));
    if (!p || !/^https?:\/\//i.test(l.url || '')) return;
    const lang = /french/i.test(l.language || '') ? 'FR' : !l.language || /english/i.test(l.language) ? 'EN' : null;
    if (!lang) return;
    let g = out.find((x) => x.name === p[1]);
    if (!g) { g = { name: p[1], links: [] }; out.push(g); }
    if (!g.links.some((x) => x.lang === lang)) g.links.push({ lang, url: l.url });
  });
  // WEBTOON d'abord, puis les plateformes lisibles en français
  return out.sort((a, b) => (b.name === 'WEBTOON') - (a.name === 'WEBTOON') || b.links.some((x) => x.lang === 'FR') - a.links.some((x) => x.lang === 'FR'));
}

function toItem(m) {
  const plats = platformLinks(m);
  const cover = m.coverImage?.extraLarge || m.coverImage?.large;
  if (!plats.length || !cover) return null;
  const ms = anilistMeasures(m);
  if (!ms) return null;
  const fr = plats.some((p) => p.links.some((l) => l.lang === 'FR'));
  const en = plats.some((p) => p.links.some((l) => l.lang === 'EN'));
  const markets = [...(fr ? ['FR'] : []), ...(en ? ['UK', 'US'] : [])];
  const animeEdge = (m.relations?.edges || []).find((e) => e.relationType === 'ADAPTATION' && e.node?.type === 'ANIME');
  const anime = animeEdge ? { status: animeEdge.node.status || '', title: animeEdge.node.title?.english || animeEdge.node.title?.romaji || '' } : null;
  const tropes = (m.tags || [])
    .filter((t) => !t.isMediaSpoiler && !t.isGeneralSpoiler && t.rank >= 50 && !TAG_SKIP.has(t.name) && !TAG_SKIP_CAT.test(t.category || ''))
    .slice(0, 5).map((t) => t.name);
  const authors = (m.staff?.edges || []).filter((e) => /story|art|original creator|author/i.test(e.role || ''))
    .map((e) => e.node?.name?.full).filter((n, i, a) => n && a.indexOf(n) === i).slice(0, 2);
  // à saisir : pas encore adapté, pas encore un succès installé, gagne au moins 5 % de lecteurs par semaine sans ralentir
  const grab = ms.weekly >= 0.05 && ms.velocity7d >= 0 && ms.adds7 >= 80;
  const tier = anime ? 'adapted' : ms.pop >= BIG ? 'big' : grab ? 'grab' : ms.adds7 > 0 && ms.velocity7d >= -10 ? 'watch' : 'flat';
  const started = m.startDate?.year ? Date.UTC(m.startDate.year, (m.startDate.month || 1) - 1, m.startDate.day || 1) : 0;
  const title = m.title.english || m.title.romaji;
  const origin = ORIGIN[m.countryOfOrigin] || 'Webtoon';
  const wt = plats.find((p) => p.name === 'WEBTOON');
  const primary = (wt || plats[0]).links;
  const url = (primary.find((l) => l.lang === 'FR') || primary[0]).url;
  const genres = (m.genres || []).slice(0, 2).join(', ');
  const stage = stageOf(ms.anomalyX);
  const sites = plats.slice(0, 3).map((p) => `${p.name} (${p.links.map((l) => l.lang).join('/')})`).join(', ');
  const rights = anime
    ? `Un animé existe déjà (${anime.status === 'NOT_YET_RELEASED' ? 'annoncé' : 'diffusé'}) : plutôt un projet avec l’éditeur qu’un rachat.`
    : ms.pop >= BIG ? 'Succès installé : ses droits audiovisuels sont sans doute déjà sollicités.'
      : 'Aucun animé ni adaptation connue : droits audiovisuels probablement libres.';
  // même forme qu'une tendance du mur (la page « Recommandation » s'ouvre dessus), plus le détail du focus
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
    url,
    cover,
    color: m.coverImage?.color || '',
    genres,
    contacts: anilistContacts(m, title, plats.flatMap((p) => p.links.map((l) => ({ site: p.name, url: l.url })))),
    description: cleanSynopsis(m.description, 320),
    descriptionLang: m.description ? 'en' : '',
    descriptionSource: m.description ? 'AniList' : '',
    measures: { velocity7d: ms.velocity7d, anomalyX: ms.anomalyX, creators: 0, platforms: [wt ? 'Webtoon' : 'AniList'], daysSinceT0: ms.daysSinceT0 },
    series: ms.series,
    why: `${origin}${genres ? ` (${genres})` : ''} qui ${stage} ${marketsText(markets)} : ${compact(ms.pop)} lecteurs le suivent, +${ms.adds7} en 7 jours${ms.velocity7d > 0 ? `, ${ms.velocity7d} % plus vite que la semaine d’avant` : ''}. Publié officiellement sur ${sites}. ${rights}`,
    evidence: [`${compact(ms.pop)} lecteurs suivis`, `+${ms.adds7} en 7 jours`, `Sortie officielle : ${sites}`],
    focus: {
      tier,
      readers: ms.pop,
      adds7: ms.adds7,
      weeklyPct: Math.round(ms.weekly * 1000) / 10,
      velocity7d: ms.velocity7d,
      // élan : part de lecteurs gagnée en une semaine, accélération (plafonnée), taille (une série qui a déjà un
      // public pèse plus qu'un lancement de la veille) et lecture possible en français
      momentum: Math.round(ms.weekly * (1 + clamp(ms.velocity7d, 0, 200) / 100) * (Math.log10(Math.max(1000, ms.pop)) / 4) * (fr ? 1.15 : 1) * 1000) / 1000,
      rating: m.averageScore || null,
      status: m.status || '',
      chapters: m.chapters || null,
      startYear: m.startDate?.year || null,
      isNew: started ? Date.now() - started < 365 * DAY : false,
      genres: m.genres || [],
      tropes,
      platforms: plats,
      fr,
      en,
      anime,
      authors,
      anilistUrl: m.siteUrl,
    },
  };
}

// thèmes, genres ou plateformes : séries, lecteurs gagnés en 7 jours et croissance de leur lectorat
// (lecteurs gagnés ÷ lecteurs d'il y a 7 jours) : un thème « monte » s'il croît plus vite que la moyenne
function aggregate(items, keysOf, min = 3) {
  const map = new Map();
  items.forEach((it) => keysOf(it).forEach((k) => {
    const g = map.get(k) || { name: k, titles: 0, adds7: 0, base: 0, grab: 0, examples: [] };
    g.titles += 1;
    g.adds7 += it.focus.adds7;
    g.base += Math.max(0, it.focus.readers - it.focus.adds7);
    if (it.focus.tier === 'grab') g.grab += 1;
    g.examples.push({ title: it.title, adds7: it.focus.adds7 });
    map.set(k, g);
  }));
  return [...map.values()].filter((g) => g.titles >= min)
    .map(({ base, ...g }) => ({
      ...g,
      growthPct: Math.round((g.adds7 / Math.max(1, base)) * 1000) / 10,
      examples: g.examples.sort((a, b) => b.adds7 - a.adds7).slice(0, 3).map((e) => e.title),
    }))
    .sort((a, b) => b.growthPct - a.growthPct || b.adds7 - a.adds7);
}

async function webtoonFocus() {
  const rs = await Promise.all(QUERIES.map((query) => getJson('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query }),
  }, 15_000).catch(() => null)));
  const ok = rs.filter((r) => r && r.ok && r.body?.data);
  if (!ok.length) {
    const st = rs.find((r) => r)?.status;
    return { status: 'error', note: st === 429 ? 'AniList limite les appels : réessayez dans une minute.' : `AniList injoignable${st ? ` (${st})` : ''}.`, items: [] };
  }
  const seen = new Set();
  const media = ok.flatMap((r) => Object.values(r.body.data).flatMap((p) => p?.media || [])).filter((m) => m && !seen.has(m.id) && seen.add(m.id));
  // vérification avant affichage (api/verify.js) : une série déjà adaptée en série télé ou en film (Wikidata),
  // pas seulement en animé, a ses droits audiovisuels cédés : elle passe dans les repères, recommandation corrigée
  let checked;
  try {
    checked = await verifyTrends(media.map(toItem).filter(Boolean));
  } catch {
    checked = null;
  }
  const verified = checked ? checked.trends.map((i) => (i.adaptation && i.focus.tier !== 'adapted'
    ? { ...i, focus: { ...i.focus, tier: 'adapted', screen: i.adaptation } }
    : i.adaptation ? { ...i, focus: { ...i.focus, screen: i.adaptation } } : i)) : media.map(toItem).filter(Boolean);
  // 100 séries : les repères (déjà adaptées, succès installés) et les plus dynamiques des autres
  const all = verified.sort((a, b) => b.focus.momentum - a.focus.momentum);
  const isRef = (i) => i.focus.tier === 'adapted' || i.focus.tier === 'big';
  const refs = all.filter(isRef).slice(0, 16);
  const items = [...all.filter((i) => !isRef(i)).slice(0, 100 - refs.length), ...refs]
    .sort((a, b) => b.focus.momentum - a.focus.momentum);
  const count = (t) => items.filter((i) => i.focus.tier === t).length;
  const adds = items.reduce((a, i) => a + Math.max(0, i.focus.adds7), 0);
  const base = items.reduce((a, i) => a + Math.max(0, i.focus.readers - i.focus.adds7), 0);
  return {
    status: 'live',
    partial: ok.length < QUERIES.length,
    at: Date.now(),
    kpis: {
      tracked: items.length,
      // gagnent des lecteurs plus vite que la semaine d'avant
      accelerating: items.filter((i) => i.focus.adds7 > 0 && i.focus.velocity7d > 0).length,
      grab: count('grab'),
      fr: items.filter((i) => i.focus.fr).length,
      adapted: count('adapted'),
      big: count('big'),
      readers7d: adds,
      growthPct: Math.round((adds / Math.max(1, base)) * 1000) / 10,
    },
    tropes: aggregate(items, (i) => i.focus.tropes).slice(0, 12),
    genres: aggregate(items, (i) => i.focus.genres).slice(0, 10),
    verification: checked ? { ...checked.stats, rejected: checked.rejected, pending: checked.pending } : { unreachable: ['vérification'] },
    platforms: aggregate(items, (i) => i.focus.platforms.map((p) => p.name), 1).map((g) => ({
      ...g,
      fr: items.filter((i) => i.focus.platforms.some((p) => p.name === g.name && p.links.some((l) => l.lang === 'FR'))).length,
      en: items.filter((i) => i.focus.platforms.some((p) => p.name === g.name && p.links.some((l) => l.lang === 'EN'))).length,
    })).sort((a, b) => b.titles - a.titles).slice(0, 10),
    items,
  };
}

export async function GET(request) {
  const url = new URL(request.url);
  const fresh = url.searchParams.get('fresh') === '1';
  let data;
  try {
    // relevé gardé 30 min (3 min minimum entre deux relevés) : AniList limite le nombre d'appels par minute
    data = await cached('webtoon-focus', 30 * 60_000, fresh, 3 * 60_000, () => webtoonFocus());
  } catch (err) {
    data = { status: 'error', note: err?.name === 'TimeoutError' ? 'AniList ne répond pas (délai dépassé).' : 'AniList injoignable.', items: [] };
  }
  return Response.json({ ok: data.status === 'live', ...data }, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
