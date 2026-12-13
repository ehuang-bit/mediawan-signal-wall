/* ===========================================================================
   MEDIAWAN SIGNAL WALL — VÉRIFICATION AVANT AFFICHAGE
   Chaque tendance repérée passe ces contrôles avant d'apparaître aux utilisateurs (mur, classement, Focus Webtoon) :
   1. Données : image, titre, mesures et recommandation présents.                       → écartée sinon
   2. Groupe : ce n'est pas déjà une production du groupe Mediawan.                       → écartée sinon
   3. Droits : la série n'est pas tirée d'une franchise qui existe déjà (personnage, BD, film, série ou jeu de plus
      de 10 ans, ou franchise déclarée) dont les droits appartiennent déjà à quelqu'un.  → écartée sinon (Garfield)
      Si Wikidata ne répond pas, une série repérée sur Wikipédia reste EN ATTENTE (pas affichée) jusqu'au
      prochain relevé : rien n'apparaît sans que ses droits aient été contrôlés.
   4. Créateur : une série YouTube vient d'un créateur indépendant, pas de la chaîne d'un média. → écartée sinon
   5. Recommandation : elle correspond à la situation réelle de l'œuvre.                  → ajustée sinon
      - série d'une chaîne française : distribution internationale plutôt qu'un remake en France
      - série maison d'une plateforme (production et diffusion dans le même groupe) : pas de rachat possible
      - série déjà distribuée, animé déjà diffusé en streaming en Occident
      - livre, manga ou webtoon déjà adapté en série ou en film, format déjà adapté en France (Wikidata)
   Source : le service de requêtes Wikidata (deux requêtes par relevé, sans clé ; réponses gardées 12 h).
   Les tendances importées à la main ne sont jamais écartées : leurs réserves sont signalées.
   Aucune donnée personnelle n'est envoyée.
   =========================================================================== */
const UA = 'MediawanSignalWall/1.1 (trend radar)';
const TTL = 12 * 3600_000;
const FRANCHISE_YEARS = 10; // œuvre d'origine plus ancienne : franchise installée
const SPARQL = 'https://query.wikidata.org/sparql?format=json&query=';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// le service limite les rafales (429) : nouvelles tentatives espacées, dans le temps accordé à la vérification
// (st.deadline) pour que la fonction Vercel ne dépasse pas sa durée maximale
async function sparql(query, st) {
  let last = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt) {
      if (st.deadline - Date.now() < attempt * 2000 + 3000) break;
      await sleep(attempt * 2000);
    }
    const budget = Math.min(20_000, st.deadline - Date.now());
    if (budget < 2000) { last = 'délai'; break; }
    try {
      const res = await fetch(`${SPARQL}${encodeURIComponent(query)}`, {
        headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/sparql-results+json' },
        signal: AbortSignal.timeout(budget),
      });
      if (res.ok) {
        const body = await res.json().catch(() => null);
        if (body?.results) return body.results.bindings;
        last = 'réponse illisible';
      } else {
        last = res.status;
        if (res.status !== 429 && res.status < 500) break;
      }
    } catch (err) {
      last = err?.name === 'TimeoutError' ? 'délai' : 'réseau';
    }
  }
  st.errors.push(`Wikidata : ${last}`);
  return null;
}

// réponses gardées 12 h par œuvre (une instance Vercel sert plusieurs Release)
const memo = new Map();
const recall = (key) => { const h = memo.get(key); return h && Date.now() - h.at < TTL ? h : null; };
const remember = (key, value) => { memo.set(key, { at: Date.now(), value }); return value; };

/* ------------------------------------------------------------------ listes de référence */
// sociétés du groupe Mediawan (à compléter au fil des acquisitions)
const MEDIAWAN = /mediawan|method animation|\bon (?:kids|animation)|palomar|leonine|plan b entertainment|drama republic|troisi[eè]me (?:œ|oe)il|lagard[eè]re studios|atlantique productions|gmt productions|chapter 2\b|black dynamite|make it happen studio|what['’]s up films|mon voisin productions/i;
// groupes médias : une série produite et diffusée par le même groupe est une série « maison »
const GROUPS = [
  ['Paramount', /paramount|nickelodeon|\bcbs\b|showtime|\bmtv\b|comedy central|pluto tv|skydance/i],
  ['Disney', /disney|\bhulu\b|\babc signature|\babc studios|\bfx\b|20th (?:century|television)|lucasfilm|marvel|pixar|national geographic/i],
  ['Warner Bros. Discovery', /warner|\bhbo\b|^max$|cartoon network|adult swim|discovery|\btnt\b|\btbs\b|hanna-barbera/i],
  ['Netflix', /netflix/i],
  ['Amazon', /amazon|prime video|\bmgm\b|freevee/i],
  ['Apple', /\bapple\b/i],
  ['NBCUniversal', /\bnbc|universal (?:television|content|studio)|peacock|dreamworks|\bbravo\b|usa network|\bsyfy\b/i],
  ['Sony', /\bsony\b|crunchyroll|funimation|aniplex/i],
  ['BBC', /\bbbc\b/i],
  ['ITV', /\bitv\b/i],
  ['Fox', /\bfox\b|\btubi\b/i],
  ['AMC Networks', /\bamc\b|acorn tv|shudder/i],
  ['Lionsgate', /lionsgate|\bstarz\b/i],
];
const groupOf = (s) => (GROUPS.find(([, re]) => re.test(String(s || ''))) || [''])[0];
const FR_NETWORK = /^(?:tf1|france ?[2345]|france\.?tv|canal ?\+|m6|arte|tmc|w9|6ter|c8|gulli|ocs|salto|okoo)\b/i;
// chaînes YouTube de médias, chaînes télé ou studios : pas des créateurs indépendants
const MEDIA_BRANDS = /\b(?:tf1|france ?tv|france ?(?:[2345]|info)|arte|canal ?\+|m6|w9|6ter|tmc|c8|cstar|gulli|bfm|rmc|netflix|prime video|disney|hbo|bbc|itv|channel 4|sky|paramount|nickelodeon|cartoon network|warner|universal|sony|mediawan|banijay|fremantle|studiocanal|gaumont|path[ée])\b/i;
// types Wikidata : œuvres et franchises (personnage, BD, film, série, jeu) et textes littéraires
const WORK_TYPES = new Set(['Q196600', 'Q838795', 'Q1004', 'Q14406742', 'Q21198342', 'Q5398426', 'Q11424', 'Q581714', 'Q15416',
  'Q95074', 'Q15632617', 'Q24856', 'Q7889', 'Q7058673', 'Q1259759', 'Q117467246', 'Q63952888', 'Q3297186', 'Q8274', 'Q562214']);
const LIT_TYPES = new Set(['Q7725634', 'Q8261', 'Q1667921', 'Q47461344', 'Q571', 'Q277759', 'Q49084']);
// personnages (BD, films, séries, animation) et franchises : une propriété intellectuelle qui a déjà un propriétaire,
// quel que soit son âge (les personnages littéraires, souvent tombés dans le domaine public, n'en font pas partie)
const IP_TYPES = new Set(['Q95074', 'Q15632617', 'Q1114461', 'Q15773347', 'Q15711870', 'Q15773317', 'Q196600', 'Q559618']);
// séries et films : une série qui « fait suite » (P155) à l'un d'eux en est la suite ou le dérivé
const AV_WORKS = new Set(['Q5398426', 'Q1259759', 'Q581714', 'Q117467246', 'Q63952888', 'Q526877', 'Q15416', 'Q11424', 'Q202866', 'Q20650540', 'Q24856']);
// adaptations à l'écran
const AV_TYPES = new Map([
  ['Q5398426', 'série'], ['Q1259759', 'mini-série'], ['Q581714', 'série animée'], ['Q117467246', 'série animée'],
  ['Q63952888', 'série animée'], ['Q1047299', 'animé web'], ['Q526877', 'série web'], ['Q15416', 'programme télé'],
  ['Q11424', 'film'], ['Q202866', 'film d’animation'], ['Q20650540', 'film d’animation'], ['Q24856', 'saga de films'],
]);

/* ------------------------------------------------------------------ requêtes Wikidata */
// « Garfield (2026 TV series) » → l'article « Garfield » existe-t-il, et de quelle œuvre s'agit-il ?
function parseWikiUrl(url) {
  const m = String(url || '').match(/^https:\/\/([a-z]{2,3})\.wikipedia\.org\/wiki\/(.+)$/);
  if (!m) return null;
  let title;
  try { title = decodeURIComponent(m[2]).replace(/_/g, ' '); } catch { return null; }
  const d = title.match(/^(.+?)\s*\(([^)]+)\)$/);
  const bare = d ? d[1].trim() : '';
  // « Alien: Earth » → « Alien » : le titre avant les deux-points désigne souvent la franchise
  const prefix = ((bare || title).match(/^([^:]{3,}?)\s*:\s+\S/) || [])[1] || '';
  return { wiki: m[1], title, bare, prefix };
}
// adresse d'un article telle que Wikidata la range (encodage de MediaWiki)
const articleIri = (wiki, title) => `https://${wiki}.wikipedia.org/wiki/${encodeURIComponent(String(title).trim().replace(/ /g, '_'))
  .replace(/'/g, '%27').replace(/%3B/g, ';').replace(/%40/g, '@').replace(/%24/g, '$').replace(/%2C/g, ',').replace(/%2F/g, '/').replace(/%3A/g, ':')}`;

// œuvres liées : « basée sur » (P144), franchise (P8345), série mère (P179), œuvre précédente (P155) d'une fiche,
// et œuvre décrite par un article du même titre ; avec leur type, leur date et leurs créateurs.
// Résultat : clé (Qid ou adresse d'article) → [{ rel, base: { id, label, year, types, c170, cAuthor, cOther, inFr } }]
async function relatedWorks(qids, iris, st) {
  const out = new Map();
  const needQ = [];
  const needA = [];
  [...new Set(qids.filter((q) => /^Q\d+$/.test(q || '')))].forEach((q) => { const h = recall(`r|${q}`); if (h) out.set(q, h.value); else needQ.push(q); });
  [...new Set(iris.filter(Boolean))].forEach((a) => { const h = recall(`r|${a}`); if (h) out.set(a, h.value); else needA.push(a); });
  if (!needQ.length && !needA.length) return out;
  const vals = needQ.map((q) => `wd:${q}`).join(' ');
  const branches = [
    ...(needQ.length ? ['P144', 'P8345', 'P179', 'P155'].map((p) => `{ VALUES ?item { ${vals} } ?item wdt:${p} ?base . BIND("${p}" AS ?rel) BIND(STRAFTER(STR(?item), "entity/") AS ?key) }`) : []),
    needA.length ? `{ VALUES ?article { ${needA.map((a) => `<${a}>`).join(' ')} } ?article schema:about ?base . BIND("same" AS ?rel) BIND(STR(?article) AS ?key) }` : '',
  ].filter(Boolean).join(' UNION ');
  const rows = await sparql(`SELECT ?key ?rel ?base ?baseLabel ?type ?date ?c170 ?cAuthor ?cOther ?inFr WHERE {
    ${branches}
    OPTIONAL { ?base wdt:P31 ?type }
    OPTIONAL { ?base wdt:P571|wdt:P577|wdt:P580 ?date }
    BIND(EXISTS { ?base wdt:P170 [] } AS ?c170)
    BIND(EXISTS { ?base wdt:P50 [] } AS ?cAuthor)
    BIND(EXISTS { ?base wdt:P57|wdt:P58|wdt:P86|wdt:P162|wdt:P1431 [] } AS ?cOther)
    BIND(EXISTS { ?base wdt:P8345 [] } AS ?inFr)
    SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". }
  } LIMIT 5000`, st);
  if (!rows) { st.rights = false; return out; }
  const found = new Map();
  rows.forEach((b) => {
    const key = b.key.value;
    const id = b.base.value.split('/').pop();
    const list = found.get(key) || [];
    let r = list.find((x) => x.rel === b.rel.value && x.base.id === id);
    if (!r) {
      r = { rel: b.rel.value, base: { id, label: /^Q\d+$/.test(b.baseLabel?.value || '') ? '' : b.baseLabel?.value || '', year: null, types: [], c170: b.c170?.value === 'true', cAuthor: b.cAuthor?.value === 'true', cOther: b.cOther?.value === 'true', inFr: b.inFr?.value === 'true' } };
      list.push(r);
    }
    const type = b.type?.value.split('/').pop();
    if (type && !r.base.types.includes(type)) r.base.types.push(type);
    const y = b.date?.value ? parseInt(b.date.value.slice(0, 4), 10) : NaN;
    if (y > 0 && (!r.base.year || y < r.base.year)) r.base.year = y;
    found.set(key, list);
  });
  [...needQ, ...needA].forEach((k) => out.set(k, remember(`r|${k}`, found.get(k) || [])));
  return out;
}
// adaptations à l'écran d'une œuvre : par identifiant AniList (P8731, mangas et webtoons) ou par fiche Wikidata
// (livres, formats, séries). « fr » : adaptation produite en France.
async function adaptations(alIds, qids, st) {
  const out = new Map();
  const needAl = [];
  const needQ = [];
  [...new Set(alIds.filter((x) => /^\d+$/.test(x)))].forEach((id) => { const h = recall(`a|al:${id}`); if (h) out.set(`al:${id}`, h.value); else needAl.push(id); });
  [...new Set(qids.filter((x) => /^Q\d+$/.test(x || '')))].forEach((q) => { const h = recall(`a|${q}`); if (h) out.set(q, h.value); else needQ.push(q); });
  if (!needAl.length && !needQ.length) return out;
  // deux requêtes séparées (identifiants AniList, fiches Wikidata) : réunies, le service les exécute très lentement
  const ask = (head) => sparql(`SELECT ?src ?d ?dLabel ?type ?date ?fr WHERE {
    ${head}
    { ?d wdt:P144 ?w } UNION { ?w wdt:P4969 ?d }
    ?d wdt:P31 ?type .
    OPTIONAL { ?d wdt:P577 ?date } OPTIONAL { ?d wdt:P580 ?date }
    BIND(EXISTS { ?d wdt:P495 wd:Q142 } AS ?fr)
    SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". }
  } LIMIT 3000`, st);
  const [rowsAl, rowsQ] = await Promise.all([
    needAl.length ? ask(`VALUES ?al { ${needAl.map((x) => `"${x}"`).join(' ')} } ?w wdt:P8731 ?al . BIND(CONCAT("al:", ?al) AS ?src)`) : [],
    needQ.length ? ask(`VALUES ?w { ${needQ.map((q) => `wd:${q}`).join(' ')} } BIND(STRAFTER(STR(?w), "entity/") AS ?src)`) : [],
  ]);
  if (!rowsAl || !rowsQ) st.adaptations = false;
  const found = new Map();
  [...(rowsAl || []), ...(rowsQ || [])].forEach((b) => {
    const type = b.type?.value.split('/').pop();
    if (!AV_TYPES.has(type)) return;
    const a = { label: b.dLabel?.value || '', kind: AV_TYPES.get(type), year: b.date?.value ? Number(b.date.value.slice(0, 4)) : null, fr: b.fr?.value === 'true' };
    if (/^Q\d+$/.test(a.label)) a.label = '';
    const list = found.get(b.src.value) || [];
    if (!list.some((x) => x.label === a.label)) list.push(a);
    found.set(b.src.value, list);
  });
  // seules les réponses obtenues sont gardées : une requête sans réponse sera refaite au prochain relevé
  if (rowsAl) needAl.forEach((id) => out.set(`al:${id}`, remember(`a|al:${id}`, found.get(`al:${id}`) || [])));
  if (rowsQ) needQ.forEach((q) => out.set(q, remember(`a|${q}`, found.get(q) || [])));
  return out;
}

/* ------------------------------------------------------------------ lecture des fiches et des textes */
const hasType = (b, set) => b.types.some((q) => set.has(q));
const isLiterary = (b) => !!b && (hasType(b, LIT_TYPES) || (b.cAuthor && !b.c170 && !hasType(b, WORK_TYPES)));
const isWorkLike = (b) => !!b && (b.c170 || b.cAuthor || b.cOther || b.inFr || hasType(b, WORK_TYPES));
// « Produced by Nickelodeon Animation Studio and Alcon… » / « produite par … »
const producedBy = (text) => (String(text || '').match(/\bproduced by ([^.]+)\./i) || String(text || '').match(/\bproduite? par ([^.]+)\./i) || [])[1] || '';
// « based on the comic strip by Jim Davis » / « adaptée du roman de … »
const basedOn = (text) => {
  const m = String(text || '').match(/\b(?:based on|adapted from) (?:the |a |an )?([^.,;]+?)(?: by | from |[.,;])/i)
    || String(text || '').match(/\b(?:adapt[ée]e? (?:de|du|des)|inspir[ée]e? (?:de|du|des)) (?:la |le |les |l['’])?([^.,;]+)/i);
  return m ? m[1].trim().slice(0, 80) : '';
};
const names = (t, roles) => (t.contacts || []).filter((c) => roles.includes(c.role)).map((c) => c.name);
const listText = (arr) => (arr.length > 1 ? `${arr.slice(0, -1).join(', ')} et ${arr[arr.length - 1]}` : arr[0] || '');
const adaptText = (a) => `${a.kind}${a.label ? ` (« ${a.label} »${a.year ? `, ${a.year}` : ''})` : a.year ? ` (${a.year})` : ''}`;
const isManga = (t) => t.family === 'manga' || (t.source === 'wikipedia' && /manga|manhwa|webtoon/i.test(t.kind || ''));
// œuvre dont les droits d'adaptation sont en jeu (pas une personnalité ni une tendance à qualifier)
const isWork = (t) => (t.family === 'ip' || isManga(t)) && !/personnalit|tendance/i.test(t.kind || '');
const RIGHTS_FREE = /Aucun animé ni adaptation connue : droits audiovisuels probablement libres\.|Succès installé : ses droits audiovisuels sont sans doute déjà sollicités\./;

/* ------------------------------------------------------------------ contrôles */
const ok = (id, label) => ({ id, status: 'ok', label });
const adjusted = (id, label) => ({ id, status: 'adjusted', label });
const warn = (id, label) => ({ id, status: 'warn', label });

export async function verifyTrends(trends, opts = {}) {
  const warnOnly = !!opts.warnOnly;
  // budget : 20 s par défaut (le mur passe le temps qui lui reste avant sa limite de 60 s)
  const st = { rights: true, adaptations: true, errors: [], deadline: Date.now() + (opts.budgetMs || 20_000) };
  const year = new Date().getUTCFullYear();
  const wikiT = trends.filter((t) => t.source === 'wikipedia');
  const ytT = trends.filter((t) => t.source === 'youtube');
  const alId = (t) => (/^al-\d+$/.test(t.id || '') && t.family === 'manga' ? t.id.slice(3) : '');
  const parsed = new Map(wikiT.map((t) => [t.id, parseWikiUrl(t.url)]));
  const bareIri = (t) => { const p = parsed.get(t.id); return p && p.bare ? articleIri(p.wiki, p.bare) : ''; };
  const prefixIri = (t) => { const p = parsed.get(t.id); return p && p.prefix ? articleIri(p.wiki, p.prefix) : ''; };
  const ytIri = (t) => (String(t.title || '').length >= 4 ? articleIri((t.markets || [])[0] === 'FR' ? 'fr' : 'en', t.title) : '');

  // deux requêtes en parallèle : œuvres liées (droits) et adaptations à l'écran (recommandations)
  const [rel, adapt] = await Promise.all([
    wikiT.length || ytT.length
      ? relatedWorks(wikiT.map((t) => t.qid), [...wikiT.map(bareIri), ...wikiT.map(prefixIri), ...ytT.map(ytIri)], st).catch(() => { st.rights = false; return new Map(); })
      : new Map(),
    adaptations(trends.map(alId).filter(Boolean), wikiT.filter((t) => t.category !== 'Animation').map((t) => t.qid), st)
      .catch(() => { st.adaptations = false; return new Map(); }),
  ]);
  const old = (b) => !!(b && b.year && b.year <= year - FRANCHISE_YEARS);

  const kept = [];
  const rejected = [];
  const pending = [];
  let nAdjusted = 0;
  for (const t0 of trends) {
    const t = { ...t0 };
    const checks = [];
    let reject = '';
    let rejectId = '';
    let hold = '';
    const refuse = (id, why) => { if (!reject) { reject = why; rejectId = id; } };

    // données
    const m = t.measures || {};
    if (!t.cover || String(t.title || '').trim().length < 2 || !Number.isFinite(Number(m.velocity7d)) || !Number.isFinite(Number(m.anomalyX)) || !t.rec?.head) {
      refuse('data', 'Données incomplètes : image, titre, mesures ou recommandation manquants.');
    } else checks.push(ok('data', 'Données complètes : image, mesures et recommandation présentes'));

    // groupe Mediawan
    const prod = producedBy(t.description);
    const ours = [...names(t, ['production', 'producer', 'studio', 'distributor', 'creator']), prod, t.source === 'youtube' ? t.artist : '']
      .find((n) => n && MEDIAWAN.test(n));
    if (ours) refuse('group', `Déjà dans le groupe Mediawan (${ours.slice(0, 60)}) : rien à acquérir.`);
    else checks.push(ok('group', 'Pas une production du groupe Mediawan'));

    // créateur indépendant (séries YouTube) et titre d'une œuvre existante
    if (t.source === 'youtube') {
      if (MEDIA_BRANDS.test(t.artist || '')) refuse('creator', `Série publiée par la chaîne d’un média (${t.artist}), pas par un créateur indépendant.`);
      else checks.push(ok('creator', `Créateur indépendant (${t.artist || 'chaîne YouTube'}) : il détient les droits de sa série`));
      const same = (rel.get(ytIri(t)) || []).find((r) => r.rel === 'same');
      if (same && isWorkLike(same.base) && !isLiterary(same.base) && old(same.base)) checks.push(warn('rights', `Même titre qu’une œuvre existante, « ${same.base.label} » (${same.base.year}) : vérifier que la série n’en reprend pas les personnages`));
    }

    // droits : la série vient-elle d'une franchise existante ? (œuvres repérées sur Wikipédia)
    const netName = t.network || names(t, ['broadcaster'])[0] || '';
    const netGroup = groupOf(netName);
    const prodGroup = groupOf([...names(t, ['production', 'producer', 'studio']), prod].join(' · '));
    const inhouse = netGroup && prodGroup === netGroup ? netGroup : '';
    let origin = '';
    if (t.source === 'wikipedia') {
      const links = [
        ...(rel.get(t.qid) || []),
        ...[bareIri(t), prefixIri(t)].flatMap((k) => (k ? rel.get(k) || [] : [])).filter((r) => r.base.id !== t.qid),
      ];
      const season = /saison/i.test(t.kind || '');
      let franchise = null;
      for (const r of links) {
        if (franchise) break;
        const b = r.base;
        const ip = hasType(b, IP_TYPES);
        if (r.rel === 'P8345' || (ip && r.rel !== 'same')) franchise = { name: b.label, year: b.year };
        else if (r.rel === 'P155' && !season && hasType(b, AV_WORKS)) franchise = { name: b.label, year: b.year, suite: true };
        else if (r.rel === 'P179' || r.rel === 'P155') {
          if (old(b)) franchise = { name: b.label, year: b.year, suite: true };
          else origin = origin || `Suite de « ${b.label} »${b.year ? ` (${b.year})` : ''}`;
        } else if (r.rel === 'P144') {
          if (!isLiterary(b) && old(b)) franchise = { name: b.label, year: b.year };
          else origin = origin || `Adaptation de « ${b.label} »`;
        } else if (r.rel === 'same') {
          if ((ip || isWorkLike(b)) && !isLiterary(b) && old(b)) franchise = { name: b.label || parsed.get(t.id)?.bare, year: b.year };
          else if (isLiterary(b)) origin = origin || `Adaptation de « ${b.label} »`;
        }
      }
      if (!origin && basedOn(t.description)) origin = `Adaptation de « ${basedOn(t.description)} »`;
      if (franchise) {
        const fname = franchise.name || parsed.get(t.id)?.prefix || parsed.get(t.id)?.bare || '';
        refuse('rights', `${franchise.suite ? 'Fait suite à' : 'Tirée de'} ${fname ? `« ${fname} »` : 'une œuvre existante'}${franchise.year ? ` (${franchise.year})` : ''}, une franchise qui existe déjà : ses droits appartiennent à son propriétaire${inhouse ? `, et la série est produite par le groupe ${inhouse} pour sa propre plateforme` : ''}. Rien à racheter, ce n’est pas un signal faible.`);
      } else if (!st.rights) {
        hold = 'Droits non contrôlés : Wikidata n’a pas répondu à temps. La tendance sera publiée au prochain relevé si elle passe le contrôle.';
      } else {
        checks.push(ok('rights', origin
          ? `${origin} : pas une franchise installée, les droits d’origine sont chez le producteur de la série`
          : 'Aucune franchise existante repérée (Wikidata, article du même titre)'));
      }
    }

    // recommandation : correspond-elle à la situation réelle de l'œuvre ?
    if (!reject) {
      const dist = names(t, ['distributor']);
      const ad = t.source === 'wikipedia' ? adapt.get(t.qid) : alId(t) ? adapt.get(`al:${alId(t)}`) : null;
      const screen = (ad || []).filter((a) => !a.year || a.year <= year + 2).sort((a, b) => (a.year || 9999) - (b.year || 9999));
      const frVersion = screen.find((a) => a.fr);
      if (t.source === 'wikipedia' && t.family === 'serie' && FR_NETWORK.test(netName)) {
        t.rec = {
          pole: 'Mediawan Rights',
          format: 'Distribution internationale',
          head: dist.length
            ? `Série française déjà distribuée par ${listText(dist)} : viser plutôt la vente du format à l’étranger avec le producteur.`
            : 'Série française : proposer au producteur de la distribuer à l’international, ou d’en vendre le format à l’étranger.',
        };
        checks.push(adjusted('reco', `Recommandation ajustée : série d’une chaîne française (${netName}), un remake en France n’a pas de sens`));
      } else if (t.source === 'wikipedia' && inhouse && t.category === 'Animation') {
        refuse('reco', `Série d’animation maison de ${inhouse} (produite et diffusée par le groupe) : ni droits de diffusion ni coproduction à prendre.`);
      } else if (t.source === 'wikipedia' && inhouse && t.family === 'serie') {
        t.rec = { pole: 'Mediawan Rights', format: 'Adaptation française', head: `Série maison de ${inhouse}, qui la produit et la diffuse : pas de rachat possible. Seule une adaptation française peut se négocier, directement avec ${inhouse}${/^Adaptation/.test(origin) ? ' et les ayants droit de l’œuvre d’origine' : ''}.` };
        checks.push(adjusted('reco', `Recommandation ajustée : série produite et diffusée par ${inhouse}`));
      } else if (t.source === 'wikipedia' && frVersion && (t.family === 'serie' || t.family === 'divertissement')) {
        t.rec = { pole: 'Mediawan Rights', format: 'Veille (Italie, Allemagne)', head: `Une version française existe déjà (${adaptText(frVersion)}) : l’option française est prise. À suivre seulement pour une version italienne (Palomar) ou allemande (Leonine).` };
        checks.push(adjusted('reco', `Recommandation ajustée : version française déjà produite (${adaptText(frVersion)})`));
      } else if (t.source === 'wikipedia' && t.family === 'serie' && dist.length) {
        t.rec = { ...t.rec, head: `Déjà distribuée par ${listText(dist)} : viser les droits de remake ou d’adaptation française auprès du producteur.` };
        checks.push(adjusted('reco', `Recommandation ajustée : distribution déjà confiée à ${listText(dist)}`));
      } else if (t.source === 'anilist' && t.category === 'Animation' && dist.length) {
        t.rec = { ...t.rec, head: `Déjà diffusé en streaming par ${listText(dist)} : ces droits-là sont pris. Restent à vérifier auprès du comité de production les droits télé en France, le doublage ou une coproduction de la suite.` };
        checks.push(adjusted('reco', `Recommandation ajustée : déjà diffusé en streaming par ${listText(dist)}`));
      } else if (isWork(t) && screen.length) {
        const a = screen[0];
        t.adapted = true;
        t.adaptation = { kind: a.kind, label: a.label, year: a.year };
        t.rec = isManga(t)
          ? { pole: 'Mediawan Kids & Family', format: 'Projet avec l’auteur ou l’éditeur', head: `Déjà adapté en ${adaptText(a)} : les droits audiovisuels sont déjà cédés. Plutôt un projet avec l’éditeur (animation, spin-off) qu’un rachat.` }
          : { pole: 'Mediawan Rights', format: 'Distribution de l’adaptation', head: `Déjà adapté en ${adaptText(a)} : les droits audiovisuels sont cédés. Voir plutôt la distribution de l’adaptation ou les autres livres de l’auteur.` };
        if (t.why && RIGHTS_FREE.test(t.why)) t.why = t.why.replace(RIGHTS_FREE, `Déjà adapté en ${adaptText(a)} : droits audiovisuels déjà cédés.`);
        checks.push(adjusted('reco', `Recommandation ajustée : déjà adapté en ${adaptText(a)} (Wikidata)`));
      } else if (isWork(t)) {
        const known = t.source === 'wikipedia' ? adapt.has(t.qid) : adapt.has(`al:${alId(t)}`);
        if (t.adapted) checks.push(ok('reco', 'Un animé existe déjà (AniList) : la recommandation vise un projet commun, pas un rachat'));
        else if (known) checks.push(ok('reco', 'Aucune adaptation en série ou en film trouvée (AniList, Wikidata) : droits audiovisuels probablement libres'));
        else checks.push(warn('reco', 'Adaptations non vérifiées : Wikidata n’a pas répondu à temps'));
      } else {
        checks.push(ok('reco', 'Recommandation cohérente avec la situation de l’œuvre'));
      }
    }

    // tendance importée par l'équipe : jamais écartée ni retenue, ses réserves sont signalées
    if (warnOnly && reject) { checks.push(warn(rejectId, reject)); reject = ''; }
    if (warnOnly && hold) { checks.push(warn('rights', hold)); hold = ''; }
    const brief = { id: t.id, title: t.title, source: t.source, kind: t.kind || '', cover: t.cover || '', url: t.url || '', market: t.market || '' };
    if (reject) { rejected.push({ ...brief, check: rejectId, reason: reject }); continue; }
    if (hold) { pending.push({ ...brief, check: 'rights', reason: hold }); continue; }
    if (checks.some((c) => c.status === 'adjusted')) nAdjusted += 1;
    t.verification = { at: new Date().toISOString(), checks };
    kept.push(t);
  }
  return {
    trends: kept,
    rejected,
    pending,
    stats: {
      checked: trends.length,
      kept: kept.length,
      rejected: rejected.length,
      pending: pending.length,
      adjusted: nAdjusted,
      warned: kept.filter((t) => t.verification.checks.some((c) => c.status === 'warn')).length,
      unreachable: [!st.rights && 'Wikidata (droits)', !st.adaptations && 'Wikidata (adaptations)'].filter(Boolean),
      errors: [...new Set(st.errors)].slice(0, 4),
    },
  };
}
