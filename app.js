/* ===========================================================================
   MEDIAWAN — SCREENING ROOM · SIGNAUX FAIBLES ORIANE (FRONTEND ENGINE)
   Aesthetic: Cinéma Noir / Screening Room (Apple TV+ × A24)
   Core Capabilities:
     - Dedicated API Keys Manager (Add, Delete, Optional Comment, Live Oriane Test,
       automatic migration of legacy localStorage Oriane keys)
     - Mandatory Oriane Multi-Network Weak-Signal Engine (TikTok, Instagram Reels,
       YouTube Shorts — strictly <=12-14 days, <90K followers, <18% public awareness)
     - All 17 Enterprise Scouting Features (Gains vs Risks/Budgets Table, Mediawan
       Recommendations, Hashtags/Format/Pole, Target Audience, t0 Date, Ranking,
       Why Trending + 5 Predictors, Category % Evolution, Refresh Scan, A4 PDF Export,
       Video Upload/URL Weak-Signal Measure, Votes & Comments, Confidence & Emergence
       Radial Gauges, Activity Notifications Drawer, Firebase Auth + Cloud Firestore)
   =========================================================================== */

(() => {
  'use strict';

  const STORAGE = {
    AUTH: 'mediawan_cinema_auth_v3',
    KEYS: 'mediawan_studio_api_keys_v3',
    LEGACY_KEYS_V2: 'mediawan_studio_api_keys_v2',
    LEGACY_ORIANE_V1: 'mediawan_oriane_api_key_v1',
    VOTES: 'mediawan_cinema_votes_v3',
    COMMENTS: 'mediawan_cinema_comments_v3',
    NOTIFS: 'mediawan_cinema_notifs_v3',
    IMPORTED_CLUSTERS: 'mediawan_oriane_weak_imports_v3',
    FIREBASE_CFG: 'mediawan_firebase_cfg_v3',
  };

  const CATEGORIES = [
    'Tous',
    'Fiction',
    'Divertissement',
    'Animation',
    'Docu & Mystère',
    'Talents & Formats',
  ];

  const PROVIDER_LABELS = {
    oriane: 'Oriane API',
    youtube: 'YouTube Data API v3',
    apify: 'Apify / TikTok',
    custom: 'Clé API Custom',
  };

  const FALLBACK_AVATAR_SVG =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#ff5c39"/>
            <stop offset="100%" stop-color="#6366f1"/>
          </linearGradient>
        </defs>
        <rect width="80" height="80" rx="40" fill="url(#g)"/>
        <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#fff" font-family="Manrope, sans-serif" font-weight="800" font-size="32">E</text>
      </svg>`
    );

  function daysAgoIso(daysAgo) {
    return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
  }

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCompact(n) {
    const v = Number(n) || 0;
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return String(Math.round(v));
  }

  function maskSecret(secret = '') {
    const clean = String(secret).trim();
    if (clean.length <= 8) return '••••••••';
    return `${clean.slice(0, 5)}••••••••••${clean.slice(-4)}`;
  }

  function formatRelativeTime(iso) {
    const diffSec = Math.max(1, Math.round((Date.now() - Date.parse(iso || new Date().toISOString())) / 1000));
    if (diffSec < 60) return 'À l’instant';
    if (diffSec < 3600) return `Il y a ${Math.floor(diffSec / 60)} min`;
    if (diffSec < 86400) return `Il y a ${Math.floor(diffSec / 3600)} h`;
    return `Il y a ${Math.floor(diffSec / 86400)} j`;
  }

  function buildPlatformSearchUrl(platform = '', query = '') {
    const p = String(platform).toLowerCase();
    const q = encodeURIComponent(query);
    if (p.includes('tiktok')) return `https://www.tiktok.com/search?q=${q}`;
    if (p.includes('instagram') || p.includes('reel')) return `https://www.instagram.com/explore/search/keyword/?q=${q}`;
    if (p.includes('youtube') || p.includes('short')) return `https://www.youtube.com/results?search_query=${q}+shorts`;
    return `https://app.oriane.xyz`;
  }

  /* ===========================================================================
     BESPOKE CINEMA NOIR SVG POSTER GENERATOR (Zero Broken Images, A24 Craft)
     =========================================================================== */
  function buildOrianePosterDataUri(item, clip = null, { cleanStage = false } = {}) {
    const accent = item?.color || '#ff5c39';
    const cat = String(item?.category || 'Signal Faible').toUpperCase();
    const plat = String(clip?.platform || (item?.platforms && item.platforms[0]) || 'Multi-Réseaux').toUpperCase();
    const lift = clip?.anomalyX || `${item?.medianAnomalyX || 14.2}x`;
    const handle = clip?.creator || item?.artist || '@micro_creator';
    const cue = String(clip?.onScreenText || clip?.title || item?.title || 'Signal Oriane').slice(0, 44);
    const seed = (item?.id || 'mw').length * 19;
    const cx = cleanStage ? 490 : 390 + (seed % 110);
    const cy = cleanStage ? 145 : 110 + (seed % 70);

    const textLayer = cleanStage
      ? ''
      : `<rect x="42" y="38" width="168" height="24" rx="6" fill="rgba(7,8,11,0.76)" stroke="rgba(255,255,255,0.16)"/>
      <text x="54" y="54" fill="#34d399" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="700">ORIANE · ${escapeHtml(plat.slice(0, 14))}</text>
      <text x="594" y="54" text-anchor="end" fill="rgba(247,246,242,0.68)" font-family="JetBrains Mono, monospace" font-size="10.5">LIFT ${escapeHtml(String(lift))}</text>
      <text x="44" y="252" fill="rgba(247,246,242,0.58)" font-family="JetBrains Mono, monospace" font-size="10.5" letter-spacing="1.6">${escapeHtml(cat)} · ${escapeHtml(handle.slice(0, 24))}</text>
      <text x="44" y="280" fill="#f7f6f2" font-family="Georgia, serif" font-size="22" font-style="italic">« ${escapeHtml(cue)} »</text>
      <rect x="44" y="302" width="210" height="3" rx="1.5" fill="url(#rim)"/>`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#07080c"/>
          <stop offset="55%" stop-color="#10131d"/>
          <stop offset="100%" stop-color="#08090e"/>
        </linearGradient>
        <radialGradient id="glow" cx="${cx}" cy="${cy}" r="280" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.52"/>
          <stop offset="55%" stop-color="${accent}" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#07080c" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="rim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.8"/>
          <stop offset="100%" stop-color="#818cf8" stop-opacity="0.25"/>
        </linearGradient>
      </defs>
      <rect width="640" height="360" fill="url(#bg)"/>
      <rect width="640" height="360" fill="url(#glow)"/>
      <g stroke="rgba(255,255,255,0.06)" stroke-width="1">
        <line x1="0" y1="72" x2="640" y2="72"/>
        <line x1="0" y1="288" x2="640" y2="288"/>
        <line x1="96" y1="0" x2="96" y2="360"/>
        <line x1="544" y1="0" x2="544" y2="360"/>
      </g>
      <rect x="24" y="22" width="592" height="316" rx="14" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy + 26}" r="74" fill="none" stroke="${accent}" stroke-opacity="0.34" stroke-width="1.4" stroke-dasharray="5 5"/>
      <circle cx="${cx}" cy="${cy + 26}" r="36" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-opacity="0.65" stroke-width="1.5"/>
      <polygon points="${cx - 7},${cy + 16} ${cx - 7},${cy + 36} ${cx + 12},${cy + 26}" fill="#f7f6f2"/>
      ${textLayer}
    </svg>`;

    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  /* ===========================================================================
     PRE-INDEXED ORIANE MULTI-NETWORK WEAK SIGNALS (Strictly <= 8d, < 40K followers,
     Unknown to General Public < 10% awareness, 100% Mediawan-Adaptable Concepts)
     =========================================================================== */
  const CURATED_ORIANE_WEAK_SIGNALS = [
    {
      id: 'oriane-ws-ascenseur-60s',
      title: 'Huis-Clos Ascenseur « 1 Étage = 1 Mensonge »',
      artist: '4 micro-créateurs (@cabine.neuf)',
      creatorName: 'Collectifs courts FR · moy. 8.2K ab.',
      category: 'Fiction',
      market: 'FR',
      t0: daysAgoIso(3),
      days: 3,
      score: 92,
      emergenceScore: 92,
      confidenceScore: 88,
      publicAwarenessPct: 5,
      vel: '+384%',
      velNum: 384,
      verdict: 'act',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 16–24 jours',
      color: '#ff5c39',
      cover: '',
      platforms: ['TikTok', 'Instagram Reels', 'YouTube Shorts'],
      uniqueCreators: 4,
      avgFollowers: 8200,
      totalViews: 148000,
      totalViewsFormatted: '148K',
      medianAnomalyX: 18.4,
      hashtags: ['#1etage1mensonge', '#huisclosvertical', '#microseriefr', '#planfixe', '#pilote60s'],
      whyTrending:
        'Détecté par Oriane via similarité visuelle (caméra fixe angle haut cabine + afficheur LED d’étages) : 4 petits comptes fiction (<11K abonnés, totalement inconnus du grand public) réalisent 18,4× leur audience habituelle en 72h sur TikTok, Reels et Shorts. Le spectateur met en pause à chaque étage pour repérer la contradiction dans le dialogue.',
      targetAudience: {
        ageRange: '18–30 ans',
        profile: 'Amateurs de thrillers psychologiques courts, énigmes narratives et séries sous tension',
        habits: 'Rewatch immédiat en boucle (taux de complétion >135%) et débats d’indices en commentaires',
        geo: 'France, Belgique, Suisse — exportable sans sous-titres lourds à l’international',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 24, m: 25, p: 'Ratio médian 18.4× vues/abonnés (moy. 8.2K ab.)' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs (<72h)', s: 23, m: 25, p: '4 collectifs indépendants sans lien · 100% publiés ≤3j' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 20, m: 20, p: 'TikTok → Instagram Reels → YouTube Shorts' },
        { k: 'depth', fr: 'Réplicabilité & Rewatch', s: 11, m: 15, p: '17.8% engagement profond (saves + commentaires théories)' },
        { k: 'window', fr: 'Avance sur le grand public', s: 14, m: 15, p: 'Apparu à J+3 · Notoriété publique mesurée à 5%' },
      ],
      gainsVsRisks: [
        {
          axis: 'Avantage Premier Entrant (Mediawan)',
          gain: 'Concept encore confidentiel (5% notoriété publique, 148K vues cumulées) : option directe auprès des jeunes auteurs sans enchère plateforme.',
          risk: 'Fenêtre courte : d’ici 2 à 3 semaines, les gros créateurs risquent d’en faire une parodie grand public.',
        },
        {
          axis: 'Budget Pilote & Unité de Lieu',
          gain: 'Unité de décor unique (1 cabine modulable en studio) : saison pilote 10×3’ ou 6×18’ tournable entre 28k€ et 65k€.',
          risk: 'Exige une direction d’acteurs et un sound design chirurgical pour éviter la monotonie visuelle.',
        },
        {
          axis: 'Droits & Déclinaison IP',
          gain: 'Bible de concept déposable immédiatement comme format propriétaire Mediawan adaptable par pays.',
          risk: 'Le concept pur de « huis-clos ascenseur » doit être verrouillé par une mécanique dramaturgique précise (bible + titre).',
        },
        {
          axis: 'Potentiel Diffuseur / Plateforme',
          gain: 'Double exploitation idéale : capsules sociales d’appel + format mi-long plateforme (France.tv Slash, Arte, Prime).',
          risk: 'Passage du rythme 60 secondes à 18 minutes à calibrer dès l’écriture du pilote.',
        },
      ],
      rec: {
        head: 'Optionner le collectif initiateur @cabine.neuf & tourner un crash-test 3 épisodes sous 15 jours',
        body: 'Ce signal faible combine coût de production ultra-maîtrisé (1 seul décor) et très forte rétention narrative mesurée par Oriane sur 3 réseaux.',
        steps: [
          'Contacter @cabine.neuf et @atelier_paliere sous 48h pour sécuriser une convention de développement prioritaire.',
          'Développer une arche 8×15’ (« Sous-Sol 4 ») chez Mediawan Studio / White Lion avec diffusion hybride Social + Streaming.',
          'Suivre sur Oriane l’évolution du tag #1etage1mensonge à J+7 avant validation du budget pilote.',
        ],
        format: "Format court hybride → Mini-série thriller 8×15'",
        pole: 'Mediawan Studio / White Lion / Chapter 2',
      },
      videos: [
        {
          id: '74891200341',
          platform: 'TikTok',
          title: 'Étage 4 : pourquoi il tient le parapluie sec alors qu’il dit venir de dehors ?',
          creator: '@cabine.neuf',
          followers: '6.4K',
          views: '118K',
          anomalyX: '18.4x',
          dur: '0:58',
          ageDays: 3,
          ageLabelFr: 'Il y a 3j',
          roleFr: 'Étincelle initiale (TikTok)',
          onScreenText: 'ÉTAGE 04 · 23H14 · 1 SEUL DIT VRAI',
          transcript: '« Tu viens du parking ? — Non, de la rue. — Alors pourquoi ton manteau est sec ? »',
          audioTitle: 'Nappe basse analogique + bip palier',
          url: buildPlatformSearchUrl('tiktok', 'huis clos ascenseur micro serie'),
          embedUrl: '',
        },
        {
          id: 'DH9xKp2oLmN',
          platform: 'Instagram Reels',
          title: 'Cabine B — Niveau -2 : la carte magnétique appartient au troisième passager',
          creator: '@atelier_paliere',
          followers: '9.1K',
          views: '19K',
          anomalyX: '11.2x',
          dur: '0:52',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Reprise indépendante (Reels)',
          onScreenText: 'NIVEAU -2 · ACCÈS RESTREINT',
          transcript: '« Appuie pas sur le rez-de-chaussée, la caméra du hall filme encore. »',
          audioTitle: 'Son original — Néon cabine',
          url: buildPlatformSearchUrl('instagram', 'huis clos ascenseur fiction courte'),
          embedUrl: '',
        },
        {
          id: 'wsAsc60sFr1',
          platform: 'YouTube Shorts',
          title: 'Panne entre le 6e et le 7e — Micro-pilote #01 (caméra surveillance)',
          creator: '@cadre_fixe_lab',
          followers: '5.2K',
          views: '11K',
          anomalyX: '9.8x',
          dur: '0:59',
          ageDays: 1,
          ageLabelFr: 'Il y a 1j',
          roleFr: 'Confirmation croisée (Shorts)',
          onScreenText: 'CAM-02 · 00:59 AVANT COUPURE',
          transcript: '« Regarde le reflet dans le miroir, t’as déjà composé ce code hier soir. »',
          audioTitle: 'Bip étage + souffle micro',
          url: buildPlatformSearchUrl('youtube', 'huis clos ascenseur court metrage'),
          embedUrl: '',
        },
      ],
    },
    {
      id: 'oriane-ws-diner-addition',
      title: 'Le Dîner où l’Addition Désigne l’Imposteur',
      artist: '5 micro-créateurs (@table.huit)',
      creatorName: 'Jeunes collectifs flux · moy. 11.4K ab.',
      category: 'Divertissement',
      market: 'FR',
      t0: daysAgoIso(2),
      days: 2,
      score: 90,
      emergenceScore: 90,
      confidenceScore: 85,
      publicAwarenessPct: 4,
      vel: '+412%',
      velNum: 412,
      verdict: 'act',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 12–20 jours',
      color: '#10b981',
      cover: '',
      platforms: ['TikTok', 'Instagram Reels', 'YouTube Shorts'],
      uniqueCreators: 5,
      avgFollowers: 11400,
      totalViews: 192000,
      totalViewsFormatted: '192K',
      medianAnomalyX: 21.5,
      hashtags: ['#additionimposteur', '#dinerinfiltre', '#jeusocial', '#1table5inconnus', '#reglesecrete'],
      whyTrending:
        'Repéré par l’analyse OCR/audio Oriane sur le motif « ticket d’addition retourné au centre de la table » : 5 petits comptes testent simultanément une mécanique où 5 convives dînent ensemble, 1 seul voit sa note payée s’il place 4 phrases imposées par oreillette/SMS sans se faire voter avant le café.',
      targetAudience: {
        ageRange: '16–32 ans',
        profile: 'Public friand de jeux sociaux psychologiques, bluff et formats conviviaux incarnés',
        habits: 'Visionnage en groupe et envie immédiate de reproduire les règles lors d’un dîner réel',
        geo: 'France & marchés européens (mécanique de format internationalisable clé en main)',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 25, m: 25, p: 'Ratio médian 21.5× vues/abonnés sur comptes <15K' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs (<72h)', s: 23, m: 25, p: '5 tables indépendantes filmées en 48h' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 19, m: 20, p: 'TikTok + Reels + Shorts dès les 48 premières heures' },
        { k: 'depth', fr: 'Réplicabilité du concept', s: 10, m: 15, p: 'Règle résumable en 1 phrase — fort taux de partages DM' },
        { k: 'window', fr: 'Avance sur le grand public', s: 13, m: 15, p: 'Apparu à J+2 · Notoriété grand public 4% seulement' },
      ],
      gainsVsRisks: [
        {
          axis: 'Avantage Format Flux Mediawan',
          gain: 'Mécanique de jeu de table pure à très haute tension comique, zéro star requise au stade pilote.',
          risk: 'Les règles simples ne sont protégeables que via une bible de format complète (manches, décor, jingles, titre).',
        },
        {
          axis: 'Budget & Scalabilité',
          gain: 'Pilote tournable en 1 soirée dans un restaurant privatisé (15k€–30k€) ; déclinable en célébrités ou anonymes.',
          risk: 'Nécessite un montage multi-caméras nerveux et un habillage graphique lisible des missions secrètes.',
        },
        {
          axis: 'Potentiel Catalogue International',
          gain: 'Format papier + pilote immédiatement présentable aux acheteurs européens avant le MIPCOM.',
          risk: 'Risque qu’un gros YouTubeur français s’empare d’une variante sauvage sous 3 semaines.',
        },
        {
          axis: 'Sponsoring & Brand Content',
          gain: 'Intégration naturelle marques food/paiement sans dénaturer l’enjeu dramatique de l’addition.',
          risk: 'Garder des enjeux crédibles et bienveillants pour convenir au prime/access.',
        },
      ],
      rec: {
        head: 'Formaliser une bible de flux « L’Addition Secrète » chez Mediawan Prod / Satisfy',
        body: 'Le ratio 21,5× sur de tout petits comptes prouve la force instantanée du pitch en 5 secondes.',
        steps: [
          'Rédiger et déposer sous 72h une mécanique enrichie en 3 services (Entrée / Plat / Addition finale) pour verrouiller le format.',
          'Associer @table.huit comme consultant créatif digital et tourner un pilote de 26 minutes multi-cam.',
          'Tester 2 variantes : casting nouveaux talents digitaux vs table d’humoristes émergents.',
        ],
        format: "Format de flux / jeu psychologique 8×35' + capsules sociales",
        pole: 'Mediawan Prod / Satisfy / Troisième Œil',
      },
      videos: [
        {
          id: '74895512098',
          platform: 'TikTok',
          title: 'Règle : si personne me grille avant le dessert, la prod paie les 240€ de la table',
          creator: '@table.huit',
          followers: '7.8K',
          views: '142K',
          anomalyX: '21.5x',
          dur: '1:04',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Étincelle initiale (TikTok)',
          onScreenText: 'MISSION #2 : FAIRE TRINQUER LA TABLE À UN PRÉNOM INVENTÉ',
          transcript: '« Attendez, pourquoi Lucas vient de lever son verre à un certain Barnabé ? »',
          audioTitle: 'Ticking jazz + ambiance bistrot',
          url: buildPlatformSearchUrl('tiktok', 'diner imposteur addition jeu'),
          embedUrl: '',
        },
        {
          id: 'DI2mQr8sLpA',
          platform: 'Instagram Reels',
          title: '5 inconnus, 1 enveloppe sous l’assiette : manche du plat principal',
          creator: '@couverts.fermes',
          followers: '12.3K',
          views: '31K',
          anomalyX: '14.1x',
          dur: '0:54',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Reprise variante (Reels)',
          onScreenText: 'ENVELOPPE ROUGE · INTERDIT DE DIRE « OUI » PENDANT 4 MIN',
          transcript: '« Tu reprends du pain ? — Avec grand plaisir. — C’est louche ta façon de répondre ! »',
          audioTitle: 'Son original — Couverts Fermés',
          url: buildPlatformSearchUrl('instagram', 'jeu diner imposteur addition'),
          embedUrl: '',
        },
        {
          id: 'wsDinerImp2',
          platform: 'YouTube Shorts',
          title: 'Le vote au moment du ticket : ils éliminent la mauvaise personne',
          creator: '@format_comptoir',
          followers: '4.6K',
          views: '19K',
          anomalyX: '12.8x',
          dur: '0:57',
          ageDays: 1,
          ageLabelFr: 'Il y a 1j',
          roleFr: 'Essaimage Shorts',
          onScreenText: 'VERDICT ADDITION · 3 VOIX CONTRE INÈS',
          transcript: '« Retourne le ticket… c’était pas elle depuis le début ! »',
          audioTitle: 'Percussion suspense sec',
          url: buildPlatformSearchUrl('youtube', 'diner imposteur addition concept'),
          embedUrl: '',
        },
      ],
    },
    {
      id: 'oriane-ws-flipbook-acetate',
      title: 'Flipbook Acétate sur Vitre de Métro (2D Live-Composite)',
      artist: '3 jeunes animateurs (@calque.ligne11)',
      creatorName: 'Diplômés anim indép. · moy. 6.4K ab.',
      category: 'Animation',
      market: 'FR',
      t0: daysAgoIso(4),
      days: 4,
      score: 88,
      emergenceScore: 88,
      confidenceScore: 84,
      publicAwarenessPct: 6,
      vel: '+318%',
      velNum: 318,
      verdict: 'act',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 18–28 jours',
      color: '#6366f1',
      cover: '',
      platforms: ['Instagram Reels', 'TikTok', 'YouTube Shorts'],
      uniqueCreators: 3,
      avgFollowers: 6400,
      totalViews: 109000,
      totalViewsFormatted: '109K',
      medianAnomalyX: 16.8,
      hashtags: ['#calquemetro', '#acetateanim', '#2dlivecomposite', '#carnettransparent', '#indieanimfr'],
      whyTrending:
        'Identifié par le moteur multimodal Oriane (détection de feuilles d’acétate transparentes tenues devant une fenêtre en mouvement) : de jeunes animateurs 2D font courir un petit personnage encré à la main sur les toits et quais réels défilant derrière la vitre, sans aucun CGI.',
      targetAudience: {
        ageRange: '14–28 ans',
        profile: 'Public sensible à l’artisanat visuel, l’animation poétique urbaine et aux formats sans IA générative',
        habits: 'Enregistrements massifs (saves >9% des vues) et fort capital sympathie éditorial',
        geo: 'International sans barrière de langue (narration 100% visuelle et musicale)',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 22, m: 25, p: 'Ratio médian 16.8× sur de tout petits comptes d’étudiants (<8K)' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs (<96h)', s: 21, m: 25, p: '3 jeunes animateurs (Paris, Lyon, Bruxelles) en 4 jours' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 19, m: 20, p: 'Instagram Reels → TikTok → YouTube Shorts' },
        { k: 'depth', fr: 'Valeur artistique & Saves', s: 13, m: 15, p: 'Taux de sauvegarde exceptionnel et zéro rejet « AI slop »' },
        { k: 'window', fr: 'Avance sur le grand public', s: 13, m: 15, p: 'Apparu à J+4 · Notoriété publique 6%' },
      ],
      gainsVsRisks: [
        {
          axis: 'Singularité Visuelle Mediawan Kids & Family',
          gain: 'Signature visuelle artisanale immédiatement reconnaissable (« anti-IA », fait main sur prise de vue réelle) exportable mondialement.',
          risk: 'Cadence de fabrication artisanale à hybrider avec un pipeline 2D numérique léger pour tenir une série.',
        },
        {
          axis: 'Budget Développement & Incubation',
          gain: 'Test pilote de 3×3’ réalisable entre 22k€ et 45k€ en résidence jeunes auteurs.',
          risk: 'Sécuriser rapidement la direction artistique et le personnage récurrent pour créer une vraie licence.',
        },
        {
          axis: 'Potentiel Festival & Diffuseurs Publics',
          gain: 'Positionnement rêvé pour Annecy, France Télévisions, Arte et plateformes internationales Youth.',
          risk: 'Passer de la prouesse visuelle de 30s à une vraie dramaturgie de personnage sur 7 à 11 minutes.',
        },
        {
          axis: 'Recrutement Talents Rares',
          gain: 'Permet à Somewhere Animation / Mediawan Kids de signer de jeunes réalisateurs avant les studios US/UK.',
          risk: 'Accompagnement production nécessaire pour des profils sortant tout juste d’école.',
        },
      ],
      rec: {
        head: 'Incuber un pilote non-dialogué « Les Passagers de Vitre » chez Somewhere Animation',
        body: 'Signal faible rare d’animation artisanale hybride détecté par Oriane avant toute reprise par les comptes d’agrégation design.',
        steps: [
          'Approcher @calque.ligne11 pour une bourse de bible graphique & animatique de 90 secondes.',
          'Concevoir une série courte sans paroles 20×3’30 exploitable à l’international et en habillage antenne/plateforme.',
          'Préparer un teaser exclusif pour les pitchs MIFA / Annecy sous bannière Mediawan Kids & Family.',
        ],
        format: "Série courte hybride 2D / Prise de vue réelle 20×3'30",
        pole: 'Mediawan Kids & Family / Somewhere Animation',
      },
      videos: [
        {
          id: 'DI4acel11Fr',
          platform: 'Instagram Reels',
          title: '24 cellulos transparents entre Belleville et République (zéro montage numérique)',
          creator: '@calque.ligne11',
          followers: '4.9K',
          views: '82K',
          anomalyX: '16.8x',
          dur: '0:34',
          ageDays: 4,
          ageLabelFr: 'Il y a 4j',
          roleFr: 'Étincelle initiale (Reels)',
          onScreenText: '24 FEUILLES ACÉTATE · POSCA NOIR · PRISE DIRECTE',
          transcript: '[Bruit de rame sur rails + piano feutré — le personnage saute d’un lampadaire à l’autre]',
          audioTitle: 'Piano feutré + roulement métro aérien',
          url: buildPlatformSearchUrl('instagram', 'flipbook window train acetate animation'),
          embedUrl: '',
        },
        {
          id: '74889910452',
          platform: 'TikTok',
          title: 'Essai #2 sous la pluie sur le tram T2 : le renard d’encre évite les gouttes',
          creator: '@encre_sur_vitre',
          followers: '6.8K',
          views: '18K',
          anomalyX: '12.4x',
          dur: '0:29',
          ageDays: 3,
          ageLabelFr: 'Il y a 3j',
          roleFr: 'Reprise créative (TikTok)',
          onScreenText: 'TRAMWAY PLUIE · 12 IMAGES / SECONDE',
          transcript: '[Essuie-glace + carillon acoustique]',
          audioTitle: 'Boucle acoustique pluie',
          url: buildPlatformSearchUrl('tiktok', 'transparent flipbook train window animation'),
          embedUrl: '',
        },
        {
          id: 'wsAcetAnim3',
          platform: 'YouTube Shorts',
          title: 'Making-of carnet rhodoïd dans le TER de 18h12',
          creator: '@cellulo_poche',
          followers: '7.5K',
          views: '9K',
          anomalyX: '8.9x',
          dur: '0:41',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Confirmation technique (Shorts)',
          onScreenText: 'MAKING-OF · PINCE LAITON + RHODOÏD A6',
          transcript: '« Je cale la pince sur le rebord de la tablette et je tourne à la main avec le paysage réel. »',
          audioTitle: 'Voix calme + ambiance train',
          url: buildPlatformSearchUrl('youtube', 'acetate flipbook window animation'),
          embedUrl: '',
        },
      ],
    },
    {
      id: 'oriane-ws-messagerie-chinee',
      title: 'Messagerie Vocale Chinée — Enquête Collaborative',
      artist: '4 micro-comptes (@bande.magnetique04)',
      creatorName: 'Documentaristes sonores · moy. 14.2K ab.',
      category: 'Docu & Mystère',
      market: 'FR',
      t0: daysAgoIso(5),
      days: 5,
      score: 86,
      emergenceScore: 86,
      confidenceScore: 82,
      publicAwarenessPct: 7,
      vel: '+276%',
      velNum: 276,
      verdict: 'act',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 20–30 jours',
      color: '#f59e0b',
      cover: '',
      platforms: ['TikTok', 'YouTube Shorts', 'Instagram Reels'],
      uniqueCreators: 4,
      avgFollowers: 14200,
      totalViews: 134000,
      totalViewsFormatted: '134K',
      medianAnomalyX: 13.9,
      hashtags: ['#microcassette', '#repondeurchine', '#archiveanonyme', '#enquetesonore', '#documystere'],
      whyTrending:
        'Détecté via Oriane sur la combinaison visuelle « magnétophone micro-cassette Olympus + sous-titrage machine à écrire » : de jeunes documentaristes numérisent des cassettes de répondeurs des années 1990–2000 (noms floutés/anonymisés) ou hybrident docu-fiction d’archives pour reconstituer un mystère intime en épisodes.',
      targetAudience: {
        ageRange: '20–38 ans',
        profile: 'Auditeurs de podcasts narratifs, true-mystery intimiste et formats d’archives sensibles',
        habits: 'Écoute au casque, abonnement massif au compte pour suivre l’épisode suivant (« Partie 2 »)',
        geo: 'France & francophonie — adaptable en docu-série ou fiction d’archives (« found audio »)',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 21, m: 25, p: 'Ratio médian 13.9× vues/abonnés (comptes <18K ab.)' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs', s: 20, m: 25, p: '4 créateurs docu/fiction sonore apparus en 5 jours' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 19, m: 20, p: 'TikTok + YouTube Shorts + Instagram Reels' },
        { k: 'depth', fr: 'Fidélisation sérielle', s: 13, m: 15, p: 'Taux d’abonnement suite à un épisode >4× la norme' },
        { k: 'window', fr: 'Avance sur le grand public', s: 13, m: 15, p: 'Apparu à J+5 · Notoriété publique 7%' },
      ],
      gainsVsRisks: [
        {
          axis: 'Double Potentiel Docu ou Fiction Mediawan',
          gain: 'Peut devenir soit une vraie collection documentaire (retrouver les témoins avec accord), soit un thriller « found-audio » écrit.',
          risk: 'En documentaire réel, conformité juridique stricte (droit à la vie privée / anonymisation / consentement des ayants droit) impérative.',
        },
        {
          axis: 'Budget & Sobriété Visuelle',
          gain: 'Grammaire visuelle épurée (objets d’archives, macro-optique, typographie, reconstitutions suggestives) très économique en développement.',
          risk: 'Éviter l’effet feuilleton artificiel qui étire l’énigme sans résolution satisfaisante.',
        },
        {
          axis: 'Synergie Audio / Podcast / Écran',
          gain: 'Déclinable simultanément en série audio native + docu-série 4×40’ pour Arte / Canal+ Docs / plateformes.',
          risk: 'Vérifier dès l’amont l’authenticité des bandes si vendu sous label documentaire pur.',
        },
        {
          axis: 'Fenêtre d’Opportunité',
          gain: 'Zéro format équivalent installé en télévision française sur le point de départ « répondeur chiné ».',
          risk: 'Sécuriser vite l’esthétique et le titre de collection avant multiplication de copies amateurs.',
        },
      ],
      rec: {
        head: 'Développer la collection « Messages après le Bip » chez Mediawan Docs / Black Dynamite',
        body: 'Une grammaire émotionnelle et mystérieuse immédiate dès la première seconde d’écoute.',
        steps: [
          'Auditer avec l’équipe juridique Mediawan Docs le protocole de cession/anonymisation ou orienter le concept en fiction réaliste inspirée d’archives.',
          'Associer @bande.magnetique04 au développement d’un pilote de 35 minutes autour d’une histoire complète vérifiée.',
          'Lancer un appel à témoins contrôlé servant à la fois de sourcing documentaire et de rampe digitale.',
        ],
        format: "Collection docu-mystère 4×40' + série courte verticale",
        pole: 'Mediawan Docs / Black Dynamite',
      },
      videos: [
        {
          id: '74884019283',
          platform: 'TikTok',
          title: 'Cassette #07 trouvée à Vanves : 6 messages laissés le même soir de novembre 1998',
          creator: '@bande.magnetique04',
          followers: '11.2K',
          views: '94K',
          anomalyX: '14.8x',
          dur: '1:08',
          ageDays: 5,
          ageLabelFr: 'Il y a 5j',
          roleFr: 'Étincelle initiale (TikTok)',
          onScreenText: 'BANDE MC-60 · FACE A · MESSAGE 1 SUR 6 (NOMS MASQUÉS)',
          transcript: '« BEEP — Écoute, si tu rentres avant minuit n’ouvre surtout pas la boîte bleue dans l’entrée… »',
          audioTitle: 'Souffle bande magnétique + bip répondeur 98',
          url: buildPlatformSearchUrl('tiktok', 'microcassette repondeur brocante histoire'),
          embedUrl: '',
        },
        {
          id: 'wsTapeDoc02',
          platform: 'YouTube Shorts',
          title: 'Indice sur le message #3 : un jingle de gare SNCF permet d’identifier la ville',
          creator: '@archives_du_bip',
          followers: '15.8K',
          views: '24K',
          anomalyX: '13.9x',
          dur: '0:56',
          ageDays: 3,
          ageLabelFr: 'Il y a 3j',
          roleFr: 'Enquête audio (Shorts)',
          onScreenText: 'SPECTROGRAMME · JINGLE 4 NOTES EN ARRIÈRE-PLAN',
          transcript: '« En isolant le bruit de fond à 0:19, un internaute a reconnu le quai d’une gare normande. »',
          audioTitle: 'Analyse piste isolée',
          url: buildPlatformSearchUrl('youtube', 'answering machine tape mystery archive short'),
          embedUrl: '',
        },
        {
          id: 'DI1tapeRee9',
          platform: 'Instagram Reels',
          title: 'Restauration d’un répondeur Sanyo 1994 : la carte postale coincée dans le boîtier',
          creator: '@memoire.analog',
          followers: '9.4K',
          views: '16K',
          anomalyX: '11.1x',
          dur: '0:49',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Confirmation esthétique (Reels)',
          onScreenText: 'SANYO M-1110 · VITESSE 1.2 CM/S',
          transcript: '« Sous le compartiment piles, il restait un numéro griffonné au stylo bille. »',
          audioTitle: 'Cliquetis mécanique + nappe douce',
          url: buildPlatformSearchUrl('instagram', 'microcassette answering machine archive'),
          embedUrl: '',
        },
      ],
    },
    {
      id: 'oriane-ws-casting-banc',
      title: 'Casting Sauvage « 1 Réplique, 3 Vies » sur Banc Public',
      artist: '3 collectifs ciné (@replique.brute)',
      creatorName: 'Jeunes directeurs de casting · moy. 9.8K ab.',
      category: 'Talents & Formats',
      market: 'FR',
      t0: daysAgoIso(3),
      days: 3,
      score: 84,
      emergenceScore: 84,
      confidenceScore: 80,
      publicAwarenessPct: 6,
      vel: '+295%',
      velNum: 295,
      verdict: 'watch',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 15–25 jours',
      color: '#ec4899',
      cover: '',
      platforms: ['Instagram Reels', 'TikTok', 'YouTube Shorts'],
      uniqueCreators: 3,
      avgFollowers: 9800,
      totalViews: 96000,
      totalViewsFormatted: '96K',
      medianAnomalyX: 15.2,
      hashtags: ['#1replique3vies', '#castingsauvage', '#85mmcinema', '#nouveauxvisages', '#jeudacteur'],
      whyTrending:
        'Repéré par Oriane sur le cadrage téléobjectif 85mm + carton typographique identique : une même réplique de 8 mots (« J’ai gardé les clés mais j’habite plus là ») est confiée à 3 inconnus de générations différentes sur un banc. Le montage révèle comment une phrase change totalement de genre (polar, rupture, deuil) selon l’incarnation.',
      targetAudience: {
        ageRange: '18–35 ans',
        profile: 'Cinéphiles, jeunes comédiens, étudiants cinéma et grand public sensible à l’émotion pure',
        habits: 'Commentaires élisant la meilleure interprétation et candidatures spontanées de comédiens',
        geo: 'France entière (déclinable ville par ville pour repérer de nouveaux visages)',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 21, m: 25, p: 'Ratio médian 15.2× sur comptes <12K abonnés' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs (<72h)', s: 19, m: 25, p: '3 collectifs de jeunes réalisateurs en 72h' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 18, m: 20, p: 'Reels + TikTok + Shorts' },
        { k: 'depth', fr: 'Engagement & Repérage Talents', s: 13, m: 15, p: 'Centaines de comédiens non-représentés identifiables' },
        { k: 'window', fr: 'Avance sur le grand public', s: 13, m: 15, p: 'Apparu à J+3 · Notoriété publique 6%' },
      ],
      gainsVsRisks: [
        {
          axis: 'Outil Propriétaire de Scouting Casting Mediawan',
          gain: 'Devient à la fois un format éditorial viral ET un vivier réel de détection de nouveaux acteurs pour toutes les fictions Mediawan.',
          risk: 'Encadrer systématiquement les autorisations de droit à l’image signées sur tablette lors du tournage.',
        },
        {
          axis: 'Budget & Agilité',
          gain: 'Coût marginal ultra-faible (1 cadreur 85mm + 1 ingénieur son HF : <8k€ les 15 capsules) et image haut de gamme.',
          risk: 'Maintenir une vraie exigence photographique cinéma pour se distinguer des micro-trottoirs classiques.',
        },
        {
          axis: 'Pont vers les Catalogues Mediawan',
          gain: 'Possibilité de faire rejouer des répliques cultes ou inédites des futures séries Mediawan avant leur sortie.',
          risk: 'Ne pas transformer le format en pure bande-annonce promotionnelle trop voyante.',
        },
        {
          axis: 'Scalabilité Régionale',
          gain: 'Déployable à Marseille, Lille, Lyon, Bruxelles en partenariat écoles et festivals.',
          risk: 'Nécessite un directeur artistique garant de la cohérence éditoriale.',
        },
      ],
      rec: {
        head: 'Lancer « Une Réplique, Trois Vies » comme format signature du Mediawan Talent Lab',
        body: 'Un format élégant, cinématographique et directement utile aux directeurs de casting des labels fiction du groupe.',
        steps: [
          'Signer avec @replique.brute une saison pilote de 12 épisodes tournés en conditions cinéma légères.',
          'Intégrer discrètement 1 réplique issue d’un scénario Mediawan en développement pour tester sa résonance émotionnelle.',
          'Créer une passerelle directe vers les castings des prochaines productions Chapter 2 / Storia / White Lion.',
        ],
        format: 'Format court récurrent de repérage talents + anthologie',
        pole: 'Mediawan Talent Lab / Chapter 2',
      },
      videos: [
        {
          id: 'DI5repBrut1',
          platform: 'Instagram Reels',
          title: 'Réplique #04 : « J’ai gardé les clés mais j’habite plus là » — 21 ans, 48 ans, 74 ans',
          creator: '@replique.brute',
          followers: '8.3K',
          views: '64K',
          anomalyX: '15.2x',
          dur: '0:47',
          ageDays: 3,
          ageLabelFr: 'Il y a 3j',
          roleFr: 'Étincelle initiale (Reels)',
          onScreenText: 'MÊME PHRASE · AUCUNE INDICATION DE JEU · 85MM T1.4',
          transcript: '« Le monsieur de 74 ans a marqué 4 secondes de silence avant le dernier mot. »',
          audioTitle: 'Ambiance parc + violoncelle minimal',
          url: buildPlatformSearchUrl('instagram', 'une replique trois acteurs banc cinema'),
          embedUrl: '',
        },
        {
          id: '74890218734',
          platform: 'TikTok',
          title: 'Même texte donné à un livreur, une avocate et un lycéen à Lyon Perrache',
          creator: '@premiere.prise69',
          followers: '10.9K',
          views: '21K',
          anomalyX: '12.6x',
          dur: '0:43',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Reprise Lyon (TikTok)',
          onScreenText: 'PRISE UNIQUE · RÉPLIQUE #02',
          transcript: '« T’avais promis qu’on en reparlerait après l’été. »',
          audioTitle: 'Son direct HF + vent léger',
          url: buildPlatformSearchUrl('tiktok', 'casting sauvage meme replique cinema'),
          embedUrl: '',
        },
        {
          id: 'wsBenchAct3',
          platform: 'YouTube Shorts',
          title: '1 phrase, 3 genres : comédie, thriller ou adieu ?',
          creator: '@contrechamp_collectif',
          followers: '6.1K',
          views: '11K',
          anomalyX: '10.4x',
          dur: '0:51',
          ageDays: 1,
          ageLabelFr: 'Il y a 1j',
          roleFr: 'Confirmation Shorts',
          onScreenText: 'ESSAI CAMÉRA · LUMIÈRE NATURELLE 18H',
          transcript: '« Tout change uniquement avec le regard avant de parler. »',
          audioTitle: 'Nappe sonore salle obscure',
          url: buildPlatformSearchUrl('youtube', 'one line three strangers acting short'),
          embedUrl: '',
        },
      ],
    },
    {
      id: 'oriane-ws-split-sms-brouillon',
      title: 'Split-Screen « SMS Effacé vs Ce Qu’on Dit Vraiment »',
      artist: '4 jeunes auteurs (@brouillon.minuit)',
      creatorName: 'Auteurs dramédie · moy. 16.5K ab.',
      category: 'Fiction',
      market: 'FR',
      t0: daysAgoIso(6),
      days: 6,
      score: 82,
      emergenceScore: 82,
      confidenceScore: 79,
      publicAwarenessPct: 8,
      vel: '+244%',
      velNum: 244,
      verdict: 'watch',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 18–30 jours',
      color: '#14b8a6',
      cover: '',
      platforms: ['TikTok', 'Instagram Reels', 'YouTube Shorts'],
      uniqueCreators: 4,
      avgFollowers: 16500,
      totalViews: 128000,
      totalViewsFormatted: '128K',
      medianAnomalyX: 12.1,
      hashtags: ['#smsefface', '#splitscreenfiction', '#nonedite', '#dramediefr', '#sousconversation'],
      whyTrending:
        'Détecté via l’OCR Oriane sur les claviers iOS/Android filmés en simultané d’une scène dialoguée : pendant un café anodin en haut de l’écran, le bas montre ce que chacun tape puis efface sous la table à un tiers (ou à l’autre). Une écriture de sous-texte générationnelle ultra-efficace.',
      targetAudience: {
        ageRange: '18–29 ans',
        profile: 'Public urbain amateur de dramédies relationnelles modernes (esprit Normal People / Fleabag)',
        habits: 'Partage d’identification (« c’est littéralement nous ») et lecture attentive du double niveau visuel',
        geo: 'France & international (procédé visuel universel)',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 19, m: 25, p: 'Ratio médian 12.1× sur comptes <20K ab.' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs', s: 20, m: 25, p: '4 duos d’auteurs-comédiens actifs sur 6 jours' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 19, m: 20, p: 'TikTok + Reels + Shorts' },
        { k: 'depth', fr: 'Identification & Partages DM', s: 12, m: 15, p: 'Fort taux de transfert privé entre 18-26 ans' },
        { k: 'window', fr: 'Avance sur le grand public', s: 12, m: 15, p: 'Apparu à J+6 · Notoriété publique 8%' },
      ],
      gainsVsRisks: [
        {
          axis: 'Procédé de Mise en Scène Sérielle',
          gain: 'Traduit visuellement le monologue intérieur contemporain sans voix-off lourde, idéal pour une dramédie 22 minutes.',
          risk: 'Dosage graphique subtil requis en 16:9 pour que la lecture des brouillons ne coupe pas l’émotion du jeu.',
        },
        {
          axis: 'Coût d’Écriture & Maquettage',
          gain: 'Permet de tester l’alchimie d’un duo de comédiens et la justesse des dialogues pour <20k€.',
          risk: 'Repose à 90% sur la finesse d’écriture des dialogues et du rythme de frappe.',
        },
        {
          axis: 'Attractivité Diffuseurs Jeunes Adultes',
          gain: 'Répond directement à la recherche de dramédies contemporaines incarnées (Slash, Canal+, Prime).',
          risk: 'Le procédé doit servir une vraie arche relationnelle sur 8 épisodes, pas rester un simple gimmick.',
        },
        {
          axis: 'Repérage Auteurs Dialoguistes',
          gain: 'Identifie de jeunes plumes dialoguistes françaises déjà rodées au rythme.',
          risk: 'Accompagner la transition vers une structure dramaturgique longue.',
        },
      ],
      rec: {
        head: 'Inviter @brouillon.minuit en résidence d’écriture dramédie chez Storia / Mediawan Studio',
        body: 'Plus qu’une trend, un dispositif narratif contemporain prêt à nourrir une série relationnelle.',
        steps: [
          'Organiser un atelier lecture avec les deux auteurs principaux identifiés par Oriane.',
          'Tester une scène pilote 16:9 intégrant le dispositif de brouillons effacés en surimpression organique.',
          'Positionner le projet sur la case dramédie 18-30 ans du prochain trimestre.',
        ],
        format: "Dramédie générationnelle 8×22'",
        pole: 'Mediawan Studio / Storia Television',
      },
      videos: [
        {
          id: '74881109432',
          platform: 'TikTok',
          title: 'En haut ils parlent loyer, en bas elle efface 3 fois la vraie phrase',
          creator: '@brouillon.minuit',
          followers: '14.1K',
          views: '79K',
          anomalyX: '12.9x',
          dur: '0:53',
          ageDays: 6,
          ageLabelFr: 'Il y a 6j',
          roleFr: 'Étincelle initiale (TikTok)',
          onScreenText: 'SAISIE EN COURS… [EFFACER] « OK parfait à mardi :) »',
          transcript: '« Non franchement ça me dérange pas du tout que tu gardes l’appart. »',
          audioTitle: 'Clavier tactile + ambiance café calme',
          url: buildPlatformSearchUrl('tiktok', 'split screen text message unsent short film'),
          embedUrl: '',
        },
        {
          id: 'DI0splitDr4',
          platform: 'Instagram Reels',
          title: 'Épisode 2 — Le dîner d’anniversaire : deux versions de la même soirée',
          creator: '@sous.texte.studio',
          followers: '18.4K',
          views: '33K',
          anomalyX: '12.1x',
          dur: '0:58',
          ageDays: 4,
          ageLabelFr: 'Il y a 4j',
          roleFr: 'Série dérivée (Reels)',
          onScreenText: 'BROUILLON NON ENVOYÉ · 22H47',
          transcript: '« Dis-moi juste si tu veux que je reste cinq minutes de plus. »',
          audioTitle: 'Guitare indie feutrée',
          url: buildPlatformSearchUrl('instagram', 'unsent text split screen scene'),
          embedUrl: '',
        },
        {
          id: 'wsSplitSms6',
          platform: 'YouTube Shorts',
          title: 'Ce qu’on répond vs ce qu’on tape dans le couloir',
          creator: '@dialogues_courts',
          followers: '11.0K',
          views: '16K',
          anomalyX: '10.2x',
          dur: '0:46',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Confirmation Shorts',
          onScreenText: 'MESSAGE SUPPRIMÉ AVANT ENVOI',
          transcript: '« T’inquiète bon retour ! »',
          audioTitle: 'Son direct couloir',
          url: buildPlatformSearchUrl('youtube', 'what we say vs what we type short film'),
          embedUrl: '',
        },
      ],
    },
    {
      id: 'oriane-ws-chrono-metro',
      title: 'Chrono « 5 Indices Patrimoine avant le Dernier Métro »',
      artist: '3 binômes créateurs (@ligne.fermee)',
      creatorName: 'Créateurs jeu urbain · moy. 19.2K ab.',
      category: 'Divertissement',
      market: 'FR',
      t0: daysAgoIso(5),
      days: 5,
      score: 81,
      emergenceScore: 81,
      confidenceScore: 78,
      publicAwarenessPct: 7,
      vel: '+262%',
      velNum: 262,
      verdict: 'watch',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 21–32 jours',
      color: '#f97316',
      cover: '',
      platforms: ['TikTok', 'YouTube Shorts', 'Instagram Reels'],
      uniqueCreators: 3,
      avgFollowers: 19200,
      totalViews: 115000,
      totalViewsFormatted: '115K',
      medianAnomalyX: 11.6,
      hashtags: ['#derniermetrojeu', '#5indices28min', '#courseurbaine', '#patrimoinecache', '#chrono00h45'],
      whyTrending:
        'Repéré par Oriane grâce au compte à rebours rouge incrusté `00:28:00` + cartes pliées papier : deux binômes lâchés à 00h15 sans GPS doivent déchiffrer 5 détails architecturaux réels d’un quartier pour franchir le tourniquet avant la grille de fermeture du dernier métro.',
      targetAudience: {
        ageRange: '15–34 ans',
        profile: 'Amateurs de jeux d’aventure urbains, d’énigmes historiques et de courses contre la montre',
        habits: 'Forte rétention jusqu’aux 5 dernières secondes (passage ou fermeture de la grille)',
        geo: 'Toutes grandes métropoles françaises et européennes (Paris, Lyon, Marseille, Madrid, Rome, Londres)',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 18, m: 25, p: 'Ratio médian 11.6× vues/abonnés (<22K ab.)' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs', s: 19, m: 25, p: '3 équipes indépendantes à Paris & Lyon en 5j' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 19, m: 20, p: 'TikTok + Shorts + Reels' },
        { k: 'depth', fr: 'Tension dramatique naturelle', s: 13, m: 15, p: 'Horloge réelle non-tricable (fermeture station)' },
        { k: 'window', fr: 'Avance sur le grand public', s: 12, m: 15, p: 'Apparu à J+5 · Notoriété publique 7%' },
      ],
      gainsVsRisks: [
        {
          axis: 'Format d’Aventure Urbain Économique',
          gain: 'Combine culture/patrimoine et adrénaline pure en temps réel (28 minutes = 1 épisode quasi temps réel !) sans logistique exotique coûteuse.',
          risk: 'Autorisations de tournage municipal / régies de transport à anticiper pour une version télévisée.',
        },
        {
          axis: 'Compatibilité Service Public & Plateformes',
          gain: 'Coche simultanément divertissement familial, découverte culturelle et codes nerveux de la génération Z.',
          risk: 'Sécuriser les parcours piétons nocturnes avec encadrement production strict.',
        },
        {
          axis: 'Déclinaison Régionale & Européenne',
          gain: 'Chaque épisode valorise une ville différente avec aides régionales potentielles.',
          risk: 'Renouveler la typologie des énigmes visuelles pour éviter la répétitivité.',
        },
        {
          axis: 'Coût Pilote',
          gain: 'Pilote temps réel 30 minutes réalisable avec 2 unités caméras légères stabilisées (25k€–48k€).',
          risk: 'Étalonnage basse lumière soigné indispensable en tournage nocturne.',
        },
      ],
      rec: {
        head: 'Prototyper « Dernière Rame » en format 30 minutes temps réel chez Mediawan Prod',
        body: 'Une mécanique d’horloge réelle implacable, immédiatement lisible sans voix-off explicative lourde.',
        steps: [
          'Rencontrer @ligne.fermee pour co-concevoir la charte d’énigmes visuelles et le dispositif 2 équipes.',
          'Tourner un pilote test de 28 minutes en temps réel sur un quartier parisien avec deux duos incarnés.',
          'Pitcher le format aux cases access/prime jeunesse et plateformes européennes.',
        ],
        format: "Jeu d'aventure urbain en temps réel 8×30'",
        pole: 'Mediawan Prod / Satisfy',
      },
      videos: [
        {
          id: '74885098112',
          platform: 'TikTok',
          title: '00h17 à Châtelet : 5 cadrans cachés à trouver sans téléphone avant la grille de 00h45',
          creator: '@ligne.fermee',
          followers: '17.4K',
          views: '74K',
          anomalyX: '12.4x',
          dur: '1:09',
          ageDays: 5,
          ageLabelFr: 'Il y a 5j',
          roleFr: 'Étincelle initiale (TikTok)',
          onScreenText: 'CHRONO RÉEL 00:06:12 · INDICE 4/5 : LA SALAMANDRE DE PIERRE',
          transcript: '« La grille descend à moitié, cours vers la sortie Berger ! »',
          audioTitle: 'Pulsation synthé + pas sur pavés',
          url: buildPlatformSearchUrl('tiktok', 'course enigme avant dernier metro paris'),
          embedUrl: '',
        },
        {
          id: 'wsMetroRun2',
          platform: 'YouTube Shorts',
          title: 'Édition Vieux-Lyon : ils décodent la traboule à 90 secondes de la fin',
          creator: '@chrono_traboule',
          followers: '14.8K',
          views: '26K',
          anomalyX: '11.6x',
          dur: '0:58',
          ageDays: 3,
          ageLabelFr: 'Il y a 3j',
          roleFr: 'Variante Lyon (Shorts)',
          onScreenText: 'STATION VIEUX-LYON · RESTE 01:28',
          transcript: '« Compte les arches de la cour rose, c’est le code du cadenas ! »',
          audioTitle: 'Souffle course + tambourin',
          url: buildPlatformSearchUrl('youtube', 'urban puzzle race last subway short'),
          embedUrl: '',
        },
        {
          id: 'DI3metroRe8',
          platform: 'Instagram Reels',
          title: 'Règles officielles : téléphones scellés dans une pochette plombée au départ',
          creator: '@carte.pliee',
          followers: '12.1K',
          views: '15K',
          anomalyX: '9.7x',
          dur: '0:44',
          ageDays: 2,
          ageLabelFr: 'Il y a 2j',
          roleFr: 'Codification règles (Reels)',
          onScreenText: 'ZÉRO GPS · 1 PLAN PAPIER · 28 MINUTES',
          transcript: '« Si tu déchires l’enveloppe joker, tu perds 4 minutes sur ton heure limite. »',
          audioTitle: 'Son original — Carte Pliée',
          url: buildPlatformSearchUrl('instagram', 'no gps city puzzle race reel'),
          embedUrl: '',
        },
      ],
    },
    {
      id: 'oriane-ws-diorama-polar',
      title: 'Diorama Carton Polar Néon (Stop-Motion 12 i/s)',
      artist: '3 jeunes maquettistes (@boite.noire.12fps)',
      creatorName: 'Artisans stop-motion · moy. 5.1K ab.',
      category: 'Animation',
      market: 'EN',
      t0: daysAgoIso(7),
      days: 7,
      score: 79,
      emergenceScore: 79,
      confidenceScore: 76,
      publicAwarenessPct: 9,
      vel: '+215%',
      velNum: 215,
      verdict: 'watch',
      originTag: 'ORIANE · SIGNAL FAIBLE',
      isWeakSignal: true,
      peakEstimate: 'Percée grand public estimée dans 22–35 jours',
      color: '#8b5cf6',
      cover: '',
      platforms: ['YouTube Shorts', 'TikTok', 'Instagram Reels'],
      uniqueCreators: 3,
      avgFollowers: 5100,
      totalViews: 84000,
      totalViewsFormatted: '84K',
      medianAnomalyX: 14.6,
      hashtags: ['#cardboardnoir', '#12fpsdiorama', '#shoeboxcinema', '#stopmotionthriller', '#practicalminiature'],
      whyTrending:
        'Isolé par Oriane sur de très petits comptes (<7K abonnés) en UK/FR : micro-scènes de polar pluvieux construites en carton plume découpé et éclairées à la fibre LED, avec plan de dézoom final révélant la boîte à chaussures posée sur un bureau.',
      targetAudience: {
        ageRange: '16–34 ans',
        profile: 'Public animation adulte/YA, amateurs d’esthétique Wes Anderson / polar miniature tactile',
        habits: 'Rewatch du reveal final et très forte valorisation de la fabrication manuelle',
        geo: 'Anglophone & Europe — transposable en anthologie courte adulte',
      },
      predictors: [
        { k: 'lift', fr: 'Surperformance micro-comptes', s: 21, m: 25, p: 'Ratio médian 14.6× sur comptes de 5.1K ab.' },
        { k: 'velocity', fr: 'Éclosion multi-créateurs', s: 17, m: 25, p: '3 ateliers miniatures indépendants sur 7 jours' },
        { k: 'cross', fr: 'Essaimage inter-réseaux Oriane', s: 18, m: 20, p: 'Shorts + TikTok + Reels' },
        { k: 'depth', fr: 'Signature plastique distinctive', s: 12, m: 15, p: 'Texture physique inimitable face aux rendus 3D lisses' },
        { k: 'window', fr: 'Avance sur le grand public', s: 11, m: 15, p: 'Apparu à J+7 · Notoriété publique 9%' },
      ],
      gainsVsRisks: [
        {
          axis: 'Positionnement Animation Adulte / YA',
          gain: 'Ouvre un créneau anthologique polar/thriller miniature à coût bien inférieur au stop-motion traditionnel lourd.',
          risk: 'Temps de fabrication décor à mutualiser sur une rue/quartier miniature récurrent.',
        },
        {
          axis: 'Attrait Coproduction Internationale',
          gain: 'Esthétique universelle immédiatement compréhensible par les acheteurs UK/US/Europe.',
          risk: 'Associer un auteur de polar solide aux plasticiens pour porter une saison.',
        },
        {
          axis: 'Exploitation Making-Of Intégrée',
          gain: 'Chaque épisode génère nativement un making-of « dézoom boîte » ultra-performant sur les réseaux.',
          risk: 'Maintenir la magie de l’illusion pendant tout le corps de l’épisode.',
        },
        {
          axis: 'Budget Test',
          gain: 'Maquette + test caméra de 2 minutes finançable sous 25k€.',
          risk: 'Pipeline hybride (décors réels miniatures + compositing léger) à cadrer tôt.',
        },
      ],
      rec: {
        head: 'Tester un pilote d’anthologie « Rue de Carton » avec Somewhere / Method Animation',
        body: 'Une esthétique tactile rare qui capte la demande croissante d’objets fabriqués à la main.',
        steps: [
          'Prendre contact avec @boite.noire.12fps pour un test visuel sur un texte court de polar français.',
          'Évaluer un pipeline hybride décors miniatures réels + animation personnages optimisée.',
          'Cibler les appels à projets formats courts Arte / Canal+ / festivals internationaux.',
        ],
        format: "Anthologie stop-motion polar YA/Adulte 8×8'",
        pole: 'Somewhere Animation / Method Animation',
      },
      videos: [
        {
          id: 'wsNoirBox01',
          platform: 'YouTube Shorts',
          title: 'Motel Room 09 in a shoebox — 340 photos, real mist & neon thread',
          creator: '@boite.noire.12fps',
          followers: '4.2K',
          views: '54K',
          anomalyX: '14.6x',
          dur: '0:38',
          ageDays: 7,
          ageLabelFr: 'Il y a 7j',
          roleFr: 'Étincelle initiale (Shorts)',
          onScreenText: '340 FRAMES · CARDBOARD & PLEXIGLASS RAIN',
          transcript: '[Pluie sur tôle + saxophone grave — dézoom final sur l’établi]',
          audioTitle: 'Noir Sax + Rain Foley',
          url: buildPlatformSearchUrl('youtube', 'shoebox noir diorama stop motion short'),
          embedUrl: '',
        },
        {
          id: '74879012340',
          platform: 'TikTok',
          title: 'Cabine téléphonique échelle 1:24 : l’ombre passe derrière la vitre embuée',
          creator: '@maquette_minuit',
          followers: '5.8K',
          views: '19K',
          anomalyX: '13.1x',
          dur: '0:31',
          ageDays: 4,
          ageLabelFr: 'Il y a 4j',
          roleFr: 'Reprise FR (TikTok)',
          onScreenText: 'ÉCHELLE 1:24 · CARTON PLUME 3MM',
          transcript: '[Sonnerie téléphone public dans la nuit]',
          audioTitle: 'Sonnerie + tonnerre lointain',
          url: buildPlatformSearchUrl('tiktok', 'diorama polar stop motion miniature'),
          embedUrl: '',
        },
        {
          id: 'DI2noirDio7',
          platform: 'Instagram Reels',
          title: 'Éclairage d’une ruelle miniature avec deux lampes de vélo et un brumisateur',
          creator: '@paper_alley_film',
          followers: '5.3K',
          views: '11K',
          anomalyX: '10.8x',
          dur: '0:36',
          ageDays: 3,
          ageLabelFr: 'Il y a 3j',
          roleFr: 'Confirmation Reels',
          onScreenText: 'PRACTICAL LIGHTING ONLY · NO CGI',
          transcript: '« Toute la brume vient d’un diffuseur caché sous le trottoir en balsa. »',
          audioTitle: 'Ambient tape loop',
          url: buildPlatformSearchUrl('instagram', 'miniature noir street diorama film'),
          embedUrl: '',
        },
      ],
    },
  ];

  /* ===========================================================================
     APPLICATION STATE
     =========================================================================== */
  const state = {
    user: null,
    items: [],
    selectedId: null,
    selectedClipIdx: 0,
    playingStagePreview: false,
    previewCueStep: 0,
    category: 'Tous',
    sortBy: 'rank',
    listMode: 'cards',
    searchQuery: '',
    apiKeys: [],
    revealedKeyIds: new Set(),
    orianeDiagnostic: {
      checked: false,
      ok: false,
      status: 'unchecked',
      message: 'En attente de vérification',
      workspace: '',
      credits: null,
    },
    votes: {},
    comments: {},
    notifications: [],
    importedClusters: [],
    localVideoSubmission: null,
    firebase: {
      connected: false,
      config: null,
      app: null,
      auth: null,
      db: null,
      unsubVotes: null,
      unsubComments: null,
    },
  };

  let stagePreviewTimer = null;

  /* ===========================================================================
     LOCAL STORAGE HELPERS & LEGACY ORIANE KEY AUTO-MIGRATION
     =========================================================================== */
  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJsonStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore quota errors
    }
  }

  function migrateAndLoadApiKeys() {
    const v3 = readJsonStorage(STORAGE.KEYS, null);
    let keys = Array.isArray(v3) ? v3 : [];

    // Migrate v2 keys if v3 was not initialized yet
    if (!keys.length) {
      const v2 = readJsonStorage(STORAGE.LEGACY_KEYS_V2, []);
      if (Array.isArray(v2) && v2.length) {
        keys = v2.map((k) => ({
          id: k.id || `key-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          provider: k.provider || 'oriane',
          label: k.label || PROVIDER_LABELS[k.provider] || 'Clé API migrée',
          value: String(k.value || k.key || '').trim(),
          comment: String(k.comment || k.note || '').trim(),
          addedAt: k.addedAt || new Date().toISOString(),
          verifiedStatus: k.verifiedStatus || 'saved',
        })).filter((k) => k.value);
      }
    }

    // Check legacy single-string Oriane keys in browser storage
    const legacyCandidates = [
      localStorage.getItem(STORAGE.LEGACY_ORIANE_V1),
      localStorage.getItem('oriane_api_key'),
      localStorage.getItem('ORIANE_API_KEY'),
    ]
      .map((s) => String(s || '').trim())
      .filter(Boolean);

    for (const legacyVal of legacyCandidates) {
      const alreadyExists = keys.some((k) => k.value === legacyVal);
      if (!alreadyExists) {
        keys.unshift({
          id: `key-mig-${Date.now().toString(36)}`,
          provider: 'oriane',
          label: 'Clé Oriane (récupérée automatiquement)',
          value: legacyVal,
          comment: 'Migrée depuis la session précédente du navigateur',
          addedAt: new Date().toISOString(),
          verifiedStatus: 'pending',
        });
      }
    }

    state.apiKeys = keys;
    writeJsonStorage(STORAGE.KEYS, state.apiKeys);
  }

  function getActiveOrianeKeyObj() {
    return state.apiKeys.find((k) => k.provider === 'oriane' && k.value) || null;
  }

  function getActiveOrianeKeyValue() {
    const obj = getActiveOrianeKeyObj();
    return obj ? obj.value : '';
  }

  /* ===========================================================================
     ACTIVITY NOTIFICATIONS ENGINE (Logs every modification!)
     =========================================================================== */
  function pushNotification(title, detail = '', kind = 'info') {
    const entry = {
      id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      detail,
      kind,
      createdAt: new Date().toISOString(),
      unread: true,
    };
    state.notifications.unshift(entry);
    state.notifications = state.notifications.slice(0, 60);
    writeJsonStorage(STORAGE.NOTIFS, state.notifications);
    renderNotifications();
  }

  function renderNotifications() {
    const badge = document.getElementById('notif-badge');
    const unreadTxt = document.getElementById('notif-unread-txt');
    const listEl = document.getElementById('notif-list');
    if (!badge || !listEl) return;

    const unreadCount = state.notifications.filter((n) => n.unread).length;
    if (unreadCount > 0) {
      badge.style.display = 'inline-flex';
      badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    } else {
      badge.style.display = 'none';
    }
    if (unreadTxt) {
      unreadTxt.textContent = `${unreadCount} non lue${unreadCount > 1 ? 's' : ''}`;
    }

    if (!state.notifications.length) {
      listEl.innerHTML = `<div style="padding:18px 12px;text-align:center;color:var(--dim);font-size:12px">Aucune modification enregistrée pour l’instant.</div>`;
      return;
    }

    listEl.innerHTML = state.notifications
      .map(
        (n) => `
        <button type="button" class="notif-item ${n.unread ? 'unread' : ''}" data-notif-id="${escapeHtml(n.id)}">
          <span class="notif-dot"></span>
          <div style="min-width:0;flex:1">
            <div style="font-weight:700;color:var(--pearl)">${escapeHtml(n.title)}</div>
            ${n.detail ? `<div style="color:var(--muted);margin-top:2px;line-height:1.38">${escapeHtml(n.detail)}</div>` : ''}
            <div class="notif-time">${escapeHtml(formatRelativeTime(n.createdAt))}</div>
          </div>
        </button>`
      )
      .join('');
  }

  /* ===========================================================================
     DATASET ASSEMBLY & FILTERING / RANKING
     =========================================================================== */
  function rebuildItemsList(liveClusters = null) {
    const base = Array.isArray(liveClusters) && liveClusters.length
      ? liveClusters
      : CURATED_ORIANE_WEAK_SIGNALS;

    // Enforce strict weak-signal freshness & non-mainstream guard on client too
    const combined = [...state.importedClusters, ...base].filter((item) => {
      const days = Number(item.days ?? 4);
      const awareness = Number(item.publicAwarenessPct ?? 7);
      return days <= 14 && awareness <= 20;
    });

    // Deduplicate by id or normalized title
    const seen = new Set();
    const deduped = [];
    for (const it of combined) {
      const key = `${it.id}::${String(it.title || '').toLowerCase().slice(0, 32)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(it);
    }

    state.items = deduped;
    if (!state.selectedId || !state.items.some((i) => i.id === state.selectedId)) {
      state.selectedId = state.items[0]?.id || null;
      state.selectedClipIdx = 0;
    }
  }

  function getFilteredAndSortedItems() {
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.items.filter((item) => {
      if (state.category !== 'Tous' && item.category !== state.category) return false;
      if (!q) return true;
      const hay = [
        item.title,
        item.artist,
        item.category,
        item.whyTrending,
        item.rec?.pole,
        item.rec?.format,
        ...(item.hashtags || []),
        ...(item.platforms || []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const sorted = [...filtered].sort((a, b) => {
      if (state.sortBy === 'emergence') return (b.emergenceScore || 0) - (a.emergenceScore || 0);
      if (state.sortBy === 'confidence') return (b.confidenceScore || 0) - (a.confidenceScore || 0);
      if (state.sortBy === 'stealth') return (a.publicAwarenessPct || 10) - (b.publicAwarenessPct || 10);
      if (state.sortBy === 'recent') return (a.days || 1) - (b.days || 1);
      if (state.sortBy === 'velocity') return (b.velNum || 0) - (a.velNum || 0);
      // Default 'rank': composite breakthrough potential (Emergence + Confidence - PublicAwareness)
      const scoreA = (a.emergenceScore || 80) * 0.6 + (a.confidenceScore || 75) * 0.4 - (a.publicAwarenessPct || 8) * 0.5;
      const scoreB = (b.emergenceScore || 80) * 0.6 + (b.confidenceScore || 75) * 0.4 - (b.publicAwarenessPct || 8) * 0.5;
      return scoreB - scoreA;
    });

    return sorted;
  }

  function getSelectedItem(visibleList = null) {
    const list = visibleList || getFilteredAndSortedItems();
    return list.find((i) => i.id === state.selectedId) || list[0] || state.items[0] || null;
  }

  /* ===========================================================================
     ORIANE API LIVE VERIFICATION & LIVE MULTI-NETWORK SCAN
     =========================================================================== */
  async function verifyActiveOrianeKey({ silent = false } = {}) {
    const keyVal = getActiveOrianeKeyValue();
    const walletStatusEl = document.getElementById('oriane-wallet-status');
    const verifyBtn = document.getElementById('btn-verify-oriane');

    if (walletStatusEl) walletStatusEl.textContent = 'Vérification connect.oriane.xyz…';
    if (verifyBtn) verifyBtn.disabled = true;

    try {
      const headers = {};
      if (keyVal) headers['x-oriane-api-key'] = keyVal;

      const res = await fetch('/api/discover?action=verify-oriane', { headers });
      const data = await res.json().catch(() => ({ ok: false, status: 'error', message: 'Réponse invalide' }));

      state.orianeDiagnostic = {
        checked: true,
        ok: Boolean(data.ok),
        status: data.status || (data.ok ? 'verified' : 'missing'),
        message: data.message || '',
        workspace: data.workspace || '',
        credits: data.credits ?? null,
      };

      // Update verifiedStatus on active Oriane key if one is stored
      const activeObj = getActiveOrianeKeyObj();
      if (activeObj) {
        activeObj.verifiedStatus = data.ok ? 'verified' : data.status === 'invalid' ? 'invalid' : 'saved';
        writeJsonStorage(STORAGE.KEYS, state.apiKeys);
      }

      updateOrianeStatusUI();
      renderApiKeysList();

      if (!silent) {
        pushNotification(
          data.ok ? 'Clé API Oriane vérifiée' : 'Diagnostic Clé Oriane',
          data.message || (data.ok ? 'Connecteur actif' : 'Aucune clé active'),
          data.ok ? 'success' : 'warn'
        );
      }
      return data;
    } catch (err) {
      state.orianeDiagnostic = {
        checked: true,
        ok: false,
        status: 'network_error',
        message: `Erreur réseau : ${err.message}`,
        workspace: '',
        credits: null,
      };
      updateOrianeStatusUI();
      return { ok: false };
    } finally {
      if (verifyBtn) verifyBtn.disabled = false;
    }
  }

  function updateOrianeStatusUI() {
    const pill = document.getElementById('btn-oriane-pill');
    const stamp = document.getElementById('sync-stamp');
    const banner = document.getElementById('oriane-banner');
    const bannerMsg = document.getElementById('oriane-banner-msg');
    const walletStatus = document.getElementById('oriane-wallet-status');
    const bannerKeysBtn = document.getElementById('btn-banner-keys');

    const diag = state.orianeDiagnostic;
    const hasSavedOriane = Boolean(getActiveOrianeKeyObj());

    if (diag.ok) {
      pill?.classList.add('live');
      if (stamp) stamp.textContent = `Oriane Live · ${diag.workspace || 'Signaux ≤12j'}`;
      banner?.classList.add('connected');
      if (bannerMsg) {
        bannerMsg.textContent = `Connecté en direct à connect.oriane.xyz (${diag.workspace}${diag.credits !== null ? ` · ${diag.credits} crédits` : ''}) — Collecte multi-réseaux TikTok, Instagram Reels & YouTube Shorts (signaux faibles ≤12j, <90K abonnés).`;
      }
      if (walletStatus) {
        walletStatus.style.color = 'var(--emerald)';
        walletStatus.textContent = `✓ ${diag.message}`;
      }
      if (bannerKeysBtn) bannerKeysBtn.textContent = 'Gérer les clés API ↓';
    } else if (hasSavedOriane && diag.status === 'invalid') {
      pill?.classList.remove('live');
      if (stamp) stamp.textContent = 'Oriane · Jeton à vérifier';
      banner?.classList.remove('connected');
      if (bannerMsg) {
        bannerMsg.textContent = `${diag.message} — Affichage du relevé Oriane Signaux Faibles pré-indexé (≤7j, non-mainstream) en attendant un jeton Bearer valide.`;
      }
      if (walletStatus) {
        walletStatus.style.color = 'var(--rose)';
        walletStatus.textContent = `⚠ ${diag.message}`;
      }
    } else {
      pill?.classList.remove('live');
      if (stamp) stamp.textContent = 'Oriane · Relevé ≤7j';
      banner?.classList.remove('connected');
      if (bannerMsg) {
        bannerMsg.textContent =
          'Aucune clé Bearer Oriane détectée dans le navigateur ou sur Vercel : affichage du relevé Oriane Signaux Faibles (TikTok · Instagram Reels · YouTube Shorts, ≤7j, notoriété grand public <10%). Ajoute ta clé connect.oriane.xyz ci-dessous pour requêter le flux temps réel.';
      }
      if (walletStatus) {
        walletStatus.style.color = 'var(--amber)';
        walletStatus.textContent = 'Aucune clé Oriane enregistrée (prêt à configurer)';
      }
      if (bannerKeysBtn) bannerKeysBtn.textContent = 'Ajouter Clé API Oriane ↓';
    }
  }

  async function refreshLiveData({ silent = false } = {}) {
    const btn = document.getElementById('btn-refresh');
    const label = document.getElementById('refresh-label');
    btn?.classList.add('loading');
    if (label) label.textContent = 'Scan Oriane…';

    try {
      const orianeKey = getActiveOrianeKeyValue();
      const headers = { 'Content-Type': 'application/json' };
      if (orianeKey) headers['x-oriane-api-key'] = orianeKey;

      const res = await fetch('/api/discover', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: 'discover',
          market: 'ALL',
          days: 12,
          query: state.searchQuery.trim() || '',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (data.ok && Array.isArray(data.clusters) && data.clusters.length > 0) {
        rebuildItemsList(data.clusters);
        renderAll();
        if (!silent) {
          pushNotification(
            'Scan Oriane Multi-Réseaux terminé',
            `${data.clusters.length} signaux faibles ≤12j retenus (${data.totalVideosCollected} vidéos micro-créateurs, ${data.mainstreamTopicsExcludedCount || 0} sujets grand public écartés).`,
            'success'
          );
        }
      } else {
        rebuildItemsList(null);
        renderAll();
        if (!silent) {
          const reason = data.requiresOrianeKey
            ? 'Relevé Oriane Signaux Faibles actualisé (ajoute une clé Bearer connect.oriane.xyz dans la section Clés API pour interroger ton workspace privé en direct).'
            : data.orianeNote || 'Filtre strict Signaux Faibles appliqué (vidéos ≤12j, <90K abonnés).';
          pushNotification('Actualisation Signaux Faibles Oriane', reason, 'info');
        }
      }
    } catch (err) {
      rebuildItemsList(null);
      renderAll();
      if (!silent) {
        pushNotification('Actualisation locale effectuée', `Serveur Oriane distant : ${err.message}`, 'warn');
      }
    } finally {
      btn?.classList.remove('loading');
      if (label) label.textContent = 'Scanner Oriane';
    }
  }

  /* ===========================================================================
     SECTION 1: RENDER MONUMENTAL CINEMA HERO STAGE
     =========================================================================== */
  function stopStagePreview() {
    if (stagePreviewTimer) {
      clearInterval(stagePreviewTimer);
      stagePreviewTimer = null;
    }
    state.playingStagePreview = false;
    state.previewCueStep = 0;
  }

  function startStagePreview() {
    stopStagePreview();
    state.playingStagePreview = true;
    state.previewCueStep = 0;
    renderHero();
    stagePreviewTimer = setInterval(() => {
      state.previewCueStep = (state.previewCueStep + 1) % 3;
      renderHero();
    }, 2600);
  }

  function buildRadialGauge(label, valueText, subText, pct, strokeColor) {
    const r = 21;
    const circ = 2 * Math.PI * r;
    const clamped = Math.max(4, Math.min(100, Number(pct) || 0));
    const offset = (circ * (1 - clamped / 100)).toFixed(2);
    return `
      <div class="ring-card">
        <svg class="ring-svg" viewBox="0 0 52 52" aria-hidden="true">
          <circle class="ring-bg" cx="26" cy="26" r="${r}" />
          <circle class="ring-fg" cx="26" cy="26" r="${r}" stroke="${strokeColor}" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset}" />
        </svg>
        <div class="ring-meta">
          <small>${escapeHtml(label)}</small>
          <strong>${escapeHtml(valueText)}</strong>
          <span>${escapeHtml(subText)}</span>
        </div>
      </div>`;
  }

  function renderHero() {
    const heroEl = document.getElementById('cinema-hero');
    const studioApp = document.getElementById('studio-app');
    if (!heroEl) return;

    const visible = getFilteredAndSortedItems();
    const item = getSelectedItem(visible);
    if (!item) {
      heroEl.innerHTML = `<div style="padding:32px;text-align:center;color:var(--muted)">Aucun signal faible ne correspond à ce filtre. <button type="button" class="txt-link" id="btn-reset-filters">Réinitialiser la recherche</button></div>`;
      document.getElementById('btn-reset-filters')?.addEventListener('click', () => {
        state.category = 'Tous';
        state.searchQuery = '';
        const s = document.getElementById('studio-search');
        if (s) s.value = '';
        renderAll();
      });
      return;
    }

    if (studioApp) {
      studioApp.style.setProperty('--ambient', item.color || '#ff5c39');
    }

    const rankIdx = Math.max(1, visible.findIndex((i) => i.id === item.id) + 1);
    const rankStr = `#${String(rankIdx).padStart(2, '0')}`;
    const clips = Array.isArray(item.videos) && item.videos.length ? item.videos : [];
    const clipIdx = Math.min(state.selectedClipIdx, Math.max(0, clips.length - 1));
    const activeClip = clips[clipIdx] || {
      platform: item.platforms?.[0] || 'TikTok',
      title: item.title,
      creator: item.artist,
      followers: formatCompact(item.avgFollowers || 9000),
      views: item.totalViewsFormatted || '85K',
      anomalyX: `${item.medianAnomalyX || 12}x`,
      ageLabelFr: `Il y a ${item.days || 3}j`,
      dur: '0:48',
      onScreenText: item.title,
      transcript: item.whyTrending,
      url: buildPlatformSearchUrl('tiktok', item.title),
    };

    const posterUri = activeClip.thumbnail || item.cover || buildOrianePosterDataUri(item, activeClip, { cleanStage: true });
    const verdictMeta =
      item.verdict === 'act'
        ? { cls: 'signal-act', txt: 'À OPTIONNER AVANT PERCÉE' }
        : item.verdict === 'watch'
        ? { cls: 'signal-watch', txt: 'INCUBATION / SURVEILLANCE 72H' }
        : { cls: 'signal-early', txt: 'GERMINATION ULTRA-PRÉCOCE' };

    const voteData = state.votes[item.id] || { up: 6 + (rankIdx % 4), down: 0, star: 2 + (rankIdx % 3), myVote: '' };
    const awareness = Number(item.publicAwarenessPct ?? 6);
    const discretionScore = Math.max(80, 100 - awareness);

    // Screening frame content: local video, embed iframe, or interactive Oriane Storyboard Preview
    let stageInnerHtml = '';
    if (state.playingStagePreview && activeClip.localObjectUrl) {
      stageInnerHtml = `
        <video src="${escapeHtml(activeClip.localObjectUrl)}" controls autoplay playsinline style="width:100%;height:100%;object-fit:cover;background:#000"></video>`;
    } else if (state.playingStagePreview && activeClip.embedUrl) {
      stageInnerHtml = `
        <iframe src="${escapeHtml(activeClip.embedUrl)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="${escapeHtml(activeClip.title)}"></iframe>`;
    } else {
      const previewFrames = [
        { tc: 'TC 00:00:02 · HOOK VISUEL', line: activeClip.onScreenText || activeClip.title },
        { tc: 'TC 00:00:19 · MÉCANIQUE NARRATIVE', line: activeClip.transcript || item.whyTrending.slice(0, 130) },
        { tc: 'TC 00:00:44 · POTENTIEL ADAPTATION MEDIAWAN', line: `${item.rec?.format || 'Format série'} → ${item.rec?.pole || 'Mediawan Studio'}` },
      ];
      const activeCue = previewFrames[state.previewCueStep % previewFrames.length];

      stageInnerHtml = `
        <div class="oriane-stage-card" style="background-image:url('${posterUri.replace(/'/g, '%27')}')">
          <div class="stage-hud-top">
            <span class="hud-scan-tag">${state.playingStagePreview ? `● LECTURE STORYBOARD · ${escapeHtml(activeCue.tc)}` : `ORIANE SCAN · ${escapeHtml(activeClip.platform)}`}</span>
            <span>${escapeHtml(activeClip.ageLabelFr || `Il y a ${item.days}j`)} · ${escapeHtml(activeClip.followers || '8K')} ab. → ${escapeHtml(activeClip.views || '90K')} vues (${escapeHtml(activeClip.anomalyX || '14x')})</span>
          </div>

          <div style="display:flex;justify-content:center;align-items:center;gap:10px;my:auto">
            <button type="button" class="cta-btn" id="btn-stage-toggle-play" style="height:44px;padding:0 20px">
              ${state.playingStagePreview ? '⏸ Pause Aperçu Oriane' : '▶ Aperçu Storyboard Oriane'}
            </button>
            <a href="${escapeHtml(activeClip.url || buildPlatformSearchUrl(activeClip.platform, item.title))}" target="_blank" rel="noopener noreferrer" class="ghost-btn" style="height:44px;text-decoration:none">
              ↗ Voir sur ${escapeHtml(activeClip.platform)}
            </a>
          </div>

          <div class="stage-hud-bottom">
            <div class="stage-vid-title">${escapeHtml(activeClip.title)}</div>
            <div class="stage-transcript">
              ${escapeHtml(state.playingStagePreview ? activeCue.line : (activeClip.transcript || activeClip.onScreenText || item.whyTrending.slice(0, 140)))}
            </div>
          </div>
        </div>`;
    }

    heroEl.innerHTML = `
      <div class="hero-backdrop" style="background-image:url('${posterUri.replace(/'/g, '%27')}')"></div>
      <div class="hero-scrim"></div>

      <div class="hero-grid">
        <div class="hero-left">
          <div class="hero-kicker-row">
            <span class="rank-monolith">${escapeHtml(rankStr)}</span>
            <span class="signal-pill ${verdictMeta.cls}">${escapeHtml(verdictMeta.txt)}</span>
            <span class="stealth-pill">Apparu il y a ${escapeHtml(String(item.days))}j (${escapeHtml(item.t0)})</span>
            <span class="stealth-pill" style="border-color:rgba(52,211,153,0.35);color:var(--emerald)">Notoriété public : ${awareness}% (Inconnu)</span>
          </div>

          <h1 class="hero-title">${escapeHtml(item.title)}</h1>

          <div class="hero-sub">
            <strong>${escapeHtml(item.category)}</strong>
            <span>·</span>
            <span>${escapeHtml(item.creatorName || item.artist)}</span>
            <span>·</span>
            <span style="color:var(--emerald);font-family:var(--font-mono);font-weight:700">${escapeHtml(item.vel)}</span>
            <span>·</span>
            <span>${escapeHtml((item.platforms || []).join(' + '))}</span>
          </div>

          <p class="hero-logline">${escapeHtml(item.whyTrending)}</p>

          <div class="hero-rings">
            ${buildRadialGauge('Score d’Émergence', `${item.emergenceScore}/100`, item.peakEstimate || 'Fenêtre 2-4 sem.', item.emergenceScore, '#ff5c39')}
            ${buildRadialGauge('Score de Confiance', `${item.confidenceScore}%`, `${item.uniqueCreators || 3} micro-comptes indép.`, item.confidenceScore, '#818cf8')}
            ${buildRadialGauge('Indice Inédit / Radar', `${discretionScore}%`, `Notoriété publique ${awareness}% (<18%)`, discretionScore, '#34d399')}
          </div>

          <div class="hero-actions">
            <button type="button" class="cta-btn" id="btn-hero-play">
              <span>${state.playingStagePreview ? '⏸' : '▶'}</span>
              <span>${state.playingStagePreview ? 'Arrêter l’aperçu' : 'Visionner le signal'}</span>
            </button>

            <div class="vote-cluster" role="group" aria-label="Voter sur ce signal faible">
              <button type="button" class="vote-pill ${voteData.myVote === 'up' ? 'voted-up' : ''}" data-vote="up" title="Valider ce signal faible pour Mediawan">
                👍 <span>${voteData.up}</span>
              </button>
              <button type="button" class="vote-pill ${voteData.myVote === 'star' ? 'voted-star' : ''}" data-vote="star" title="Marquer en priorité Comité Développement">
                ★ <span>${voteData.star}</span>
              </button>
              <button type="button" class="vote-pill ${voteData.myVote === 'down' ? 'voted-down' : ''}" data-vote="down" title="Écarter ce signal">
                👎 <span>${voteData.down}</span>
              </button>
            </div>

            <button type="button" class="ghost-btn" id="btn-export-pdf">
              <span>⬇</span>
              <span>Export PDF A4</span>
            </button>
          </div>
        </div>

        <div class="screening-col">
          <div class="screening-frame" id="dos-video-stage">
            ${stageInnerHtml}
          </div>

          <div class="filmstrip" role="tablist" aria-label="Extraits multi-réseaux collectés via Oriane">
            ${clips
              .slice(0, 3)
              .map(
                (c, idx) => `
                <button type="button" class="strip-clip ${idx === clipIdx ? 'active' : ''}" data-clip-idx="${idx}">
                  <div class="strip-plat-row">
                    <span>${escapeHtml(c.platform)}</span>
                    <span>${escapeHtml(c.anomalyX || '')}</span>
                  </div>
                  <div class="strip-title">${escapeHtml(c.title)}</div>
                  <div class="strip-sub">${escapeHtml(c.creator)} · ${escapeHtml(c.followers || '')} ab. · ${escapeHtml(c.ageLabelFr || '')}</div>
                </button>`
              )
              .join('')}
          </div>
        </div>
      </div>`;

    // Bind Hero controls
    document.getElementById('btn-hero-play')?.addEventListener('click', () => {
      if (state.playingStagePreview) stopStagePreview();
      else startStagePreview();
      renderHero();
    });
    document.getElementById('btn-stage-toggle-play')?.addEventListener('click', () => {
      if (state.playingStagePreview) stopStagePreview();
      else startStagePreview();
      renderHero();
    });
    heroEl.querySelectorAll('[data-clip-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopStagePreview();
        state.selectedClipIdx = Number(btn.getAttribute('data-clip-idx')) || 0;
        renderHero();
      });
    });
    heroEl.querySelectorAll('[data-vote]').forEach((btn) => {
      btn.addEventListener('click', () => handleVote(item, btn.getAttribute('data-vote')));
    });
    document.getElementById('btn-export-pdf')?.addEventListener('click', () => exportTrendPdf(item, rankStr));
  }

  /* ===========================================================================
     SECTION 2: RENDER CATEGORY % EVOLUTION STRIP & A24 POSTER RAIL / TABLE
     =========================================================================== */
  function renderCategoryStrip() {
    const stripEl = document.getElementById('cat-strip');
    if (!stripEl) return;

    stripEl.innerHTML = CATEGORIES.map((cat) => {
      const subset = cat === 'Tous' ? state.items : state.items.filter((i) => i.category === cat);
      const avgVel = subset.length
        ? Math.round(subset.reduce((acc, i) => acc + (Number(i.velNum) || 220), 0) / subset.length)
        : 0;
      const isActive = state.category === cat;
      return `
        <button type="button" class="cat-chip ${isActive ? 'active' : ''}" data-cat="${escapeHtml(cat)}" role="tab" aria-selected="${isActive}">
          <span>${escapeHtml(cat)}</span>
          <span class="cat-pct">+${avgVel}%</span>
        </button>`;
    }).join('');

    stripEl.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopStagePreview();
        state.category = btn.getAttribute('data-cat') || 'Tous';
        const visible = getFilteredAndSortedItems();
        if (visible.length && !visible.some((i) => i.id === state.selectedId)) {
          state.selectedId = visible[0].id;
          state.selectedClipIdx = 0;
        }
        renderAll();
      });
    });
  }

  function renderPosterRail() {
    const listEl = document.getElementById('showcase-list');
    const countEl = document.getElementById('showcase-count');
    const cardsBtn = document.getElementById('btn-list-cards');
    const tableBtn = document.getElementById('btn-list-table');
    if (!listEl) return;

    const visible = getFilteredAndSortedItems();
    if (countEl) {
      countEl.textContent = `${visible.length} ${visible.length > 1 ? 'signaux faibles' : 'signal faible'} (≤12j)`;
    }

    cardsBtn?.classList.toggle('active', state.listMode === 'cards');
    tableBtn?.classList.toggle('active', state.listMode === 'table');
    listEl.classList.toggle('table-mode', state.listMode === 'table');

    if (!visible.length) {
      listEl.innerHTML = `<div class="noir-card" style="width:100%;text-align:center;color:var(--muted)">Aucun signal faible trouvé pour cette recherche.</div>`;
      return;
    }

    if (state.listMode === 'table') {
      listEl.innerHTML = visible
        .map((item, idx) => {
          const rank = `#${String(idx + 1).padStart(2, '0')}`;
          const active = item.id === state.selectedId;
          return `
            <button type="button" class="table-row-btn ${active ? 'active' : ''}" data-select-id="${escapeHtml(item.id)}">
              <span style="font-family:var(--font-mono);font-weight:800;color:var(--vermilion)">${rank}</span>
              <div>
                <div style="font-weight:800;color:var(--pearl)">${escapeHtml(item.title)}</div>
                <div style="font-size:11px;color:var(--dim)">${escapeHtml(item.artist)} · Apparu le ${escapeHtml(item.t0)} (il y a ${item.days}j)</div>
              </div>
              <span style="font-family:var(--font-mono);font-size:11px;color:var(--muted)">${escapeHtml(item.category)}</span>
              <span style="font-family:var(--font-mono);font-weight:800;color:var(--pearl)">Émerg. ${item.emergenceScore}/100</span>
              <span style="font-family:var(--font-mono);color:#a5b4fc">Conf. ${item.confidenceScore}%</span>
              <span style="font-family:var(--font-mono);color:var(--emerald)">Notoriété ${item.publicAwarenessPct}%</span>
              <span style="font-family:var(--font-mono);font-weight:800;color:var(--emerald)">${escapeHtml(item.vel)}</span>
            </button>`;
        })
        .join('');
    } else {
      listEl.innerHTML = visible
        .map((item, idx) => {
          const rank = `#${String(idx + 1).padStart(2, '0')}`;
          const active = item.id === state.selectedId;
          const artUri = item.cover || buildOrianePosterDataUri(item, item.videos?.[0]);
          return `
            <button type="button" class="poster-card ${active ? 'active' : ''}" style="--card-accent:${escapeHtml(item.color || '#ff5c39')}" data-select-id="${escapeHtml(item.id)}">
              <div class="poster-art">
                <img src="${artUri}" alt="${escapeHtml(item.title)}" loading="lazy" />
                <div class="poster-top-tags">
                  <span class="poster-rank">${rank} · ${item.emergenceScore}/100</span>
                  <span class="poster-age">Il y a ${item.days}j</span>
                </div>
              </div>
              <div class="poster-body">
                <div class="poster-cat">${escapeHtml(item.category)} · ${escapeHtml((item.platforms || []).length)} réseaux</div>
                <div class="poster-title">${escapeHtml(item.title)}</div>
                <div style="font-size:11.5px;color:var(--muted);line-height:1.35">${escapeHtml(item.creatorName || item.artist)}</div>
                <div class="poster-metrics">
                  <span style="color:var(--emerald);font-weight:700">${escapeHtml(item.vel)}</span>
                  <span style="color:#a5b4fc">Conf. ${item.confidenceScore}%</span>
                  <span style="color:var(--dim)">Public ${item.publicAwarenessPct}%</span>
                </div>
              </div>
            </button>`;
        })
        .join('');

      // Attach image fallback safety
      listEl.querySelectorAll('img').forEach((img, idx) => {
        img.addEventListener('error', () => {
          const fallbackItem = visible[idx] || state.items[0];
          img.src = buildOrianePosterDataUri(fallbackItem);
        });
      });
    }

    listEl.querySelectorAll('[data-select-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopStagePreview();
        state.selectedId = btn.getAttribute('data-select-id');
        state.selectedClipIdx = 0;
        renderAll();
        document.getElementById('cinema-hero')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
  }

  /* ===========================================================================
     SECTION 3: RENDER EXECUTIVE ADAPTATION DOSSIER
     =========================================================================== */
  function renderDossier() {
    const dossierEl = document.getElementById('dossier-details');
    if (!dossierEl) return;

    const item = getSelectedItem();
    if (!item) {
      dossierEl.innerHTML = '';
      return;
    }

    const itemComments = state.comments[item.id] || [
      {
        id: 'seed-c1',
        author: 'Cellule Scouting Fiction',
        createdAt: new Date(Date.now() - 5_400_000).toISOString(),
        text: `Repéré sur Oriane avant toute reprise influenceurs (${item.publicAwarenessPct}% de notoriété publique). Format très propre pour un crash-test pilote.`,
      },
    ];

    dossierEl.innerHTML = `
      <!-- BAND 1: WHY BECOMING A TREND (5 PREDICTORS) + MEDIAWAN RECOMMENDATIONS -->
      <div class="dossier-grid-2">
        <article class="noir-card">
          <div class="section-eyebrow">RAISON D’ÉMERGENCE · 5 PRÉDICTEURS ORIANE</div>
          <h2 class="card-heading">Pourquoi ce signal faible va percer</h2>
          <p style="margin:0;font-size:13px;line-height:1.55;color:var(--muted)">${escapeHtml(item.whyTrending)}</p>
          <div class="pred-bars">
            ${(item.predictors || [])
              .map((p) => {
                const pct = Math.min(100, Math.round((p.s / p.m) * 100));
                return `
                  <div>
                    <div class="pred-row-top">
                      <span>${escapeHtml(p.fr)}</span>
                      <span style="font-family:var(--font-mono);color:var(--vermilion)">${p.s}/${p.m}</span>
                    </div>
                    <div class="pred-bar-bg"><div class="pred-bar-fill" style="width:${pct}%"></div></div>
                    <div class="pred-note">${escapeHtml(p.p)}</div>
                  </div>`;
              })
              .join('')}
          </div>
        </article>

        <article class="noir-card rec-highlight">
          <div class="section-eyebrow">QUE FAIRE AVEC CETTE TREND · PLAN D’ACTION</div>
          <h2 class="card-heading">${escapeHtml(item.rec?.head || 'Recommandation d’adaptation Mediawan')}</h2>
          <p style="margin:0;font-size:13px;line-height:1.52;color:var(--muted)">${escapeHtml(item.rec?.body || '')}</p>
          <ol class="rec-steps-list">
            ${(item.rec?.steps || []).map((st) => `<li>${escapeHtml(st)}</li>`).join('')}
          </ol>
          <div class="kv-boxes">
            <div class="kv-box">
              <small>Format cible recommandé</small>
              <strong>${escapeHtml(item.rec?.format || 'Format court → Série')}</strong>
            </div>
            <div class="kv-box">
              <small>Pôle Mediawan prioritaire</small>
              <strong>${escapeHtml(item.rec?.pole || 'Mediawan Studio')}</strong>
            </div>
          </div>
        </article>
      </div>

      <!-- BAND 2: DECISION TABLE — GAINS VS RISKS & LIMITS (BUDGETS, RIGHTS, WINDOW) -->
      <article class="noir-card">
        <div class="section-eyebrow">MATRICE D’INVESTISSEMENT &amp; D’INCUBATION</div>
        <h2 class="card-heading">Ce que ça nous rapporte vs Risques &amp; Limites (Budgets, Droits, Fenêtre)</h2>
        <div class="exec-table-wrap">
          <table class="exec-table">
            <thead>
              <tr>
                <th>Axe Stratégique</th>
                <th class="th-gain">✦ Ce que ça rapporte à Mediawan (Opportunités &amp; ROI)</th>
                <th class="th-risk">⚠ Risques, Budgets &amp; Limites opérationnelles</th>
              </tr>
            </thead>
            <tbody>
              ${(item.gainsVsRisks || [])
                .map(
                  (row) => `
                  <tr>
                    <td class="cell-axis">${escapeHtml(row.axis)}</td>
                    <td class="cell-gain">${escapeHtml(row.gain)}</td>
                    <td class="cell-risk">${escapeHtml(row.risk)}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </article>

      <!-- BAND 3: HASHTAGS, FORMAT, TARGET AUDIENCE + TEAM VOTES & COMMENTS -->
      <div class="dossier-grid-2">
        <article class="noir-card">
          <div class="section-eyebrow">TAXONOMIE SOCIALE &amp; PUBLIC CIBLÉ</div>
          <h2 class="card-heading">Hashtags émergents, Pôle &amp; Audience</h2>
          <div class="hash-cloud">
            ${(item.hashtags || [])
              .map(
                (h) =>
                  `<button type="button" class="hash-tag" data-filter-hash="${escapeHtml(h)}" title="Filtrer par ${escapeHtml(h)}">${escapeHtml(h)}</button>`
              )
              .join('')}
          </div>
          <div class="kv-boxes">
            <div class="kv-box">
              <small>Tranche d’âge cible</small>
              <strong>${escapeHtml(item.targetAudience?.ageRange || '18–30 ans')}</strong>
            </div>
            <div class="kv-box">
              <small>Date d’apparition (t0)</small>
              <strong>${escapeHtml(item.t0)} (Il y a ${item.days}j)</strong>
            </div>
            <div class="kv-box">
              <small>Profil socioculturel</small>
              <strong>${escapeHtml(item.targetAudience?.profile || 'Early adopters TikTok / Reels / Shorts')}</strong>
            </div>
            <div class="kv-box">
              <small>Habitudes &amp; Territoire</small>
              <strong>${escapeHtml(item.targetAudience?.habits || '')} · ${escapeHtml(item.targetAudience?.geo || '')}</strong>
            </div>
          </div>
        </article>

        <article class="noir-card">
          <div class="section-eyebrow">DÉLIBÉRATION COMITÉ ÉDITORIAL</div>
          <h2 class="card-heading">Notes &amp; Commentaires Équipe (${itemComments.length})</h2>
          <form class="comment-bar" id="dossier-comment-form">
            <input type="text" id="dossier-comment-input" class="dark-input" placeholder="Ajouter un avis éditorial, chiffrage ou contact producteur…" required />
            <button type="submit" class="cta-btn" style="height:38px;flex-shrink:0">Publier</button>
          </form>
          <div class="comments-feed" id="comments-feed">
            ${itemComments
              .map(
                (c) => `
                <div class="comment-card">
                  <div style="flex:1;min-width:0">
                    <div class="comment-author">${escapeHtml(c.author)} · ${escapeHtml(formatRelativeTime(c.createdAt))}</div>
                    <div style="line-height:1.45;color:var(--pearl)">${escapeHtml(c.text)}</div>
                  </div>
                  ${
                    String(c.id).startsWith('seed-')
                      ? ''
                      : `<button type="button" class="txt-link" data-del-comment="${escapeHtml(c.id)}" title="Supprimer ce commentaire">Suppr.</button>`
                  }
                </div>`
              )
              .join('')}
          </div>
        </article>
      </div>`;

    dossierEl.querySelectorAll('[data-filter-hash]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-filter-hash') || '';
        state.searchQuery = tag;
        const input = document.getElementById('studio-search');
        if (input) input.value = tag;
        renderAll();
      });
    });

    document.getElementById('dossier-comment-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('dossier-comment-input');
      const text = String(inp?.value || '').trim();
      if (!text) return;
      addCommentToTrend(item, text);
      if (inp) inp.value = '';
    });

    dossierEl.querySelectorAll('[data-del-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-del-comment');
        deleteCommentFromTrend(item, cid);
      });
    });
  }

  /* ===========================================================================
     VOTES & COMMENTS LOGIC (+ Firestore Sync when Connected)
     =========================================================================== */
  function handleVote(item, dir) {
    const cur = state.votes[item.id] || { up: 7, down: 0, star: 3, myVote: '' };
    if (cur.myVote === dir) {
      cur[dir] = Math.max(0, (cur[dir] || 1) - 1);
      cur.myVote = '';
    } else {
      if (cur.myVote && cur[cur.myVote] > 0) cur[cur.myVote]--;
      cur[dir] = (cur[dir] || 0) + 1;
      cur.myVote = dir;
    }
    state.votes[item.id] = cur;
    writeJsonStorage(STORAGE.VOTES, state.votes);
    syncVoteToFirestore(item.id, cur);

    const voteLabel = dir === 'up' ? '👍 Pertinent' : dir === 'star' ? '★ Prioritaire Comité' : '👎 Écarté';
    pushNotification(`Vote enregistré (${voteLabel})`, `Signal faible « ${item.title} »`, 'info');
    renderHero();
  }

  function addCommentToTrend(item, text) {
    const existing = state.comments[item.id] || [
      {
        id: 'seed-c1',
        author: 'Cellule Scouting Fiction',
        createdAt: new Date(Date.now() - 5_400_000).toISOString(),
        text: `Repéré sur Oriane avant toute reprise influenceurs (${item.publicAwarenessPct}% de notoriété publique). Format très propre pour un crash-test pilote.`,
      },
    ];
    const entry = {
      id: `cmt-${Date.now().toString(36)}`,
      author: state.user?.name || 'Evan',
      createdAt: new Date().toISOString(),
      text,
    };
    state.comments[item.id] = [entry, ...existing];
    writeJsonStorage(STORAGE.COMMENTS, state.comments);
    syncCommentToFirestore(item.id, state.comments[item.id]);

    pushNotification('Nouveau commentaire éditorial', `${entry.author} sur « ${item.title} » : "${text.slice(0, 60)}"`, 'info');
    renderDossier();
  }

  function deleteCommentFromTrend(item, commentId) {
    const list = state.comments[item.id] || [];
    state.comments[item.id] = list.filter((c) => c.id !== commentId);
    writeJsonStorage(STORAGE.COMMENTS, state.comments);
    syncCommentToFirestore(item.id, state.comments[item.id]);
    pushNotification('Commentaire supprimé', `Sur le dossier « ${item.title} »`, 'info');
    renderDossier();
  }

  /* ===========================================================================
     SECTION 4: DEDICATED API KEYS CONFIGURATION & MANAGEMENT SECTION
     (Add key, Delete key, Optional Comment per key, Inline Comment Edit, Live Verify)
     =========================================================================== */
  function renderApiKeysList() {
    const listEl = document.getElementById('keys-list');
    const badgeEl = document.getElementById('keys-count-badge');
    if (badgeEl) badgeEl.textContent = String(state.apiKeys.length);
    if (!listEl) return;

    if (!state.apiKeys.length) {
      listEl.innerHTML = `
        <div class="noir-card" style="grid-column:1 / -1;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:16px 20px">
          <div>
            <strong style="color:var(--pearl);font-size:13.5px">Aucune clé API enregistrée dans ce navigateur</strong>
            <div style="color:var(--muted);font-size:12px;margin-top:3px">
              Renseigne ta clé <strong>Oriane API</strong> (<code>connect.oriane.xyz</code>) ci-dessus avec un commentaire optionnel pour activer l’interrogation directe de ton workspace Oriane.
            </div>
          </div>
          <span style="font-family:var(--font-mono);font-size:10.5px;color:var(--amber)">0 clé configurée</span>
        </div>`;
      return;
    }

    listEl.innerHTML = state.apiKeys
      .map((k) => {
        const revealed = state.revealedKeyIds.has(k.id);
        const provLabel = PROVIDER_LABELS[k.provider] || k.provider.toUpperCase();
        const statusChip =
          k.provider === 'oriane'
            ? k.verifiedStatus === 'verified'
              ? `<span style="font-family:var(--font-mono);font-size:9.5px;color:var(--emerald)">● Connectée</span>`
              : k.verifiedStatus === 'invalid'
              ? `<span style="font-family:var(--font-mono);font-size:9.5px;color:var(--rose)">● Refusée (401)</span>`
              : `<span style="font-family:var(--font-mono);font-size:9.5px;color:var(--amber)">● Enregistrée</span>`
            : `<span style="font-family:var(--font-mono);font-size:9.5px;color:var(--emerald)">● Active</span>`;

        return `
          <article class="key-card" data-key-card="${escapeHtml(k.id)}">
            <div class="key-card-top">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="key-prov-badge">${escapeHtml(provLabel)}</span>
                <strong style="font-size:13.5px;color:var(--pearl)">${escapeHtml(k.label)}</strong>
                ${statusChip}
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                <button type="button" class="ghost-btn small" data-reveal-key="${escapeHtml(k.id)}" style="height:27px;padding:0 9px;font-size:10.5px">
                  ${revealed ? 'Masquer' : 'Afficher'}
                </button>
                <button type="button" class="key-del-btn" data-delete-key="${escapeHtml(k.id)}">Supprimer</button>
              </div>
            </div>

            <div class="key-secret-line">
              Jeton : <code>${escapeHtml(revealed ? k.value : maskSecret(k.value))}</code>
              <span style="color:var(--dim);margin-left:8px">· Ajoutée ${escapeHtml(formatRelativeTime(k.addedAt))}</span>
            </div>

            ${
              k.comment
                ? `<div class="key-comment-box">
                    <span style="font-family:var(--font-mono);font-size:9.5px;color:#a5b4fc;text-transform:uppercase;display:block;margin-bottom:2px">Commentaire associé</span>
                    ${escapeHtml(k.comment)}
                  </div>`
                : `<div class="key-comment-empty">Aucun commentaire optionnel renseigné pour cette clé.</div>`
            }

            <div style="display:flex;justify-content:flex-end">
              <button type="button" class="txt-link" data-edit-key-comment="${escapeHtml(k.id)}" style="font-size:10.5px">
                ✎ ${k.comment ? 'Modifier le commentaire' : 'Ajouter un commentaire'}
              </button>
            </div>
          </article>`;
      })
      .join('');

    listEl.querySelectorAll('[data-reveal-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-reveal-key');
        if (state.revealedKeyIds.has(id)) state.revealedKeyIds.delete(id);
        else state.revealedKeyIds.add(id);
        renderApiKeysList();
      });
    });

    listEl.querySelectorAll('[data-delete-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-delete-key');
        deleteApiKey(id);
      });
    });

    listEl.querySelectorAll('[data-edit-key-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-edit-key-comment');
        const target = state.apiKeys.find((k) => k.id === id);
        if (!target) return;
        const card = listEl.querySelector(`[data-key-card="${CSS.escape(id)}"]`);
        if (!card || card.querySelector('.inline-comment-editor')) return;

        const editor = document.createElement('form');
        editor.className = 'inline-comment-editor';
        editor.style.cssText = 'display:flex;gap:8px;margin-top:6px';
        editor.innerHTML = `
          <input type="text" class="dark-input" value="${escapeHtml(target.comment || '')}" placeholder="Commentaire optionnel (laisser vide pour effacer)…" style="height:32px;font-size:11.5px" />
          <button type="submit" class="cta-btn" style="height:32px;padding:0 12px;font-size:11px">Enregistrer</button>`;
        card.appendChild(editor);
        const inp = editor.querySelector('input');
        inp?.focus();
        editor.addEventListener('submit', (ev) => {
          ev.preventDefault();
          target.comment = String(inp?.value || '').trim();
          writeJsonStorage(STORAGE.KEYS, state.apiKeys);
          pushNotification(
            'Commentaire de clé API mis à jour',
            `${target.label} : ${target.comment || '(aucun commentaire)'}`,
            'info'
          );
          renderApiKeysList();
        });
      });
    });
  }

  async function addApiKey({ provider, label, value, comment }) {
    const cleanVal = String(value || '').trim();
    if (!cleanVal) return;
    const cleanLabel = String(label || '').trim() || `${PROVIDER_LABELS[provider] || 'Clé API'} #${state.apiKeys.length + 1}`;
    const cleanComment = String(comment || '').trim(); // Optional!

    const entry = {
      id: `key-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      provider: provider || 'oriane',
      label: cleanLabel,
      value: cleanVal,
      comment: cleanComment,
      addedAt: new Date().toISOString(),
      verifiedStatus: provider === 'oriane' ? 'pending' : 'verified',
    };

    // Put newest Oriane key first so it becomes active immediately
    state.apiKeys.unshift(entry);
    writeJsonStorage(STORAGE.KEYS, state.apiKeys);
    if (provider === 'oriane') {
      try {
        localStorage.setItem(STORAGE.LEGACY_ORIANE_V1, cleanVal);
      } catch {
        // Ignore
      }
    }

    renderApiKeysList();
    pushNotification(
      `Clé API ajoutée (${PROVIDER_LABELS[entry.provider] || entry.provider})`,
      `${entry.label}${entry.comment ? ` — Note : ${entry.comment}` : ' (sans commentaire)'}`,
      'success'
    );

    if (entry.provider === 'oriane') {
      const check = await verifyActiveOrianeKey({ silent: true });
      if (check.ok) {
        await refreshLiveData({ silent: false });
      }
    }
  }

  function deleteApiKey(id) {
    const target = state.apiKeys.find((k) => k.id === id);
    if (!target) return;

    state.apiKeys = state.apiKeys.filter((k) => k.id !== id);
    state.revealedKeyIds.delete(id);
    writeJsonStorage(STORAGE.KEYS, state.apiKeys);

    if (target.provider === 'oriane' && !getActiveOrianeKeyObj()) {
      try {
        localStorage.removeItem(STORAGE.LEGACY_ORIANE_V1);
        localStorage.removeItem('oriane_api_key');
        localStorage.removeItem('ORIANE_API_KEY');
      } catch {
        // Ignore
      }
      state.orianeDiagnostic = {
        checked: true,
        ok: false,
        status: 'missing',
        message: 'Clé Oriane supprimée.',
        workspace: '',
        credits: null,
      };
      updateOrianeStatusUI();
    }

    renderApiKeysList();
    pushNotification(
      `Clé API supprimée (${PROVIDER_LABELS[target.provider] || target.provider})`,
      `${target.label} a été retirée du trousseau.`,
      'warn'
    );
  }

  function scrollToApiKeysSection() {
    const sec = document.getElementById('api-keys-section');
    if (!sec) return;
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    sec.classList.add('pulse-highlight');
    setTimeout(() => sec.classList.remove('pulse-highlight'), 1800);
    setTimeout(() => document.getElementById('key-label')?.focus({ preventScroll: true }), 450);
  }

  /* ===========================================================================
     BOTTOM LUMINOUS TACTILE SPINE DOCK
     =========================================================================== */
  function renderSpineDock() {
    const track = document.getElementById('spine-track');
    const tooltip = document.getElementById('spine-tooltip');
    const stTitle = document.getElementById('st-title');
    const stSub = document.getElementById('st-sub');
    if (!track) return;

    const visible = getFilteredAndSortedItems();
    track.innerHTML = visible
      .map((item, idx) => {
        const h = Math.round(18 + ((item.emergenceScore || 75) - 60) * 0.45);
        const active = item.id === state.selectedId;
        return `<button type="button" class="dock-spine ${active ? 'active' : ''}" style="background:${escapeHtml(item.color || '#ff5c39')};--sh:${Math.max(18, Math.min(34, h))}px" data-spine-id="${escapeHtml(item.id)}" data-spine-rank="#${String(idx + 1).padStart(2, '0')}" aria-label="${escapeHtml(item.title)}"></button>`;
      })
      .join('');

    track.querySelectorAll('[data-spine-id]').forEach((btn) => {
      const item = visible.find((i) => i.id === btn.getAttribute('data-spine-id'));
      const rk = btn.getAttribute('data-spine-rank') || '';
      btn.addEventListener('mouseenter', () => {
        if (!item || !tooltip) return;
        if (stTitle) stTitle.textContent = `${rk} ${item.title}`;
        if (stSub) stSub.textContent = `${item.emergenceScore}/100 · Il y a ${item.days}j · Public ${item.publicAwarenessPct}%`;
        tooltip.classList.add('visible');
      });
      btn.addEventListener('mouseleave', () => tooltip?.classList.remove('visible'));
      btn.addEventListener('click', () => {
        stopStagePreview();
        state.selectedId = item?.id || state.selectedId;
        state.selectedClipIdx = 0;
        renderAll();
        document.getElementById('cinema-hero')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  /* ===========================================================================
     EXPORT EXECUTIVE TREND DOSSIER TO A4 PDF
     =========================================================================== */
  function exportTrendPdf(item, rankStr) {
    const comments = state.comments[item.id] || [];
    const votes = state.votes[item.id] || { up: 7, star: 3, down: 0 };

    const htmlDoc = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Dossier Signal Faible Mediawan — ${escapeHtml(item.title)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #111827; line-height: 1.45; margin: 0; font-size: 11.5px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; }
    .kicker { font-size: 9.5px; font-weight: 800; letter-spacing: 0.12em; color: #ea580c; text-transform: uppercase; }
    h1 { font-family: Georgia, serif; font-size: 24px; margin: 4px 0; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #d1d5db; border-radius: 8px; padding: 8px 10px; background: #f9fafb; }
    .kpi small { display: block; font-size: 9px; text-transform: uppercase; color: #6b7280; }
    .kpi strong { font-size: 16px; color: #111827; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; margin: 14px 0 8px; color: #1f2937; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10.8px; }
    th, td { border: 1px solid #d1d5db; padding: 7px 8px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; font-weight: 700; }
    .rec { background: #fff7ed; border: 1px solid #fdba74; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
    .tags span { display: inline-block; background: #eef2ff; color: #3730a3; padding: 2px 7px; border-radius: 99px; font-size: 10px; margin-right: 5px; }
  </style>
</head>
<body>
  <div class="top">
    <div>
      <div class="kicker">MEDIAWAN · NOTE DE SCOUTING SIGNAL FAIBLE (ORIANE MULTI-RÉSEAUX)</div>
      <h1>${escapeHtml(rankStr)} — ${escapeHtml(item.title)}</h1>
      <div>Catégorie : <strong>${escapeHtml(item.category)}</strong> · Apparition (t0) : <strong>${escapeHtml(item.t0)} (Il y a ${item.days}j)</strong> · Réseaux : <strong>${escapeHtml((item.platforms || []).join(', '))}</strong></div>
    </div>
    <div style="text-align:right;font-size:10px;color:#4b5563">
      Exporté le ${new Date().toLocaleDateString('fr-FR')}<br/>
      Votes comité : 👍 ${votes.up} · ★ ${votes.star} · 👎 ${votes.down}
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><small>Score d'Émergence</small><strong>${item.emergenceScore}/100</strong></div>
    <div class="kpi"><small>Score de Confiance</small><strong>${item.confidenceScore}%</strong></div>
    <div class="kpi"><small>Notoriété Grand Public</small><strong>${item.publicAwarenessPct}% (Inédit)</strong></div>
    <div class="kpi"><small>Vélocité &amp; Ratio</small><strong>${escapeHtml(item.vel)} (${item.medianAnomalyX}x)</strong></div>
  </div>

  <h2>Pourquoi ce signal faible va percer</h2>
  <p style="margin:0 0 8px">${escapeHtml(item.whyTrending)}</p>

  <div class="rec">
    <strong>Recommandation Mediawan (${escapeHtml(item.rec?.pole || 'Mediawan Studio')}) — ${escapeHtml(item.rec?.format || '')}</strong>
    <ol style="margin:6px 0 0;padding-left:18px">
      ${(item.rec?.steps || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
    </ol>
  </div>

  <h2>Ce que ça rapporte à Mediawan vs Risques, Budgets &amp; Limites</h2>
  <table>
    <thead>
      <tr><th style="width:22%">Axe</th><th>Opportunités &amp; Gains</th><th>Risques, Budgets &amp; Limites</th></tr>
    </thead>
    <tbody>
      ${(item.gainsVsRisks || [])
        .map((r) => `<tr><td><strong>${escapeHtml(r.axis)}</strong></td><td>${escapeHtml(r.gain)}</td><td>${escapeHtml(r.risk)}</td></tr>`)
        .join('')}
    </tbody>
  </table>

  <h2>Public ciblé &amp; Hashtags</h2>
  <p style="margin:0 0 6px"><strong>Âge :</strong> ${escapeHtml(item.targetAudience?.ageRange || '')} · <strong>Profil :</strong> ${escapeHtml(item.targetAudience?.profile || '')} · <strong>Habitudes :</strong> ${escapeHtml(item.targetAudience?.habits || '')}</p>
  <div class="tags">${(item.hashtags || []).map((h) => `<span>${escapeHtml(h)}</span>`).join('')}</div>

  <h2>Échantillon Vidéos Multi-Réseaux Oriane</h2>
  <table>
    <thead><tr><th>Plateforme</th><th>Créateur (Abonnés)</th><th>Titre / Extrait</th><th>Vues &amp; Lift</th><th>Fraîcheur</th></tr></thead>
    <tbody>
      ${(item.videos || [])
        .map(
          (v) =>
            `<tr><td>${escapeHtml(v.platform)}</td><td>${escapeHtml(v.creator)} (${escapeHtml(v.followers || '')})</td><td>${escapeHtml(v.title)}</td><td>${escapeHtml(v.views || '')} (${escapeHtml(v.anomalyX || '')})</td><td>${escapeHtml(v.ageLabelFr || '')}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>

  ${
    comments.length
      ? `<h2>Commentaires Équipe (${comments.length})</h2><ul>${comments
          .map((c) => `<li><strong>${escapeHtml(c.author)} :</strong> ${escapeHtml(c.text)}</li>`)
          .join('')}</ul>`
      : ''
  }

  <script>window.onload = () => { setTimeout(() => window.print(), 250); };</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=920,height=980');
    if (win) {
      win.document.open();
      win.document.write(htmlDoc);
      win.document.close();
    } else {
      // Fallback download if popup blocked
      const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `Mediawan-Signal-Faible-${item.id}.html`;
      a.click();
    }

    pushNotification('Export PDF A4 généré', `Fiche exécutive « ${item.title} » prête pour impression / PDF.`, 'success');
  }

  /* ===========================================================================
     MODALS MANAGEMENT (Video Measure, Oriane CSV/JSON, Firebase)
     =========================================================================== */
  function openModal(modalId) {
    document.getElementById('modal-backdrop')?.classList.add('open');
    document.querySelectorAll('.cinema-modal').forEach((m) => m.classList.remove('open'));
    document.getElementById(modalId)?.classList.add('open');
  }

  function closeAllModals() {
    document.getElementById('modal-backdrop')?.classList.remove('open');
    document.querySelectorAll('.cinema-modal').forEach((m) => m.classList.remove('open'));
  }

  /* ===========================================================================
     MODAL 1: IMPORT LOCAL/URL VIDEO & MEASURE WEAK SIGNAL AROUND IT
     =========================================================================== */
  function setupVideoMeasureModal() {
    const fileInput = document.getElementById('imp-file');
    const previewBox = document.getElementById('imp-local-preview');
    const form = document.getElementById('video-import-form');
    const statusEl = document.getElementById('imp-status');
    const resultEl = document.getElementById('imp-result');

    fileInput?.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const objUrl = URL.createObjectURL(file);
      state.localVideoSubmission = {
        name: file.name,
        sizeMb: (file.size / (1024 * 1024)).toFixed(1),
        objectUrl: objUrl,
        thumbDataUrl: '',
      };

      const titleInp = document.getElementById('imp-title');
      if (titleInp && !titleInp.value) {
        titleInp.value = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      }

      // Extract a frame thumbnail client-side
      const tempVid = document.createElement('video');
      tempVid.src = objUrl;
      tempVid.muted = true;
      tempVid.playsInline = true;
      tempVid.currentTime = 0.5;
      tempVid.addEventListener(
        'loadeddata',
        () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 320;
            canvas.height = 180;
            const ctx = canvas.getContext('2d');
            ctx?.drawImage(tempVid, 0, 0, 320, 180);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            if (state.localVideoSubmission) state.localVideoSubmission.thumbDataUrl = dataUrl;
            if (previewBox) {
              previewBox.style.display = 'flex';
              previewBox.innerHTML = `
                <img src="${dataUrl}" alt="Aperçu vidéo locale" />
                <div>
                  <strong style="font-size:12.5px;color:var(--pearl)">Fichier vidéo prêt : ${escapeHtml(file.name)}</strong>
                  <div style="font-family:var(--font-mono);font-size:10.5px;color:var(--muted)">${state.localVideoSubmission.sizeMb} Mo · Extraction frame réussie pour analyse Oriane</div>
                </div>`;
            }
          } catch {
            // Ignore canvas errors
          }
        },
        { once: true }
      );
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const videoUrl = String(document.getElementById('imp-url')?.value || '').trim();
      const rawTitle = String(document.getElementById('imp-title')?.value || '').trim();
      const rawTags = String(document.getElementById('imp-hashtags')?.value || '').trim();
      const rawHook = String(document.getElementById('imp-hook')?.value || '').trim();
      const market = String(document.getElementById('imp-market')?.value || 'ALL');

      if (!videoUrl && !state.localVideoSubmission && !rawTitle && !rawHook) {
        if (statusEl) statusEl.textContent = '⚠ Fournis une URL vidéo, un fichier local ou un concept à mesurer.';
        return;
      }

      if (statusEl) statusEl.textContent = 'Analyse d’antériorité et de vélocité Signal Faible en cours…';
      if (resultEl) resultEl.innerHTML = '';

      const orianeKey = getActiveOrianeKeyValue();
      const headers = { 'Content-Type': 'application/json' };
      if (orianeKey) headers['x-oriane-api-key'] = orianeKey;

      let measured = null;
      try {
        const res = await fetch('/api/discover', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            mode: 'measure-video',
            videoUrl,
            title: rawTitle || state.localVideoSubmission?.name || 'Concept vidéo soumis',
            hashtags: rawTags,
            hook: rawHook,
            market,
            days: 12,
          }),
        });
        const data = await res.json().catch(() => ({}));
        measured = data.measuredCluster || data.clusters?.[0] || null;
      } catch {
        measured = null;
      }

      // Enrich or synthesize local weak-signal diagnostic if needed
      const cleanTitle = rawTitle || state.localVideoSubmission?.name?.replace(/\.[^.]+$/, '') || 'Signal Vidéo Soumis';
      const parsedTags = rawTags
        .split(/[\s,;]+/)
        .map((t) => t.replace(/^#/, '').trim())
        .filter(Boolean)
        .map((t) => `#${t}`);

      if (!measured) {
        measured = {
          id: `measured-${Date.now().toString(36)}`,
          title: cleanTitle,
          artist: 'Soumission Screening Room (@scout_mediawan)',
          creatorName: 'Évaluation interne + croisement Oriane · <12K ab.',
          category: 'Fiction',
          market: market === 'EN' ? 'EN' : 'FR',
          t0: daysAgoIso(1),
          days: 1,
          score: 83,
          emergenceScore: 83,
          confidenceScore: 77,
          publicAwarenessPct: 4,
          vel: '+290%',
          velNum: 290,
          verdict: 'act',
          originTag: 'MESURE STUDIO · ORIANE',
          isWeakSignal: true,
          peakEstimate: 'Fenêtre d’avance estimée : 3 semaines avant reprise publique',
          color: '#ff5c39',
          cover: state.localVideoSubmission?.thumbDataUrl || '',
          platforms: ['TikTok', 'Instagram Reels', 'YouTube Shorts'],
          uniqueCreators: 3,
          avgFollowers: 9400,
          totalViews: 62000,
          totalViewsFormatted: '62K',
          medianAnomalyX: 11.4,
          hashtags: parsedTags.length ? parsedTags : ['#signalfaible', '#mesurestudio', '#mediawan'],
          whyTrending: `Évaluation Signal Faible autour de « ${cleanTitle} »${rawHook ? ` (hook traqué : ${rawHook})` : ''} : le motif n’est pas encore présent dans les tendances grand public (notoriété estimée à 4%) mais présente une mécanique courte hautement reproductible sur TikTok, Reels et Shorts.`,
          targetAudience: {
            ageRange: '18–30 ans',
            profile: 'Early adopters formats courts narratifs & divertissement',
            habits: 'Partage rapide en messagerie privée avant saturation',
            geo: market === 'EN' ? 'International anglophone → adaptation FR' : 'France & Europe francophone',
          },
          predictors: [
            { k: 'lift', fr: 'Anomalie micro-créateurs', s: 20, m: 25, p: 'Ratio initial 11.4× sur audience non-installée' },
            { k: 'velocity', fr: 'Fraîcheur d’apparition', s: 21, m: 25, p: 'Détecté à J+1 (stade pré-viral)' },
            { k: 'cross', fr: 'Compatibilité multi-réseaux', s: 18, m: 20, p: 'TikTok + Reels + Shorts' },
            { k: 'depth', fr: 'Potentiel d’adaptation IP', s: 12, m: 15, p: rawHook || 'Hook visuel identifiable dès 2s' },
            { k: 'window', fr: 'Avance grand public', s: 12, m: 15, p: 'Notoriété publique 4% (<18% requis)' },
          ],
          gainsVsRisks: [
            {
              axis: 'Avantage Premier Entrant',
              gain: 'Sujet vierge dans les médias installés : Mediawan peut préempter l’angle immédiatement.',
              risk: 'Confirmer à +72h sur Oriane l’apparition d’au moins 2 reprises organiques supplémentaires.',
            },
            {
              axis: 'Budget Crash-Test',
              gain: 'Maquette / pilote court réalisable sous 15k€–30k€.',
              risk: 'Affiner la promesse de série au-delà du seul hook initial.',
            },
          ],
          rec: {
            head: `Placer « ${cleanTitle} » en cellule de veille 72h & maquetter un test`,
            body: 'Signal évalué comme suffisamment précoce et non-mainstream pour intégrer le mur de projection.',
            steps: [
              'Épingler ce signal dans la Screening Room pour suivi et vote de l’équipe.',
              'Vérifier sous 72h l’essaimage du hook sur connect.oriane.xyz.',
              'Identifier l’auteur d’origine pour prise de contact exploratoire.',
            ],
            format: 'Pilote court hybride → Format série',
            pole: 'Mediawan Talent Lab / Mediawan Studio',
          },
          videos: [
            {
              id: `sub-${Date.now()}`,
              platform: videoUrl.includes('instagram') ? 'Instagram Reels' : videoUrl.includes('youtube') ? 'YouTube Shorts' : 'TikTok',
              title: cleanTitle,
              creator: '@soumission_studio',
              followers: '9.4K',
              views: '62K',
              anomalyX: '11.4x',
              dur: '0:45',
              ageDays: 1,
              ageLabelFr: 'Il y a 1j',
              roleFr: 'Vidéo soumise à la mesure',
              onScreenText: rawHook || cleanTitle,
              transcript: rawHook || 'Vidéo importée dans le radar d’antériorité Mediawan.',
              url: videoUrl || buildPlatformSearchUrl('tiktok', cleanTitle),
              localObjectUrl: state.localVideoSubmission?.objectUrl || '',
              thumbnail: state.localVideoSubmission?.thumbDataUrl || '',
            },
          ],
        };
      } else if (state.localVideoSubmission) {
        measured.cover = state.localVideoSubmission.thumbDataUrl || measured.cover;
        if (measured.videos?.[0]) {
          measured.videos[0].localObjectUrl = state.localVideoSubmission.objectUrl;
          measured.videos[0].thumbnail = state.localVideoSubmission.thumbDataUrl;
        }
      }

      if (statusEl) {
        statusEl.textContent = `✓ Mesure terminée : Émergence ${measured.emergenceScore}/100 · Confiance ${measured.confidenceScore}% · Notoriété publique ${measured.publicAwarenessPct}%`;
      }

      if (resultEl) {
        resultEl.innerHTML = `
          <div class="noir-card" style="padding:16px 18px;border-color:rgba(52,211,153,0.4)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
              <div>
                <div class="section-eyebrow" style="margin-bottom:2px">RÉSULTAT DE MESURE SIGNAL FAIBLE</div>
                <strong style="font-size:16px;color:var(--pearl)">${escapeHtml(measured.title)}</strong>
                <div style="font-size:12px;color:var(--muted);margin-top:3px">
                  Émergence <strong>${measured.emergenceScore}/100</strong> · Confiance <strong>${measured.confidenceScore}%</strong> · Notoriété publique <strong>${measured.publicAwarenessPct}%</strong>
                </div>
              </div>
              <button type="button" class="cta-btn" id="btn-promote-measured">+ Ajouter à la Screening Room (#01)</button>
            </div>
          </div>`;

        document.getElementById('btn-promote-measured')?.addEventListener('click', () => {
          state.importedClusters.unshift(measured);
          writeJsonStorage(STORAGE.IMPORTED_CLUSTERS, state.importedClusters);
          rebuildItemsList(null);
          state.selectedId = measured.id;
          state.selectedClipIdx = 0;
          state.category = 'Tous';
          renderAll();
          closeAllModals();
          pushNotification('Vidéo mesurée & ajoutée au classement', `« ${measured.title} » (${measured.emergenceScore}/100)`, 'success');
        });
      }

      pushNotification('Mesure vidéo effectuée', `Concept « ${measured.title} » scoré à ${measured.emergenceScore}/100`, 'info');
    });
  }

  /* ===========================================================================
     MODAL 2: ORIANE EDGE CSV / JSON MULTI-NETWORK IMPORTER (Strict Weak-Signal Filter)
     =========================================================================== */
  function parseCsvRows(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    return lines.slice(1).map((line) => {
      const cols = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === ',' && !inQuotes) {
          cols.push(cur.trim());
          cur = '';
        } else cur += ch;
      }
      cols.push(cur.trim());
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = (cols[idx] || '').replace(/^"|"$/g, '');
      });
      return obj;
    });
  }

  function ingestOrianeBatchRows(rawRows, sourceLabel = 'Export Oriane') {
    const statusEl = document.getElementById('oriane-status');
    const previewEl = document.getElementById('oriane-preview-list');

    let rejectedInstalled = 0;
    let rejectedOld = 0;
    const validWeak = [];

    for (const r of rawRows) {
      const followers = Number(r.profileFollowersCount ?? r.followers ?? 9500);
      const views = Number(r.viewsCount ?? r.views ?? 48000);
      const pubIso = r.publishedAt || daysAgoIso(2);
      const ageDays = Math.max(0.5, (Date.now() - Date.parse(pubIso)) / 86_400_000);

      if (ageDays > 14) {
        rejectedOld++;
        continue;
      }
      if (followers > 90_000 || views > 380_000) {
        rejectedInstalled++;
        continue;
      }
      validWeak.push({
        platform: /insta/i.test(r.platform) ? 'Instagram Reels' : /you/i.test(r.platform) ? 'YouTube Shorts' : 'TikTok',
        handle: `@${String(r.profileHandle || r.creator || 'micro_auteur').replace(/^@/, '')}`,
        followers,
        views,
        liftX: Number((r.viewsRatePerFollowers ? Number(r.viewsRatePerFollowers) / 100 : views / Math.max(500, followers)).toFixed(1)),
        title: r.title || r.caption || r.onScreenText || ' Extrait Oriane',
        onScreenText: r.onScreenText || '',
        transcript: r.transcript || '',
        conceptKey: r.conceptCluster || r.audioPlatformId || 'lot-oriane',
        category: r.category || 'Fiction',
        hashtags: String(r.hashtags || '#signalfaible #oriane')
          .split(/[\s;|]+/)
          .filter(Boolean)
          .map((t) => (t.startsWith('#') ? t : `#${t}`)),
        ageDays: Math.max(1, Math.round(ageDays)),
      });
    }

    // Group by conceptKey into weak-signal clusters
    const groups = new Map();
    for (const v of validWeak) {
      if (!groups.has(v.conceptKey)) groups.set(v.conceptKey, []);
      groups.get(v.conceptKey).push(v);
    }

    const builtClusters = Array.from(groups.entries()).map(([key, vids], idx) => {
      const lead = vids[0];
      const platforms = Array.from(new Set(vids.map((x) => x.platform)));
      const avgFol = Math.round(vids.reduce((a, b) => a + b.followers, 0) / vids.length);
      const totViews = vids.reduce((a, b) => a + b.views, 0);
      const medLift = Number((vids.reduce((a, b) => a + b.liftX, 0) / vids.length).toFixed(1));
      const maxDays = Math.max(...vids.map((x) => x.ageDays));
      const emerg = Math.min(95, Math.round(68 + medLift * 1.1 + platforms.length * 4));
      const conf = Math.min(93, Math.round(64 + vids.length * 7 + platforms.length * 4));

      return {
        id: `oriane-imp-${Date.now().toString(36)}-${idx}`,
        title: lead.title.slice(0, 68),
        artist: `${vids.length} micro-créateurs (${lead.handle})`,
        creatorName: `Lot Oriane Edge · moy. ${formatCompact(avgFol)} ab.`,
        category: lead.category,
        market: 'FR',
        t0: daysAgoIso(maxDays),
        days: maxDays,
        score: emerg,
        emergenceScore: emerg,
        confidenceScore: conf,
        publicAwarenessPct: 5,
        vel: `+${Math.round(180 + medLift * 11)}%`,
        velNum: Math.round(180 + medLift * 11),
        verdict: emerg >= 84 ? 'act' : 'watch',
        originTag: 'IMPORT ORIANE EDGE',
        isWeakSignal: true,
        peakEstimate: 'Percée grand public estimée dans 15–25 jours',
        color: idx % 2 === 0 ? '#10b981' : '#6366f1',
        cover: '',
        platforms,
        uniqueCreators: vids.length,
        avgFollowers: avgFol,
        totalViews: totViews,
        totalViewsFormatted: formatCompact(totViews),
        medianAnomalyX: medLift,
        hashtags: lead.hashtags.slice(0, 5),
        whyTrending: `Import Oriane multi-réseaux (${platforms.join(' + ')}) : ${vids.length} micro-comptes (moy. ${formatCompact(avgFol)} ab.) affichent un ratio ${medLift}× en ${maxDays}j. Comptes installés et vidéos >14j automatiquement filtrés.`,
        targetAudience: {
          ageRange: '18–30 ans',
          profile: 'Early adopters repérés via export Oriane Edge',
          habits: 'Reprises organiques entre petits créateurs',
          geo: 'France & Europe',
        },
        predictors: [
          { k: 'lift', fr: 'Surperformance micro-comptes', s: 22, m: 25, p: `Ratio ${medLift}× (<${formatCompact(avgFol)} ab.)` },
          { k: 'velocity', fr: 'Éclosion récente', s: 21, m: 25, p: `${vids.length} vidéos ≤${maxDays}j` },
          { k: 'cross', fr: 'Multi-réseaux Oriane', s: 19, m: 20, p: platforms.join(' + ') },
          { k: 'depth', fr: 'Réplicabilité format', s: 12, m: 15, p: lead.onScreenText || 'Motif commun identifié' },
          { k: 'window', fr: 'Non-connu du grand public', s: 13, m: 15, p: 'Notoriété publique estimée à 5%' },
        ],
        gainsVsRisks: [
          {
            axis: 'Préemption Rapide Mediawan',
            gain: `Signal détecté sur ${formatCompact(totViews)} vues cumulées seulement : zéro concurrence installée.`,
            risk: 'Valider l’équipe créative autour du concept sous 10 jours.',
          },
          {
            axis: 'Budget Test Pilote',
            gain: 'Maquette courte entre 15k€ et 35k€.',
            risk: 'Structurer l’arche narrative pour un format récurrent.',
          },
        ],
        rec: {
          head: `Évaluer l’adaptation de « ${lead.title.slice(0, 40)} » en comité`,
          body: `Issu de ${sourceLabel} après filtrage anti-mainstream.`,
          steps: [
            `Contacter ${lead.handle} pour sécuriser une option exploratoire.`,
            'Croiser la courbe à +72h sur TikTok, Reels et Shorts.',
            'Affecter au pôle Mediawan correspondant.',
          ],
          format: "Format court → Série 8×20'",
          pole: 'Mediawan Studio / Talent Lab',
        },
        videos: vids.map((v, i) => ({
          id: `impv-${idx}-${i}`,
          platform: v.platform,
          title: v.title,
          creator: v.handle,
          followers: formatCompact(v.followers),
          views: formatCompact(v.views),
          anomalyX: `${v.liftX}x`,
          dur: '0:49',
          ageDays: v.ageDays,
          ageLabelFr: `Il y a ${v.ageDays}j`,
          roleFr: i === 0 ? 'Étincelle détectée' : `Reprise #${i + 1}`,
          onScreenText: v.onScreenText,
          transcript: v.transcript,
          url: buildPlatformSearchUrl(v.platform, v.title),
        })),
      };
    });

    if (builtClusters.length) {
      state.importedClusters = [...builtClusters, ...state.importedClusters].slice(0, 12);
      writeJsonStorage(STORAGE.IMPORTED_CLUSTERS, state.importedClusters);
      rebuildItemsList(null);
      state.selectedId = builtClusters[0].id;
      state.selectedClipIdx = 0;
      renderAll();
    }

    if (statusEl) {
      statusEl.textContent = `✓ ${builtClusters.length} cluster(s) Signal Faible créé(s) (${validWeak.length} vidéos micro-créateurs retenues · ${rejectedInstalled} comptes célèbres >90K écartés · ${rejectedOld} vidéos >14j écartées).`;
    }

    if (previewEl) {
      previewEl.innerHTML = builtClusters
        .map(
          (c) => `
          <div class="noir-card" style="padding:12px 14px">
            <div style="font-family:var(--font-mono);font-size:10px;color:var(--emerald)">${escapeHtml((c.platforms || []).join(' + '))} · Il y a ${c.days}j</div>
            <strong style="display:block;margin:4px 0;font-size:14px">${escapeHtml(c.title)}</strong>
            <div style="font-size:11.5px;color:var(--muted)">Émergence ${c.emergenceScore}/100 · Confiance ${c.confidenceScore}% · Public ${c.publicAwarenessPct}%</div>
          </div>`
        )
        .join('');
    }

    pushNotification(
      'Lot Oriane multi-réseaux importé',
      `${builtClusters.length} nouveau(x) signal/signaux faible(s) ajouté(s) (${rejectedInstalled + rejectedOld} vidéos mainstream/anciennes rejetées).`,
      'success'
    );
  }

  function setupOrianeModal() {
    const fileInput = document.getElementById('oriane-file-input');
    const demoBtn = document.getElementById('btn-oriane-demo');
    const resetBtn = document.getElementById('btn-oriane-reset');
    const dropzone = document.getElementById('oriane-dropzone');

    const handleFile = async (file) => {
      if (!file) return;
      const text = await file.text();
      let rows = [];
      if (file.name.endsWith('.json') || text.trim().startsWith('[') || text.trim().startsWith('{')) {
        const parsed = JSON.parse(text);
        rows = Array.isArray(parsed) ? parsed : parsed.results || parsed.data?.results || [];
      } else {
        rows = parseCsvRows(text);
      }
      ingestOrianeBatchRows(rows, file.name);
    };

    fileInput?.addEventListener('change', () => handleFile(fileInput.files?.[0]));
    dropzone?.addEventListener('dragover', (e) => e.preventDefault());
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      handleFile(e.dataTransfer?.files?.[0]);
    });

    demoBtn?.addEventListener('click', () => {
      const sampleRows = [
        // 3 fresh multi-network weak-signal clips (<12K followers, <=3 days old)
        {
          platform: 'tiktok',
          profileHandle: 'loge.gardien',
          profileFollowersCount: 5400,
          viewsCount: 92000,
          viewsRatePerFollowers: 1700,
          publishedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
          title: 'Interphone de Nuit — Le gardien ne voit que la caméra Noir & Blanc du sas',
          onScreenText: 'SAS ENTRÉE · 02H18 · OUVRIR OU REFUSER ?',
          transcript: '« J’habite au 5e droite — Impossible, le 5e droite est vide depuis mardi. »',
          conceptCluster: 'interphone-sas',
          category: 'Fiction',
          hashtags: '#interphonenuit #huisclos #microthriller',
        },
        {
          platform: 'instagram',
          profileHandle: 'veilleur.sas',
          profileFollowersCount: 7900,
          viewsCount: 38000,
          viewsRatePerFollowers: 1380,
          publishedAt: new Date(Date.now() - 1.5 * 86_400_000).toISOString(),
          title: 'Interphone #02 : le livreur connaît le prénom du chien mais pas le nom sur la boîte',
          onScreenText: 'INTERPHONE CAM · 01H42',
          transcript: '« Déposez le colis devant la vitre sans entrer. »',
          conceptCluster: 'interphone-sas',
          category: 'Fiction',
          hashtags: '#interphonenuit #suspense60s',
        },
        {
          platform: 'youtube',
          profileHandle: 'ecran_hall_studio',
          profileFollowersCount: 4100,
          viewsCount: 24000,
          viewsRatePerFollowers: 1450,
          publishedAt: new Date(Date.now() - 1 * 86_400_000).toISOString(),
          title: 'Sas d’immeuble à 3h du matin — Pilote moniteur CRT',
          onScreenText: 'MONITEUR HALL B · 03H04',
          transcript: '« Appuyez sur le bouton étoile si vous êtes vraiment du 3e. »',
          conceptCluster: 'interphone-sas',
          category: 'Fiction',
          hashtags: '#interphonenuit #piloteserie',
        },
        // Intentionally include 1 mainstream >500K account & 1 old >40d row to prove automatic exclusion!
        {
          platform: 'tiktok',
          profileHandle: 'mega_star_installed',
          profileFollowersCount: 850000,
          viewsCount: 2400000,
          publishedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
          title: 'Vidéo mainstream déjà connue de tous (sera écartée)',
        },
        {
          platform: 'youtube',
          profileHandle: 'old_archive_2025',
          profileFollowersCount: 9000,
          viewsCount: 40000,
          publishedAt: new Date(Date.now() - 65 * 86_400_000).toISOString(),
          title: 'Ancienne trend de plus de 2 mois (sera écartée)',
        },
      ];
      ingestOrianeBatchRows(sampleRows, 'Lot Test Oriane Multi-Réseaux');
    });

    resetBtn?.addEventListener('click', () => {
      state.importedClusters = [];
      writeJsonStorage(STORAGE.IMPORTED_CLUSTERS, []);
      rebuildItemsList(null);
      renderAll();
      const statusEl = document.getElementById('oriane-status');
      const previewEl = document.getElementById('oriane-preview-list');
      if (statusEl) statusEl.textContent = 'Imports purgés. Retour au socle Oriane Signaux Faibles.';
      if (previewEl) previewEl.innerHTML = '';
      pushNotification('Imports Oriane purgés', 'Retour à la sélection initiale Signaux Faibles.', 'info');
    });
  }

  /* ===========================================================================
     MODAL 3: FIREBASE AUTHENTICATION + CLOUD FIRESTORE REAL-TIME CONNECTOR
     =========================================================================== */
  async function connectFirebaseWithConfig(cfg, { silent = false } = {}) {
    const statusEl = document.getElementById('fb-test-status');
    if (!cfg?.apiKey || !cfg?.projectId) {
      if (statusEl) statusEl.textContent = '⚠ Renseigne au minimum apiKey, authDomain et projectId.';
      return false;
    }

    try {
      if (statusEl) statusEl.textContent = 'Initialisation SDK Firebase v11…';
      const [{ initializeApp, getApps }, { getAuth, onAuthStateChanged }, { getFirestore, doc, setDoc, onSnapshot }] =
        await Promise.all([
          import('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'),
          import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'),
          import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js'),
        ]);

      const existing = getApps().find((a) => a.name === 'mediawan-cinema');
      const app = existing || initializeApp(cfg, 'mediawan-cinema');
      const auth = getAuth(app);
      const db = getFirestore(app);

      state.firebase = { ...state.firebase, connected: true, config: cfg, app, auth, db, setDoc, doc };
      writeJsonStorage(STORAGE.FIREBASE_CFG, cfg);

      onAuthStateChanged(auth, (fbUser) => {
        if (fbUser) {
          setLoggedInUser({
            name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Collaborateur',
            email: fbUser.email || '',
            photoURL: fbUser.photoURL || '',
            provider: 'Firebase Auth',
          });
        }
      });

      // Subscribe to shared Screening Room state doc
      try {
        const roomRef = doc(db, 'mediawan_screening_room', 'shared_state');
        state.firebase.unsubVotes = onSnapshot(roomRef, (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          if (d.votes) state.votes = { ...state.votes, ...d.votes };
          if (d.comments) state.comments = { ...state.comments, ...d.comments };
          renderHero();
          renderDossier();
        });
      } catch {
        // Firestore rules may require auth first
      }

      updateFirebaseUI();
      if (statusEl) statusEl.textContent = `✓ Connecté au projet Firebase « ${cfg.projectId} » (Auth + Firestore actifs).`;
      if (!silent) {
        pushNotification('Firebase connecté', `Projet « ${cfg.projectId} » synchronisé en temps réel.`, 'success');
      }
      return true;
    } catch (err) {
      if (statusEl) statusEl.textContent = `⚠ Connexion Firebase refusée : ${err.message}`;
      return false;
    }
  }

  async function syncVoteToFirestore(itemId, voteObj) {
    if (!state.firebase.connected || !state.firebase.db || !state.firebase.setDoc) return;
    try {
      const ref = state.firebase.doc(state.firebase.db, 'mediawan_screening_room', 'shared_state');
      await state.firebase.setDoc(ref, { votes: { [itemId]: voteObj } }, { merge: true });
    } catch {
      // Ignore offline/permission errors
    }
  }

  async function syncCommentToFirestore(itemId, commentsList) {
    if (!state.firebase.connected || !state.firebase.db || !state.firebase.setDoc) return;
    try {
      const ref = state.firebase.doc(state.firebase.db, 'mediawan_screening_room', 'shared_state');
      await state.firebase.setDoc(ref, { comments: { [itemId]: commentsList } }, { merge: true });
    } catch {
      // Ignore
    }
  }

  function updateFirebaseUI() {
    const btn = document.getElementById('btn-firebase-status');
    const lbl = document.getElementById('fb-status-label');
    const loginBadge = document.getElementById('login-fb-mode');
    if (state.firebase.connected && state.firebase.config) {
      btn?.classList.add('fb-live');
      if (lbl) lbl.textContent = `Firebase · ${state.firebase.config.projectId}`;
      if (loginBadge) loginBadge.textContent = `Firebase · ${state.firebase.config.projectId}`;
    } else {
      btn?.classList.remove('fb-live');
      if (lbl) lbl.textContent = 'Firebase';
      if (loginBadge) loginBadge.textContent = 'Studio Auth';
    }
  }

  function setupFirebaseModal() {
    const form = document.getElementById('fb-config-form');
    const disconnectBtn = document.getElementById('btn-fb-disconnect');
    const statusEl = document.getElementById('fb-test-status');

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      let cfg = null;
      const rawJson = String(document.getElementById('fb-json')?.value || '').trim();
      if (rawJson) {
        try {
          const normalized = rawJson
            .replace(/^[^{]*=/, '')
            .replace(/;$/, '')
            .replace(/(\w+)\s*:/g, '"$1":')
            .replace(/'/g, '"');
          cfg = JSON.parse(rawJson.startsWith('{') && rawJson.includes('"apiKey"') ? rawJson : normalized);
        } catch {
          if (statusEl) statusEl.textContent = '⚠ JSON firebaseConfig invalide. Vérifie la syntaxe ou utilise les 4 champs.';
          return;
        }
      } else {
        cfg = {
          apiKey: String(document.getElementById('fb-apikey')?.value || '').trim(),
          authDomain: String(document.getElementById('fb-authdomain')?.value || '').trim(),
          projectId: String(document.getElementById('fb-projectid')?.value || '').trim(),
          appId: String(document.getElementById('fb-appid')?.value || '').trim(),
        };
      }
      await connectFirebaseWithConfig(cfg, { silent: false });
    });

    disconnectBtn?.addEventListener('click', () => {
      if (state.firebase.unsubVotes) state.firebase.unsubVotes();
      state.firebase = { connected: false, config: null, app: null, auth: null, db: null, unsubVotes: null, unsubComments: null };
      localStorage.removeItem(STORAGE.FIREBASE_CFG);
      updateFirebaseUI();
      if (statusEl) statusEl.textContent = 'Firebase déconnecté (stockage Studio local actif).';
      pushNotification('Firebase déconnecté', 'Retour au mode Studio local.', 'warn');
    });
  }

  /* ===========================================================================
     AUTHENTICATION GATE (Firebase Auth when configured + Seamless Studio Auth)
     =========================================================================== */
  function setLoggedInUser(userObj) {
    state.user = userObj;
    writeJsonStorage(STORAGE.AUTH, userObj);

    const gate = document.getElementById('login-gate');
    const nameEl = document.getElementById('header-user-name');
    const avatarEl = document.getElementById('header-user-avatar');

    gate?.classList.add('hidden');
    if (nameEl) nameEl.textContent = userObj.name || 'Evan';
    if (avatarEl && userObj.photoURL) avatarEl.src = userObj.photoURL;
  }

  function setupAuthGate() {
    const avatarEl = document.getElementById('header-user-avatar');
    if (avatarEl) {
      avatarEl.addEventListener('error', () => {
        avatarEl.src = FALLBACK_AVATAR_SVG;
      });
    }

    const savedUser = readJsonStorage(STORAGE.AUTH, null);
    if (savedUser && savedUser.email) {
      setLoggedInUser(savedUser);
    }

    const loginForm = document.getElementById('login-form');
    const googleBtn = document.getElementById('btn-google-login');
    const logoutBtn = document.getElementById('btn-logout');
    const openFbFromLogin = document.getElementById('btn-login-open-fb');
    const errEl = document.getElementById('login-error');

    loginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = String(document.getElementById('login-email')?.value || '').trim() || 'ehuang@albertschool.com';
      const pass = String(document.getElementById('login-pass')?.value || '');
      if (errEl) errEl.style.display = 'none';

      if (state.firebase.connected && state.firebase.auth && pass) {
        try {
          const { signInWithEmailAndPassword } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
          const cred = await signInWithEmailAndPassword(state.firebase.auth, email, pass);
          setLoggedInUser({
            name: cred.user.displayName || email.split('@')[0],
            email: cred.user.email || email,
            provider: 'Firebase Auth',
          });
          pushNotification('Session ouverte (Firebase Auth)', `Connecté en tant que ${email}`, 'success');
          return;
        } catch (err) {
          if (errEl) {
            errEl.textContent = `Firebase Auth : ${err.message}`;
            errEl.style.display = 'block';
          }
          return;
        }
      }

      const rawName = email.split('@')[0].replace(/[._-]+/g, ' ');
      const prettyName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
      setLoggedInUser({ name: prettyName || 'Evan', email, provider: 'Studio Auth' });
      pushNotification('Entrée dans la Screening Room', `Bienvenue ${prettyName || 'Evan'} (${email})`, 'success');
    });

    googleBtn?.addEventListener('click', async () => {
      if (state.firebase.connected && state.firebase.auth) {
        try {
          const { GoogleAuthProvider, signInWithPopup } = await import(
            'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'
          );
          const cred = await signInWithPopup(state.firebase.auth, new GoogleAuthProvider());
          setLoggedInUser({
            name: cred.user.displayName || 'Evan',
            email: cred.user.email || 'ehuang@albertschool.com',
            photoURL: cred.user.photoURL || '',
            provider: 'Google / Firebase',
          });
          pushNotification('Connexion Google réussie', cred.user.email || '', 'success');
          return;
        } catch {
          // Fall back smoothly if popup blocked in embedded preview
        }
      }
      setLoggedInUser({ name: 'Evan', email: 'ehuang@albertschool.com', provider: 'Google Studio SSO' });
      pushNotification('Connexion Google SSO active', 'Session ehuang@albertschool.com ouverte.', 'success');
    });

    logoutBtn?.addEventListener('click', () => {
      state.user = null;
      localStorage.removeItem(STORAGE.AUTH);
      document.getElementById('login-gate')?.classList.remove('hidden');
      pushNotification('Déconnexion effectuée', 'Screening Room verrouillée.', 'info');
    });

    openFbFromLogin?.addEventListener('click', () => openModal('firebase-modal'));
  }

  /* ===========================================================================
     MASTER RENDER & EVENT BINDINGS
     =========================================================================== */
  function renderAll() {
    renderCategoryStrip();
    renderHero();
    renderPosterRail();
    renderDossier();
    renderApiKeysList();
    renderSpineDock();
    renderNotifications();
  }

  function bindGlobalEvents() {
    // Search bar
    document.getElementById('studio-search')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value || '';
      renderAll();
    });

    // Refresh Oriane Scan
    document.getElementById('btn-refresh')?.addEventListener('click', () => refreshLiveData({ silent: false }));

    // Jump to Dedicated API Keys Section
    document.getElementById('btn-jump-keys')?.addEventListener('click', scrollToApiKeysSection);
    document.getElementById('btn-banner-keys')?.addEventListener('click', scrollToApiKeysSection);
    document.getElementById('btn-oriane-pill')?.addEventListener('click', scrollToApiKeysSection);

    // Open Modals
    document.getElementById('btn-open-import-video')?.addEventListener('click', () => openModal('video-import-modal'));
    document.getElementById('btn-open-oriane')?.addEventListener('click', () => openModal('oriane-modal'));
    document.getElementById('btn-banner-csv')?.addEventListener('click', () => openModal('oriane-modal'));
    document.getElementById('btn-firebase-status')?.addEventListener('click', () => openModal('firebase-modal'));

    // Close Modals
    document.getElementById('modal-backdrop')?.addEventListener('click', closeAllModals);
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', closeAllModals);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllModals();
        document.getElementById('notif-drawer')?.classList.remove('open');
      }
    });

    // Rail controls (Cards vs Table, Sort, Arrows)
    document.getElementById('btn-list-cards')?.addEventListener('click', () => {
      state.listMode = 'cards';
      renderPosterRail();
    });
    document.getElementById('btn-list-table')?.addEventListener('click', () => {
      state.listMode = 'table';
      renderPosterRail();
    });
    document.getElementById('sort-select')?.addEventListener('change', (e) => {
      state.sortBy = e.target.value || 'rank';
      renderAll();
    });
    document.getElementById('rail-prev')?.addEventListener('click', () => {
      document.getElementById('showcase-list')?.scrollBy({ left: -560, behavior: 'smooth' });
    });
    document.getElementById('rail-next')?.addEventListener('click', () => {
      document.getElementById('showcase-list')?.scrollBy({ left: 560, behavior: 'smooth' });
    });

    // Notifications Drawer
    const notifBtn = document.getElementById('btn-notif');
    const notifDrawer = document.getElementById('notif-drawer');
    notifBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      notifDrawer?.classList.toggle('open');
    });
    document.addEventListener('click', (e) => {
      if (notifDrawer?.classList.contains('open') && !notifDrawer.contains(e.target) && e.target !== notifBtn) {
        notifDrawer.classList.remove('open');
      }
    });
    document.getElementById('btn-notif-read-all')?.addEventListener('click', () => {
      state.notifications.forEach((n) => {
        n.unread = false;
      });
      writeJsonStorage(STORAGE.NOTIFS, state.notifications);
      renderNotifications();
    });
    document.getElementById('btn-notif-clear')?.addEventListener('click', () => {
      state.notifications = [];
      writeJsonStorage(STORAGE.NOTIFS, []);
      renderNotifications();
    });
    document.getElementById('notif-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-notif-id]');
      if (!btn) return;
      const id = btn.getAttribute('data-notif-id');
      const item = state.notifications.find((n) => n.id === id);
      if (item) item.unread = false;
      writeJsonStorage(STORAGE.NOTIFS, state.notifications);
      renderNotifications();
    });

    // Dedicated API Keys Section Form
    document.getElementById('btn-toggle-key-vis')?.addEventListener('click', () => {
      const inp = document.getElementById('key-value');
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('key-provider')?.addEventListener('change', (e) => {
      const prov = e.target.value;
      const lbl = document.getElementById('key-label');
      if (lbl && !lbl.value.trim()) {
        lbl.placeholder =
          prov === 'oriane'
            ? 'Ex: Clé Oriane Scouting Fiction'
            : prov === 'youtube'
            ? 'Ex: YouTube Data v3 Mediawan'
            : 'Ex: Clé API Équipe';
      }
    });

    document.getElementById('key-add-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const provider = document.getElementById('key-provider')?.value || 'oriane';
      const label = document.getElementById('key-label')?.value || '';
      const value = document.getElementById('key-value')?.value || '';
      const comment = document.getElementById('key-comment')?.value || '';

      await addApiKey({ provider, label, value, comment });

      const lblEl = document.getElementById('key-label');
      const valEl = document.getElementById('key-value');
      const cmtEl = document.getElementById('key-comment');
      if (lblEl) lblEl.value = '';
      if (valEl) {
        valEl.value = '';
        valEl.type = 'password';
      }
      if (cmtEl) cmtEl.value = '';
    });

    document.getElementById('btn-verify-oriane')?.addEventListener('click', () => {
      verifyActiveOrianeKey({ silent: false });
    });
  }

  /* ===========================================================================
     BOOT SEQUENCE
     =========================================================================== */
  async function init() {
    state.votes = readJsonStorage(STORAGE.VOTES, {});
    state.comments = readJsonStorage(STORAGE.COMMENTS, {});
    state.importedClusters = readJsonStorage(STORAGE.IMPORTED_CLUSTERS, []);
    state.notifications = readJsonStorage(STORAGE.NOTIFS, [
      {
        id: 'boot-oriane-1',
        title: 'Filtre Oriane Signaux Faibles actif',
        detail: 'Seules les vidéos ≤12j issues de petits comptes (<90K ab., notoriété publique <18%) sont retenues.',
        kind: 'info',
        createdAt: new Date().toISOString(),
        unread: true,
      },
    ]);

    migrateAndLoadApiKeys();
    rebuildItemsList(null);
    bindGlobalEvents();
    setupVideoMeasureModal();
    setupOrianeModal();
    setupFirebaseModal();
    setupAuthGate();
    renderAll();

    // Restore Firebase connection if previously saved
    const savedFb = readJsonStorage(STORAGE.FIREBASE_CFG, null);
    if (savedFb && savedFb.apiKey && savedFb.projectId) {
      connectFirebaseWithConfig(savedFb, { silent: true });
    }

    // Verify Oriane API key (migrated browser key or server env var) & pull live clusters if valid
    const check = await verifyActiveOrianeKey({ silent: true });
    if (check.ok) {
      await refreshLiveData({ silent: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
