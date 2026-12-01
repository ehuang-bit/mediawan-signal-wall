(() => {
  'use strict';

  /* =========================================================================
     1. STORAGE KEYS & APPLICATION STATE
     ========================================================================= */
  const STORAGE = {
    AUTH: 'mediawan_studio_auth_v2',
    VOTES: 'mediawan_studio_votes_v2',
    COMMENTS: 'mediawan_studio_comments_v2',
    NOTIFS: 'mediawan_studio_notifs_v2',
    KEYS: 'mediawan_studio_api_keys_v2',
    FB_CONFIG: 'mediawan_studio_firebase_cfg_v2',
    ORIANE_RANKED: 'mediawan_oriane_ranked_v2',
  };

  const ytThumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

  const state = {
    signals: [],
    selectedId: null,
    activeCategory: 'all',
    searchQuery: '',
    sortBy: 'rank',
    listMode: 'cards', // 'cards' | 'table'
    activeVideoIdx: 0,
    user: safeJsonParse(localStorage.getItem(STORAGE.AUTH), null),
    votes: safeJsonParse(localStorage.getItem(STORAGE.VOTES), {}),
    comments: safeJsonParse(localStorage.getItem(STORAGE.COMMENTS), {}),
    notifications: safeJsonParse(localStorage.getItem(STORAGE.NOTIFS), []),
    apiKeys: safeJsonParse(localStorage.getItem(STORAGE.KEYS), []),
    fbConfig: safeJsonParse(localStorage.getItem(STORAGE.FB_CONFIG), null),
    fbRuntime: null, // { app, auth, db, mods }
    measuredDraft: null,
    localVideoMeta: null,
    isRefreshing: false,
  };

  function safeJsonParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function escHtml(s = '') {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function normText(s = '') {
    return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function formatRelativeTime(iso) {
    if (!iso) return 'à l’instant';
    const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (diffSec < 60) return 'à l’instant';
    if (diffSec < 3600) return `il y a ${Math.floor(diffSec / 60)} min`;
    if (diffSec < 86400) return `il y a ${Math.floor(diffSec / 3600)} h`;
    return `il y a ${Math.floor(diffSec / 86400)} j`;
  }

  /* =========================================================================
     2. CURATED BENCHMARKS + RECENT SIGNAL ENRICHMENT ENGINE
     ========================================================================= */
  const RECENT_DAY = (d) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);

  const BASELINE_SIGNALS = [
    {
      id: 'mw-cur-01',
      illustrated: true,
      isPast: false,
      title: 'Knights of Guinevere — Pilotes 2D Indés',
      artist: '@GLITCH',
      creatorName: 'Glitch Productions',
      category: 'Animation',
      market: 'EN',
      year: '2026',
      t0: RECENT_DAY(9),
      days: 9,
      score: 94,
      vel: '+248%',
      verdict: 'act',
      color: '#4338ca',
      cover: ytThumb('MCAdbUaMlAE'),
      platforms: ['YouTube', 'TikTok', 'Instagram', 'Bluesky', 'Google Trends'],
      hashtags: ['#indieanimation', '#pilote2d', '#knightsofguinevere', '#animationstudio'],
      rec: {
        head: 'Coproduire des pilotes 2D européens hybrides YouTube + SVOD',
        body: '61 % de la Gen Z préfère les pilotes indés aux séries studios classiques. Retenir la fenêtre YouTube sécurise ensuite le deal SVOD et le merchandising.',
        format: "8×24' Série 2D Créateur",
        pole: 'Mediawan Kids & Family / Somewhere Animation',
      },
      videos: [
        { id: 'MCAdbUaMlAE', platform: 'YouTube', title: 'KNIGHTS OF GUINEVERE: PILOT', creator: '@GLITCH', views: '24.0M', anomalyX: '14.2x', dur: '27:18', ageDays: 9, ageLabelFr: 'Il y a 9j', roleFr: 'Pilote déclencheur' },
        { id: 'SJvNlf-Hs04', platform: 'YouTube', title: 'Reaction & Breakdown Knights of Guinevere', creator: '@DannyMotta', views: '401K', anomalyX: '9.4x', dur: '26:39', ageDays: 5, ageLabelFr: 'Il y a 5j', roleFr: 'Réaction créateur' },
      ],
    },
    {
      id: 'mw-cur-02',
      illustrated: true,
      isPast: false,
      title: 'Réalisateurs Sketch → Horreur Micro-Budget',
      artist: '@thatsabadidea',
      creatorName: 'Curry Barker & Cooper Tomlinson',
      category: 'Fiction',
      market: 'EN',
      year: '2026',
      t0: RECENT_DAY(11),
      days: 11,
      score: 92,
      vel: '+264%',
      verdict: 'act',
      color: '#b45309',
      cover: ytThumb('pbzGQ1lszv4'),
      platforms: ['YouTube', 'TikTok', 'Instagram', 'Google Trends'],
      hashtags: ['#foundfootage', '#microbudget', '#horreur', '#nouveautalent'],
      rec: {
        head: 'Repérer la nouvelle vague de réalisateurs sketch → horreur en Europe',
        body: 'Les formats found-footage à petit budget validés sur YouTube déclenchent des deals cinéma/SVOD rapides à fort ROI.',
        format: "Anthologie genre 6×30' / Long métrage",
        pole: 'Talent Lab · Chapter 2 / Palomar',
      },
      videos: [
        { id: 'pbzGQ1lszv4', platform: 'YouTube', title: 'MILK & SERIAL — Found Footage Horror Film', creator: '@thatsabadidea', views: '4.6M', anomalyX: '18.6x', dur: '1:02:14', ageDays: 11, ageLabelFr: 'Il y a 11j', roleFr: 'Film déclencheur' },
        { id: '3d6BLcAYLWg', platform: 'YouTube', title: 'Behind Viral Micro-Budget Thrillers', creator: '@CinePacks', views: '79K', anomalyX: '7.1x', dur: '48:26', ageDays: 6, ageLabelFr: 'Il y a 6j', roleFr: 'Entretien auteur' },
      ],
    },
    {
      id: 'mw-cur-03',
      illustrated: true,
      isPast: false,
      title: 'GOBELINS Paris — Nouvelle Vague 2D',
      artist: '@GOBELINSParis',
      creatorName: 'GOBELINS Jeunes Réalisateurs',
      category: 'Animation',
      market: 'FR',
      year: '2026',
      t0: RECENT_DAY(7),
      days: 7,
      score: 90,
      vel: '+214%',
      verdict: 'act',
      color: '#c2410c',
      cover: ytThumb('XoAdwRk7ANo'),
      platforms: ['YouTube', 'TikTok', 'Instagram', 'Google Trends'],
      hashtags: ['#gobelins', '#animationfr', '#courtmetrage', '#talent2d'],
      rec: {
        head: 'Pré-opter 3 jeunes réalisateurs diplômés avant préemption US',
        body: 'Chaque court métrage d’école génère des centaines de milliers d’edits anime sur TikTok et Reels en moins de 10 jours.',
        format: "Série courte 10×13' / Pilote Animation",
        pole: 'Mediawan Kids & Family / Method Animation',
      },
      videos: [
        { id: 'XoAdwRk7ANo', platform: 'YouTube', title: 'GOBELINS 2026 Showcase', creator: '@GOBELINSParis', views: '1.1M', anomalyX: '11.3x', dur: '04:18', ageDays: 7, ageLabelFr: 'Il y a 7j', roleFr: 'Court déclencheur' },
      ],
    },
    {
      id: 'mw-cur-04',
      illustrated: true,
      isPast: false,
      title: 'Djilsi — Formats Jeux & Immersion Humour',
      artist: '@Djilsi',
      creatorName: 'Djilsi Crew',
      category: 'Talents',
      market: 'FR',
      year: '2026',
      t0: RECENT_DAY(5),
      days: 5,
      score: 89,
      vel: '+315%',
      verdict: 'act',
      color: '#2c8c84',
      cover: ytThumb('4eHzsUUo69w'),
      platforms: ['YouTube', 'TikTok', 'Instagram', 'Bluesky'],
      hashtags: ['#djilsi', '#concepttv', '#divertissement', '#humourfr'],
      rec: {
        head: 'Décliner le format jeu haute tension en divertissement prime',
        body: 'Forte rétention 15–26 ans et mécanique exportable à faible coût plateau.',
        format: "Divertissement 6×45' / Adaptation Prime",
        pole: 'Mediawan Entertainment / Troisième Œil',
      },
      videos: [
        { id: '4eHzsUUo69w', platform: 'YouTube', title: 'ROI DU SILENCE 4 (ft Inoxtag, Seb & Sofyan)', creator: '@Djilsi', views: '5.6M', anomalyX: '15.2x', dur: '38:42', ageDays: 4, ageLabelFr: 'Il y a 4j', roleFr: 'Vidéo déclencheur' },
      ],
    },
    {
      id: 'mw-cur-05',
      illustrated: true,
      isPast: false,
      title: 'TheGreatReview & EGO — Docu-Récit Premium',
      artist: '@TheGreatReview',
      creatorName: 'Augustin & EGO',
      category: 'Documentary',
      market: 'FR',
      year: '2026',
      t0: RECENT_DAY(12),
      days: 12,
      score: 88,
      vel: '+176%',
      verdict: 'act',
      color: '#1e3a8a',
      cover: ytThumb('cls_QTi2ynY'),
      platforms: ['YouTube', 'TikTok', 'Bluesky', 'Google Trends'],
      hashtags: ['#docufiction', '#storytelling', '#enquête', '#essai'],
      rec: {
        head: 'Co-financer une collection documentaire écrite pour l’audience digitale',
        body: 'Durées longues (>45 min) à rétention exceptionnelle chez les 18–34 ans, transposables en mini-séries documentaires SVOD.',
        format: "Collection 4×52' Docu-Récit",
        pole: 'Mediawan Docs & Factual / Black Dynamite',
      },
      videos: [
        { id: 'cls_QTi2ynY', platform: 'YouTube', title: 'Un jeu qui donne de vraies leçons de politique ?', creator: '@TheGreatReview', views: '3.8M', anomalyX: '11.4x', dur: '1:44:10', ageDays: 12, ageLabelFr: 'Il y a 12j', roleFr: 'Docu déclencheur' },
      ],
    },
    {
      id: 'mw-cur-06',
      illustrated: true,
      isPast: false,
      title: 'Jet Lag: The Game — Jeu d’aventure réel',
      artist: '@jetlagthegame',
      creatorName: 'Sam Denby, Ben & Adam',
      category: 'Entertainment',
      market: 'EN',
      year: '2026',
      t0: RECENT_DAY(8),
      days: 8,
      score: 87,
      vel: '+168%',
      verdict: 'act',
      color: '#0369a1',
      cover: ytThumb('gy662sV58fY'),
      platforms: ['YouTube', 'TikTok', 'Instagram', 'Google Trends'],
      hashtags: ['#travelgame', '#adventureformat', '#formatinternational'],
      rec: {
        head: 'Adapter une version française / européenne du jeu de stratégie ferroviaire',
        body: 'Mécanique de chasse à travers l’Europe facile à produire avec talents Mediawan.',
        format: "Saison 6×40' Jeu Stratégie & Voyage",
        pole: 'Mediawan Entertainment / Satisfy',
      },
      videos: [
        { id: 'gy662sV58fY', platform: 'YouTube', title: 'We Raced The Entire Length Of Japan — Finale', creator: '@jetlagthegame', views: '2.8M', anomalyX: '11.8x', dur: '46:12', ageDays: 8, ageLabelFr: 'Il y a 8j', roleFr: 'Saison en cours' },
      ],
    },
    // Historical acquired IP benchmarks (explicitly labeled isPast: true)
    {
      id: 'mw-past-01',
      illustrated: true,
      isPast: true,
      title: 'The Amazing Digital Circus',
      artist: '@GLITCH / Gooseworx',
      creatorName: 'Gooseworx → Netflix',
      category: 'Animation',
      market: 'EN',
      year: '2023–25',
      t0: '2023-10-13',
      days: 780,
      score: 64,
      vel: '-18%',
      verdict: 'archive',
      dealLabel: 'Acquis Netflix / Glitch',
      color: '#dc2626',
      cover: ytThumb('HwAPLk_sQ3w'),
      platforms: ['YouTube', 'TikTok', 'Google Trends', 'Wikipedia'],
      hashtags: ['#digitalcircus', '#benchmarkip', '#animation3d', '#netflixdeal'],
      rec: {
        head: 'Benchmark d’acquisition : pilote YouTube transformé en licence mondiale',
        body: 'Démonstration qu’une IP portée par un pilote gratuit peut dépasser 350 M de vues et monétiser SVOD + merchandising sans diffusion TV linéaire.',
        format: 'Référentiel Acquisition (Netflix)',
        pole: 'Mediawan Kids & Family',
      },
      videos: [
        { id: 'HwAPLk_sQ3w', platform: 'YouTube', title: 'THE AMAZING DIGITAL CIRCUS: PILOT', creator: '@GLITCH', views: '360M+', anomalyX: '24x', dur: '25:17', ageDays: 780, ageLabelFr: 'Archive IP', roleFr: 'Pilote historique' },
      ],
    },
    {
      id: 'mw-past-02',
      illustrated: true,
      isPast: true,
      title: 'Hazbin Hotel',
      artist: '@VivziePop',
      creatorName: 'Vivienne Medrano → A24 / Prime',
      category: 'Animation',
      market: 'EN',
      year: '2019–24',
      t0: '2019-10-28',
      days: 1500,
      score: 58,
      vel: '-24%',
      verdict: 'archive',
      dealLabel: 'Signé A24 / Prime Video',
      color: '#9f1239',
      cover: ytThumb('Zlmswo0S0e0'),
      platforms: ['YouTube', 'TikTok', 'Wikipedia'],
      hashtags: ['#hazbinhotel', '#a24', '#primevideo', '#animationadulte'],
      rec: {
        head: 'Benchmark : financer le pilote social avant la commande plateforme',
        body: 'Le pilote YouTube a servi de preuve de concept irréfutable auprès d’A24 et d’Amazon Prime Video.',
        format: 'Référentiel Deal (A24 + Prime Video)',
        pole: 'Mediawan Animation Adulte',
      },
      videos: [
        { id: 'Zlmswo0S0e0', platform: 'YouTube', title: 'HAZBIN HOTEL (PILOT)', creator: '@VivziePop', views: '115M+', anomalyX: '19x', dur: '31:52', ageDays: 1500, ageLabelFr: 'Archive IP', roleFr: 'Pilote référence' },
      ],
    },
    {
      id: 'mw-past-03',
      illustrated: true,
      isPast: true,
      title: 'Oddbods — Slapstick Muet 3D',
      artist: '@Oddbods',
      creatorName: 'One Animation → Moonbug',
      category: 'Animation',
      market: 'FR / EN',
      year: '2015–22',
      t0: '2015-05-01',
      days: 2200,
      score: 48,
      vel: '-30%',
      verdict: 'archive',
      dealLabel: 'Racheté Moonbug',
      color: '#ea580c',
      cover: ytThumb('uT7QdrnpuXg'),
      platforms: ['YouTube', 'Wikipedia'],
      hashtags: ['#oddbods', '#moonbug', '#slapstick', '#sansdialogue'],
      rec: {
        head: 'Benchmark export mondial sans coût de doublage',
        body: 'Modèle d’efficacité économique pour la distribution internationale YouTube Kids + linéaires.',
        format: 'Référentiel Licensing (Moonbug)',
        pole: 'Mediawan Kids & Family',
      },
      videos: [
        { id: 'uT7QdrnpuXg', platform: 'YouTube', title: 'Oddbods Non-Verbal Comedy Showcase', creator: '@Oddbods', views: '30B+', anomalyX: '12x', dur: '07:12', ageDays: 2000, ageLabelFr: 'Archive IP', roleFr: 'Catalogue référence' },
      ],
    },
    {
      id: 'mw-past-04',
      illustrated: true,
      isPast: true,
      title: "Simon's Cat — Créateur → Banijay",
      artist: '@SimonsCat',
      creatorName: 'Simon Tofield → Banijay',
      category: 'Animation',
      market: 'FR / EN',
      year: '2008–20',
      t0: '2008-03-04',
      days: 3200,
      score: 42,
      vel: '-41%',
      verdict: 'archive',
      dealLabel: 'Racheté Banijay',
      color: '#92400e',
      cover: ytThumb('GTUruS-lnEo'),
      platforms: ['YouTube', 'Facebook', 'Wikipedia'],
      hashtags: ['#simonscat', '#banijay', '#evergreenip'],
      rec: {
        head: 'Benchmark concurrent européen sur l’animation 2D courte',
        body: 'Preuve de longévité IP sur 15+ ans via formats courts puis licensing et jeu mobile.',
        format: 'Référentiel Banijay',
        pole: 'Mediawan Licensing',
      },
      videos: [
        { id: 'GTUruS-lnEo', platform: 'YouTube', title: "Simon's Cat Special", creator: '@SimonsCat', views: '1.5B+', anomalyX: '10x', dur: '13:02', ageDays: 1800, ageLabelFr: 'Archive IP', roleFr: 'IP historique' },
      ],
    },
  ];

  const EXTRA_SPINE_COLORS = [
    '#4338ca', '#2c8c84', '#c2410c', '#0369a1', '#047857', '#6d28d9', '#be185d', '#b45309',
    '#1d4ed8', '#0f766e', '#7c2d12', '#3730a3', '#15803d', '#9333ea', '#e5482e', '#334155',
  ];

  function enrichExecutiveFields(item) {
    if (!item) return item;
    // Strip any >1-year videos from ACTIVE trends so only recent web videos stay active
    if (!item.isPast && Array.isArray(item.videos)) {
      const recentOnly = item.videos.filter((v) => !Number.isFinite(Number(v.ageDays)) || Number(v.ageDays) <= 365);
      item.videos = recentOnly;
    }

    const velNum = Number(item.velNum || parseInt(String(item.vel || '120').replace(/[^\d-]/g, ''), 10) || 120);
    item.velNum = velNum;

    const liftX = Number(item.medianAnomalyX || parseFloat(String(item.videos?.[0]?.anomalyX || '8.5').replace(/[^\d.]/g, '')) || 8.5);
    const platCount = (item.platforms || []).length || 2;
    const vidCount = (item.videos || []).length || 1;
    const days = Number(item.days) || 10;

    if (!Array.isArray(item.predictors) || item.predictors.length !== 5) {
      const p1 = Math.round(Math.min(25, Math.max(6, Math.log2(1 + liftX) * 5.2)));
      const p2 = Math.round(Math.min(25, Math.max(7, 8 + Math.min(12, Math.abs(velNum) / 22) + Math.min(5, vidCount))));
      const p3 = Math.min(20, platCount >= 4 ? 19 : platCount === 3 ? 16 : platCount === 2 ? 12 : 7);
      const p4 = Math.round(Math.min(15, 7 + Math.min(8, vidCount * 2)));
      const p5 = item.isPast ? 10 : days <= 14 ? 15 : days <= 21 ? 12 : 7;
      item.predictors = [
        { k: 'lift', fr: 'Percée petits comptes', s: p1, m: 25, p: `${liftX.toFixed(1)}× vues/abonnés` },
        { k: 'velocity', fr: 'Accélération créateurs', s: p2, m: 25, p: `${item.vel} sur 7j · ${vidCount} vidéos récentes` },
        { k: 'cross', fr: 'Propagation multi-réseaux', s: p3, m: 20, p: `${platCount} plateformes actives` },
        { k: 'depth', fr: 'Profondeur & engagement', s: p4, m: 15, p: 'Partages, commentaires & réutilisation format' },
        { k: 'window', fr: 'Fenêtre d’entrée ≤30j', s: p5, m: 15, p: item.isPast ? `Deal ${item.year}` : `Apparition J+${days}` },
      ];
    }

    const computedEm = item.isPast
      ? Number(item.score || 52)
      : Math.min(98, Math.max(35, item.predictors.reduce((acc, p) => acc + (Number(p.s) || 0), 0)));
    item.emergenceScore = Number(item.emergenceScore || computedEm);
    item.score = item.emergenceScore;

    if (!item.confidenceScore) {
      const creators = Number(item.uniqueCreators || Math.max(2, vidCount));
      item.confidenceScore = item.isPast
        ? 95
        : Math.round(Math.min(97, Math.max(54, 48 + creators * 6 + platCount * 7 + (item.isLiveDiscovered ? 6 : 10))));
    }

    if (!item.isPast) {
      item.verdict = item.emergenceScore >= 78 ? 'act' : item.emergenceScore >= 60 ? 'watch' : 'early';
    } else {
      item.verdict = 'archive';
    }

    if (!Array.isArray(item.hashtags) || !item.hashtags.length) {
      item.hashtags = [`#${normText(item.category || 'format').replace(/\s+/g, '')}`, '#mediawanradar', '#tendance2026', '#videorecente'];
    }

    if (!item.whyTrending) {
      item.whyTrending = item.isPast
        ? `Cas d'école historique (${item.dealLabel}) : un pilote vidéo natif a créé une communauté massive avant d'être racheté par une plateforme mondiale.`
        : `Accélération multi-réseaux mesurée à ${item.vel} : le format performe à ${liftX.toFixed(1)}× la base d'abonnés moyenne des créateurs et se réplique sur ${(item.platforms || []).slice(0, 3).join(', ')}.`;
    }

    if (!item.targetAudience) {
      const cat = item.category || 'Entertainment';
      item.targetAudience = {
        ageRange: cat === 'Documentary' ? '20–42 ans' : cat === 'Animation' ? '14–28 ans' : '15–32 ans',
        profile: cat === 'Animation' ? 'Gen Z & Jeunes Adultes friands d’univers originaux' : cat === 'Documentary' ? 'CSP+ curieux d’enquêtes immersives' : 'Audience digitale réactive aux formats incarnés',
        habits: 'Découverte mobile verticale (Shorts/TikTok) suivie de rétention longue YouTube / SVOD',
        geo: item.market === 'FR' ? 'France & Europe francophone' : 'US / UK / International + France',
      };
    }

    if (!Array.isArray(item.gainsVsRisks) || !item.gainsVsRisks.length) {
      item.gainsVsRisks = [
        {
          axis: 'Ce que ça rapporte (Reach & IP)',
          gain: item.isPast ? `Référentiel prouvé (${item.dealLabel}) pour calibrer nos futurs pilotes.` : `Traction prouvée (${item.vel}, ${item.totalViewsFormatted || item.videos?.[0]?.views || 'Multi-M'} vues) avec fort potentiel de franchise multi-format.`,
          risk: item.isPast ? 'IP déjà préemptée : non acquérable directement.' : 'Risque d’essoufflement ou de copie rapide si la prise d’option dépasse 21 jours.',
        },
        {
          axis: 'Budget & Coût pilote',
          gain: item.category === 'Animation' ? 'Pilote animé court testé sur social entre 35k€ et 95k€.' : 'Test format rapide (18k€ – 55k€) adossé aux créateurs avant passage série.',
          risk: item.category === 'Animation' ? 'Coût de production série élevé (250k€+ / épisode) si validation diffuseur incomplète.' : 'Surcoûts potentiels en droits musicaux ou décors si passage TV prime.',
        },
        {
          axis: 'Contrats & Talents',
          gain: `Entrée en négociation directe avec ${item.artist} avant les grands groupes US.`,
          risk: 'Partage de revenus créateur / studio et gestion de l’exclusivité digitale à cadrer.',
        },
        {
          axis: 'Timing & Fenêtre',
          gain: `Détection à t0 (${item.t0}) en phase montante avant saturation.`,
          risk: 'Dépendance aux algorithmes Shorts/YouTube à court terme : sécuriser une base communauté owned.',
        },
      ];
    }

    if (item.rec && !Array.isArray(item.rec.steps)) {
      item.rec.steps = [
        `Contacter ${item.creatorName || item.artist} pour évaluation créative et disponibilité des droits.`,
        `Monter une note d’intention « ${item.rec.format || 'Pilote Digital'} » avec le pôle ${item.rec.pole || 'Mediawan'}.`,
        'Suivre l’évolution à +72h via l’onglet Actualiser avant validation budget.',
      ];
    }

    return item;
  }

  function recomputeRankings() {
    state.signals.forEach(enrichExecutiveFields);
    state.signals.sort((a, b) => {
      if (Boolean(a.isPast) !== Boolean(b.isPast)) return a.isPast ? 1 : -1;
      // Prioritize fresh live multi-network signals (<=30d) cleanly alongside curated scores
      const aScore = a.emergenceScore + (a.isLiveDiscovered ? 22 : 0);
      const bScore = b.emergenceScore + (b.isLiveDiscovered ? 22 : 0);
      if (bScore !== aScore) return bScore - aScore;
      return (b.confidenceScore || 0) - (a.confidenceScore || 0);
    });
    let r = 1;
    state.signals.forEach((s) => {
      s.rank = s.isPast ? null : r++;
    });
  }

  function initSignals() {
    const savedOriane = safeJsonParse(localStorage.getItem(STORAGE.ORIANE_RANKED), []);
    const map = new Map();
    BASELINE_SIGNALS.forEach((s) => map.set(s.id, structuredClone ? structuredClone(s) : JSON.parse(JSON.stringify(s))));
    if (Array.isArray(savedOriane)) {
      savedOriane.forEach((o) => {
        if (o && o.id) map.set(o.id, o);
      });
    }
    state.signals = Array.from(map.values());
    recomputeRankings();
    if (!state.selectedId && state.signals.length) state.selectedId = state.signals[0].id;
  }

  /* =========================================================================
     3. NOTIFICATIONS ENGINE (LOGS EVERY MODIFICATION)
     ========================================================================= */
  function pushNotification(type, title, detail = '') {
    const entry = {
      id: `ntf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      title,
      detail,
      createdAt: new Date().toISOString(),
      read: false,
      actor: state.user?.name || 'Evan Huang',
    };
    state.notifications = [entry, ...state.notifications].slice(0, 60);
    localStorage.setItem(STORAGE.NOTIFS, JSON.stringify(state.notifications));
    syncDocToFirestore('mediawan_notifications', entry.id, entry);
    renderNotifications();
  }

  function renderNotifications() {
    const unread = state.notifications.filter((n) => !n.read).length;
    const badge = document.getElementById('notif-badge');
    const unreadTxt = document.getElementById('notif-unread-txt');
    const listEl = document.getElementById('notif-list');
    if (badge) {
      badge.textContent = String(unread);
      badge.style.display = unread > 0 ? 'inline-flex' : 'none';
    }
    if (unreadTxt) {
      unreadTxt.textContent = unread > 1 ? `${unread} non lues` : `${unread} non lue`;
    }
    if (!listEl) return;

    if (!state.notifications.length) {
      listEl.innerHTML = '<div style="padding:18px;text-align:center;font-size:11.5px;color:var(--ink-soft)">Aucune notification pour le moment. Chaque action (actualisation, vote, commentaire, clé API, import vidéo) apparaît ici.</div>';
      return;
    }

    listEl.innerHTML = state.notifications
      .map(
        (n) => `<button type="button" class="notif-item${n.read ? '' : ' unread'}" data-notif-id="${escHtml(n.id)}">
          <span class="notif-dot"></span>
          <div style="min-width:0;flex:1">
            <div style="font-weight:800;font-size:11.5px">${escHtml(n.title)}</div>
            ${n.detail ? `<div style="font-size:11px;color:var(--ink-muted);margin-top:1px">${escHtml(n.detail)}</div>` : ''}
            <div class="notif-time">${escHtml(n.actor)} · ${formatRelativeTime(n.createdAt)}</div>
          </div>
        </button>`
      )
      .join('');

    listEl.querySelectorAll('.notif-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hit = state.notifications.find((x) => x.id === btn.dataset.notifId);
        if (hit && !hit.read) {
          hit.read = true;
          localStorage.setItem(STORAGE.NOTIFS, JSON.stringify(state.notifications));
          renderNotifications();
        }
      });
    });
  }

  /* =========================================================================
     4. API KEYS MANAGER & FIREBASE LIVE AUTH / FIRESTORE CONNECTOR
     ========================================================================= */
  function getActiveApiHeaders() {
    const headers = {};
    const orianeKey = state.apiKeys.find((k) => k.provider === 'oriane')?.value;
    const ytKey = state.apiKeys.find((k) => k.provider === 'youtube')?.value;
    if (orianeKey) headers['x-oriane-api-key'] = orianeKey;
    if (ytKey) headers['x-youtube-api-key'] = ytKey;
    return headers;
  }

  function renderApiKeys() {
    const badge = document.getElementById('keys-count-badge');
    const listEl = document.getElementById('keys-list');
    if (badge) badge.textContent = String(state.apiKeys.length);
    if (!listEl) return;

    if (!state.apiKeys.length) {
      listEl.innerHTML = '<div style="padding:14px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--hairline);font-size:12px;color:var(--ink-soft)">Aucune clé API externe ajoutée. Tu peux fonctionner avec les 5 sources gratuites live, ou ajouter une clé Oriane / YouTube v3 ci-dessus.</div>';
      return;
    }

    const providerLabels = {
      oriane: 'Oriane API',
      youtube: 'YouTube Data v3',
      apify: 'Apify / TikTok',
      custom: 'API Custom',
    };

    listEl.innerHTML = state.apiKeys
      .map((k) => {
        const masked = k.value.length > 8 ? `${k.value.slice(0, 4)}•••••${k.value.slice(-4)}` : '••••••••';
        return `<div class="key-row">
          <div>
            <div style="font-size:12.5px;font-weight:800">${escHtml(k.label)} <span style="font-family:var(--font-mono);font-size:10px;color:var(--indigo);margin-left:6px">${escHtml(providerLabels[k.provider] || k.provider)}</span></div>
            <div style="font-family:var(--font-mono);font-size:10.5px;color:var(--ink-soft);margin-top:2px">${escHtml(masked)} · Ajoutée ${formatRelativeTime(k.addedAt)}</div>
          </div>
          <button type="button" class="key-del-btn" data-del-key="${escHtml(k.id)}">Supprimer</button>
        </div>`;
      })
      .join('');

    listEl.querySelectorAll('.key-del-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = state.apiKeys.find((x) => x.id === btn.dataset.delKey);
        state.apiKeys = state.apiKeys.filter((x) => x.id !== btn.dataset.delKey);
        localStorage.setItem(STORAGE.KEYS, JSON.stringify(state.apiKeys));
        renderApiKeys();
        pushNotification('key_delete', 'Clé API supprimée', target ? `${target.label} (${target.provider})` : '');
      });
    });
  }

  async function initFirebaseIfConfigured() {
    const statusPill = document.getElementById('btn-firebase-status');
    const statusLbl = document.getElementById('fb-status-label');
    const loginTag = document.getElementById('login-fb-mode');
    const testLine = document.getElementById('fb-test-status');

    if (!state.fbConfig || !state.fbConfig.apiKey || !state.fbConfig.projectId) {
      state.fbRuntime = null;
      if (statusPill) statusPill.classList.remove('live');
      if (statusLbl) statusLbl.textContent = 'Mode Studio Local';
      if (loginTag) loginTag.textContent = 'Studio Auth';
      return false;
    }

    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js'),
      ]);
      const existing = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(state.fbConfig);
      const auth = authMod.getAuth(existing);
      const db = fsMod.getFirestore(existing);
      state.fbRuntime = { app: existing, auth, db, appMod, authMod, fsMod };

      if (statusPill) statusPill.classList.add('live');
      if (statusLbl) statusLbl.textContent = `Firebase · ${state.fbConfig.projectId}`;
      if (loginTag) loginTag.textContent = `Firebase (${state.fbConfig.projectId})`;
      if (testLine) testLine.textContent = `Firebase connecté au projet « ${state.fbConfig.projectId} » (Auth + Firestore actifs).`;

      authMod.onAuthStateChanged(auth, (fbUser) => {
        if (fbUser) {
          const name = fbUser.displayName || (fbUser.email || 'Utilisateur').split('@')[0];
          state.user = { email: fbUser.email || 'membre@mediawan.com', name, firstName: name.split(' ')[0], uid: fbUser.uid, firebase: true };
          localStorage.setItem(STORAGE.AUTH, JSON.stringify(state.user));
          applyAuthUi();
        }
      });

      // Hydrate latest Firestore votes & comments if readable
      try {
        const vSnap = await fsMod.getDocs(fsMod.collection(db, 'mediawan_votes'));
        vSnap.forEach((doc) => {
          state.votes[doc.id] = { ...(state.votes[doc.id] || {}), ...doc.data() };
        });
        const cSnap = await fsMod.getDocs(fsMod.collection(db, 'mediawan_comments'));
        cSnap.forEach((doc) => {
          const d = doc.data();
          if (d?.signalId && Array.isArray(d.items)) {
            state.comments[d.signalId] = d.items;
          }
        });
        renderShowcase();
        renderDossier();
      } catch {
        // Security rules may require login first
      }

      return true;
    } catch (err) {
      state.fbRuntime = null;
      if (testLine) testLine.textContent = `Erreur connexion Firebase : ${err.message}`;
      return false;
    }
  }

  async function syncDocToFirestore(collectionName, docId, payload) {
    if (!state.fbRuntime?.db || !state.fbRuntime?.fsMod) return;
    try {
      const { doc, setDoc } = state.fbRuntime.fsMod;
      await setDoc(doc(state.fbRuntime.db, collectionName, String(docId)), payload, { merge: true });
    } catch {
      // Fail gracefully if offline or rules disallow write
    }
  }

  /* =========================================================================
     5. LIVE REFRESH & MULTI-NETWORK DISCOVERY (/api/discover)
     ========================================================================= */
  async function refreshLiveData({ silent = false } = {}) {
    if (state.isRefreshing) return;
    state.isRefreshing = true;
    const btn = document.getElementById('btn-refresh');
    const lbl = document.getElementById('refresh-label');
    const stamp = document.getElementById('sync-stamp');
    if (btn) btn.classList.add('loading');
    if (lbl) lbl.textContent = 'Collecte ≤30j...';

    try {
      const res = await fetch('/api/discover?market=ALL&days=21', {
        headers: getActiveApiHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data?.ok || !Array.isArray(data.clusters)) throw new Error('Réponse invalide');

      const map = new Map(state.signals.map((s) => [s.id, s]));
      // Keep baseline items while injecting up to 10 fresh live multi-network clusters (<= 30j)
      const freshClusters = data.clusters.filter((c) => Number(c.videoCount || c.videos?.length || 0) >= 1).slice(0, 10);
      freshClusters.forEach((c) => {
        c.originTag = c.platforms?.includes('Oriane') ? 'ORIANE+LIVE' : 'LIVE ≤30J';
        c.isLiveDiscovered = true;
        c.isPast = false;
        // Replace existing with matching normalized title if found
        const key = normText(c.title);
        for (const [k, existing] of map.entries()) {
          if (normText(existing.title) === key && !existing.isPast) {
            map.delete(k);
          }
        }
        map.set(c.id, enrichExecutiveFields(c));
      });

      state.signals = Array.from(map.values());
      recomputeRankings();

      // Auto-focus top live trend on initial boot
      if (silent && freshClusters.length) {
        state.selectedId = state.signals[0]?.id || state.selectedId;
      }

      if (stamp) {
        const liveCount = (data.sources || []).filter((s) => s.status === 'live').length;
        const hhmm = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        stamp.textContent = `Vidéos ≤30j · ${data.totalVideosCollected} vid · ${liveCount} sources · ${hhmm}`;
      }

      renderAll();
      pushNotification(
        'refresh',
        silent ? 'Synchronisation live effectuée' : 'Données actualisées manuellement',
        `${data.totalVideosCollected} vidéos récentes (≤30j) · ${freshClusters.length} clusters classés`
      );
    } catch (err) {
      if (!silent) {
        pushNotification('error', 'Échec actualisation live', err.message);
      }
    } finally {
      state.isRefreshing = false;
      if (btn) btn.classList.remove('loading');
      if (lbl) lbl.textContent = 'Actualiser';
    }
  }

  /* =========================================================================
     6. FILTERING, CATEGORY % EVOLUTION BAR, SHOWCASE & EXECUTIVE DOSSIER
     ========================================================================= */
  function getCategoryStats() {
    const active = state.signals.filter((s) => !s.isPast);
    const archives = state.signals.filter((s) => s.isPast);
    const cats = new Map();

    active.forEach((s) => {
      const cat = s.category || 'Entertainment';
      const row = cats.get(cat) || { key: cat, label: cat, count: 0, velSum: 0 };
      row.count += 1;
      row.velSum += Number(s.velNum || 120);
      cats.set(cat, row);
    });

    const catList = Array.from(cats.values())
      .map((r) => ({
        ...r,
        avgPct: Math.round(r.velSum / Math.max(1, r.count)),
      }))
      .sort((a, b) => b.avgPct - a.avgPct);

    const overallAvg = active.length
      ? Math.round(active.reduce((acc, s) => acc + (s.velNum || 120), 0) / active.length)
      : 0;

    return {
      all: { key: 'all', label: 'Tous actifs', count: active.length, avgPct: overallAvg },
      liveOnly: { key: 'live', label: 'Live ≤30j', count: active.filter((s) => s.isLiveDiscovered).length, avgPct: overallAvg },
      categories: catList,
      archives: { key: 'archives', label: 'Archives rachetées', count: archives.length, avgPct: -24 },
    };
  }

  function getFilteredSignals() {
    const q = normText(state.searchQuery);
    let list = state.signals.filter((s) => {
      if (state.activeCategory === 'all') {
        if (s.isPast) return false;
      } else if (state.activeCategory === 'live') {
        if (s.isPast || !s.isLiveDiscovered) return false;
      } else if (state.activeCategory === 'archives') {
        if (!s.isPast) return false;
      } else {
        if (s.isPast || s.category !== state.activeCategory) return false;
      }

      if (q) {
        const hay = normText(
          `${s.title} ${s.artist} ${s.creatorName} ${s.category} ${(s.hashtags || []).join(' ')} ${s.rec?.pole || ''} ${s.rec?.format || ''} ${s.whyTrending || ''}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = [...list];
    if (state.sortBy === 'emergence') list.sort((a, b) => (b.emergenceScore || 0) - (a.emergenceScore || 0));
    else if (state.sortBy === 'confidence') list.sort((a, b) => (b.confidenceScore || 0) - (a.confidenceScore || 0));
    else if (state.sortBy === 'recent') list.sort((a, b) => String(b.t0).localeCompare(String(a.t0)));
    else if (state.sortBy === 'velocity') list.sort((a, b) => (b.velNum || 0) - (a.velNum || 0));
    else list.sort((a, b) => (a.rank || 999) - (b.rank || 999));

    return list;
  }

  function renderCategoryBar() {
    const strip = document.getElementById('cat-strip');
    if (!strip) return;
    const stats = getCategoryStats();
    const chips = [
      { key: 'all', label: `${stats.all.label} (${stats.all.count})`, pct: `+${stats.all.avgPct}%` },
      ...(stats.liveOnly.count ? [{ key: 'live', label: `Live ≤30j (${stats.liveOnly.count})`, pct: 'LIVE' }] : []),
      ...stats.categories.map((c) => ({ key: c.key, label: `${c.label} (${c.count})`, pct: `+${c.avgPct}%` })),
      { key: 'archives', label: `${stats.archives.label} (${stats.archives.count})`, pct: `${stats.archives.avgPct}%`, neg: true },
    ];

    strip.innerHTML = chips
      .map(
        (ch) => `<button type="button" class="cat-chip${state.activeCategory === ch.key ? ' active' : ''}" data-cat="${escHtml(ch.key)}" role="tab">
          <span>${escHtml(ch.label)}</span>
          <span class="cat-pct${ch.neg ? ' neg' : ''}">${escHtml(ch.pct)}</span>
        </button>`
      )
      .join('');

    strip.querySelectorAll('.cat-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.dataset.cat;
        const nextList = getFilteredSignals();
        if (nextList.length && !nextList.some((x) => x.id === state.selectedId)) {
          state.selectedId = nextList[0].id;
          state.activeVideoIdx = 0;
        }
        renderAll();
      });
    });
  }

  function renderShowcase() {
    const listEl = document.getElementById('showcase-list');
    const countEl = document.getElementById('showcase-count');
    if (!listEl) return;

    const list = getFilteredSignals();
    if (countEl) countEl.textContent = `${list.length} tendance${list.length > 1 ? 's' : ''} classée${list.length > 1 ? 's' : ''}`;

    if (!list.length) {
      listEl.innerHTML = '<div style="padding:24px;text-align:center;font-size:12px;color:var(--ink-soft)">Aucune tendance pour ce filtre. Cliquez sur <strong>Actualiser</strong> ou changez de catégorie.</div>';
      return;
    }

    if (state.listMode === 'table') {
      listEl.innerHTML = list
        .map((s) => {
          const rankTxt = s.rank ? `#${String(s.rank).padStart(2, '0')}` : 'ARC';
          const v = state.votes[s.id] || { up: 0 };
          return `<button type="button" class="sig-row-table${s.id === state.selectedId ? ' active' : ''}" data-sig-id="${escHtml(s.id)}">
            <span style="font-family:var(--font-mono);font-weight:800;width:32px">${rankTxt}</span>
            <span style="flex:1;min-width:0;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(s.title)}</span>
            <span class="sc-em" style="font-family:var(--font-mono);font-size:10px">É:${s.emergenceScore}</span>
            <span class="sc-co" style="font-family:var(--font-mono);font-size:10px">C:${s.confidenceScore}%</span>
            <span class="sc-vel" style="font-family:var(--font-mono);font-size:10px">${escHtml(s.vel)}</span>
            <span style="font-family:var(--font-mono);font-size:10px;color:var(--ink-soft)">👍${v.up || 0}</span>
          </button>`;
        })
        .join('');
    } else {
      listEl.innerHTML = list
        .map((s) => {
          const rankTxt = s.rank ? `#${String(s.rank).padStart(2, '0')}` : 'ARCHIVE';
          const verdictCls = `verdict-${s.verdict || 'watch'}`;
          const verdictLbl = s.verdict === 'act' ? 'Agir' : s.verdict === 'watch' ? 'Surveiller' : s.verdict === 'archive' ? 'Archive' : 'Veille';
          const thumbHtml = s.cover
            ? `<img src="${escHtml(s.cover)}" alt="${escHtml(s.title)}" loading="lazy" onerror="if(this.src.endsWith('/maxresdefault.jpg'))this.src=this.src.replace('/maxresdefault.jpg','/hqdefault.jpg')" />`
            : `<div style="width:100%;height:100%;background:${escHtml(s.color || '#4338ca')};display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:18px">${escHtml(s.title.slice(0, 2).toUpperCase())}</div>`;

          return `<button type="button" class="sig-card${s.id === state.selectedId ? ' active' : ''}" data-sig-id="${escHtml(s.id)}">
            <div class="sig-thumb">
              ${thumbHtml}
              <span class="sig-rank-pill">${rankTxt}</span>
              ${s.originTag ? `<span class="sig-live-pill">${escHtml(s.originTag.split('+')[0])}</span>` : ''}
            </div>
            <div class="sig-info">
              <div class="sig-top-row">
                <span class="sig-cat">${escHtml(s.category)} · ${escHtml(s.t0)}</span>
                <span class="verdict-pill ${verdictCls}">${verdictLbl}</span>
              </div>
              <div class="sig-title">${escHtml(s.title)}</div>
              <div class="sig-scores">
                <span class="sc-em">Émerg. ${s.emergenceScore}/100</span>
                <span class="sc-co">Conf. ${s.confidenceScore}%</span>
                <span class="sc-vel">${escHtml(s.vel)}</span>
              </div>
            </div>
          </button>`;
        })
        .join('');
    }

    listEl.querySelectorAll('[data-sig-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedId = btn.dataset.sigId;
        state.activeVideoIdx = 0;
        renderShowcase();
        renderDossier();
        renderSpineDock();
      });
    });
  }

  function renderVideoTheaterHtml(item) {
    const vids = item.videos || [];
    const vid = vids[state.activeVideoIdx] || vids[0];
    if (!vid) {
      return {
        stageHtml: `<div class="ext-vid-card" style="background:${escHtml(item.color || '#111318')}"><strong>${escHtml(item.title)}</strong><span>Aucune vidéo attachée</span></div>`,
        stripHtml: '',
      };
    }

    const plat = vid.platform || 'YouTube';
    const isYt = plat === 'YouTube' && (!vid.embedUrl || vid.embedUrl.includes('youtube'));
    const embedSrc = vid.embedUrl || (isYt && vid.id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid.id)}?rel=0&modestbranding=1` : '');
    const extHref = vid.url || (isYt && vid.id ? `https://www.youtube.com/watch?v=${encodeURIComponent(vid.id)}` : '#');
    const thumb = vid.thumbnail || (isYt && vid.id ? ytThumb(vid.id, true) : item.cover || '');

    const stageHtml = `<div class="ext-vid-card" style="${thumb ? `background-image:url('${escHtml(thumb)}')` : ''}">
      <span class="verdict-pill verdict-act">${escHtml(plat)} · ${escHtml(vid.ageLabelFr || 'Récent')} · ${escHtml(vid.views || '')}</span>
      <strong style="font-size:15px;max-width:420px;line-height:1.3">${escHtml(vid.title)}</strong>
      <div style="font-family:var(--font-mono);font-size:10.5px;opacity:0.86">${escHtml(vid.creator || '')}${vid.anomalyX ? ` · Lift ${escHtml(vid.anomalyX)}` : ''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px">
        ${embedSrc ? `<button type="button" class="primary-btn" id="btn-play-inline" data-embed-src="${escHtml(embedSrc)}" data-embed-title="${escHtml(vid.title)}">▶ Lire dans le Studio</button>` : ''}
        <a class="secondary-btn" href="${escHtml(extHref)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:#111318">Ouvrir sur ${escHtml(plat)} ↗</a>
      </div>
    </div>`;

    const stripHtml = vids
      .map((v, idx) => {
        const vPlat = v.platform || 'YouTube';
        const vThumb = v.thumbnail || (vPlat === 'YouTube' && v.id ? ytThumb(v.id, true) : '');
        const ageTxt = v.ageLabelFr || (Number.isFinite(v.ageDays) ? `Il y a ${Math.round(v.ageDays)}j` : 'Récent');
        return `<button type="button" class="vid-chip${idx === state.activeVideoIdx ? ' active' : ''}" data-vid-idx="${idx}">
          <div class="vid-chip-thumb">
            ${vThumb ? `<img src="${escHtml(vThumb)}" alt="" loading="lazy" />` : ''}
            <span class="vid-age-tag">${escHtml(ageTxt)}</span>
          </div>
          <div class="vid-chip-meta">
            <div class="vid-chip-title">${idx === state.activeVideoIdx ? '▶ ' : ''}${escHtml(v.title)}</div>
            <div class="vid-chip-sub">${escHtml(vPlat)} · ${escHtml(v.creator)} · ${escHtml(v.views)}</div>
          </div>
        </button>`;
      })
      .join('');

    return { stageHtml, stripHtml };
  }

  function renderDossier() {
    const container = document.getElementById('dossier-scroll');
    if (!container) return;

    const item = state.signals.find((s) => s.id === state.selectedId) || getFilteredSignals()[0] || state.signals[0];
    if (!item) {
      container.innerHTML = '<div class="panel-card">Sélectionne une tendance dans la liste de gauche.</div>';
      return;
    }
    state.selectedId = item.id;
    enrichExecutiveFields(item);

    const rankTxt = item.rank ? `RANG #${String(item.rank).padStart(2, '0')}` : 'ARCHIVE BENCHMARK';
    const verdictCls = `verdict-${item.verdict || 'watch'}`;
    const verdictLbl = item.verdict === 'act' ? 'AGIR MAINTENANT' : item.verdict === 'watch' ? 'À SURVEILLER' : item.verdict === 'archive' ? 'IP ACQUISE' : 'VEILLE PRÉCOCE';
    const votes = state.votes[item.id] || { up: 0, down: 0, star: 0, mine: null };
    const comments = state.comments[item.id] || [];
    const theater = renderVideoTheaterHtml(item);

    container.innerHTML = `
      <!-- HEADER EXECUTIF -->
      <div class="dos-header-card">
        <div style="min-width:0;flex:1">
          <div class="dos-badges">
            <span class="dos-rank-chip">${rankTxt}</span>
            <span class="verdict-pill ${verdictCls}">${verdictLbl}</span>
            <span class="dos-date-chip">📅 Apparition : ${escHtml(item.t0)} (J+${item.days})</span>
            ${item.originTag ? `<span class="verdict-pill verdict-act">${escHtml(item.originTag)}</span>` : ''}
          </div>
          <h1 class="dos-title">${escHtml(item.title)}</h1>
          <div class="dos-sub">${escHtml(item.creatorName || item.artist)} (${escHtml(item.artist)}) · Catégorie : <strong>${escHtml(item.category)}</strong> (${escHtml(item.vel)}) · Marché : <strong>${escHtml(item.market)}</strong></div>
        </div>

        <div class="dos-right-actions">
          <div class="vote-bar" role="group" aria-label="Votes équipe">
            <button type="button" class="vote-btn${votes.mine === 'up' ? ' voted-up' : ''}" data-vote="up" title="Voter utile">👍 <span>${votes.up || 0}</span></button>
            <button type="button" class="vote-btn${votes.mine === 'down' ? ' voted-down' : ''}" data-vote="down" title="Voter bruit">👎 <span>${votes.down || 0}</span></button>
            <button type="button" class="vote-btn${votes.mine === 'star' ? ' voted-star' : ''}" data-vote="star" title="À pitcher en comité">★ <span>${votes.star || 0}</span></button>
          </div>
          <button type="button" class="cmd-btn accent" id="btn-export-pdf">⬇ Export PDF A4</button>
        </div>
      </div>

      <!-- VIDEO THEATER + SCORES D'EMERGENCE & DE CONFIANCE -->
      <div class="dos-hero-grid">
        <div class="panel-card">
          <h3>
            <span>Preuves Vidéos Récentes (${(item.videos || []).length})</span>
            <span style="font-family:var(--font-mono);font-size:10px;color:var(--emerald)">${item.isPast ? 'Archive IP' : 'Sélection ≤30 jours'}</span>
          </h3>
          <div class="video-stage" id="dos-video-stage">${theater.stageHtml}</div>
          <div class="video-strip" id="dos-video-strip">${theater.stripHtml}</div>
        </div>

        <div class="panel-card">
          <h3>
            <span>Télémetrie Prédictive</span>
            <span style="font-family:var(--font-mono);font-size:10px;color:var(--ink-soft)">5 Prédicteurs / 100</span>
          </h3>
          <div class="dual-gauges">
            <div class="gauge-box">
              <div class="gauge-label">Score d'Émergence</div>
              <div class="gauge-val" style="color:var(--accent)">${item.emergenceScore}<span style="font-size:13px;color:var(--ink-soft)">/100</span></div>
              <div class="gauge-bar"><div class="gauge-fill" style="width:${item.emergenceScore}%;background:linear-gradient(90deg,#f97316,#e5482e)"></div></div>
            </div>
            <div class="gauge-box">
              <div class="gauge-label">Score de Confiance</div>
              <div class="gauge-val" style="color:var(--indigo)">${item.confidenceScore}<span style="font-size:13px;color:var(--ink-soft)">%</span></div>
              <div class="gauge-bar"><div class="gauge-fill" style="width:${item.confidenceScore}%;background:linear-gradient(90deg,#6366f1,#4338ca)"></div></div>
            </div>
          </div>

          <div class="pred-list">
            ${item.predictors
              .map((p) => {
                const pct = Math.min(100, Math.round((p.s / p.m) * 100));
                return `<div>
                  <div class="pred-top"><span>${escHtml(p.fr)}</span><span style="font-family:var(--font-mono);color:var(--indigo)">${p.s}/${p.m}</span></div>
                  <div class="pred-track"><div class="pred-fill" style="width:${pct}%"></div></div>
                  <div class="pred-proof">${escHtml(p.p)}</div>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      </div>

      <!-- RAISON DE LA TENDANCE + RECOMMANDATIONS MEDIAWAN -->
      <div class="dos-two-col">
        <div class="panel-card">
          <h3>Pourquoi ça devient une tendance</h3>
          <p class="why-text">${escHtml(item.whyTrending)}</p>
          <div class="meta-kv-grid">
            <div class="meta-kv"><small>Évolution 7j</small><strong style="color:var(--emerald)">${escHtml(item.vel)}</strong></div>
            <div class="meta-kv"><small>Fenêtre / Pic estimé</small><strong>${escHtml(item.peakEstimate || `Apparition J+${item.days}`)}</strong></div>
          </div>
        </div>

        <div class="panel-card rec-card">
          <h3 style="color:var(--indigo)">Recommandations — Que faire avec cette trend</h3>
          <div class="rec-head-txt">${escHtml(item.rec?.head || '')}</div>
          <p class="rec-body-txt">${escHtml(item.rec?.body || '')}</p>
          <ol class="rec-steps">
            ${(item.rec?.steps || []).map((st) => `<li>${escHtml(st)}</li>`).join('')}
          </ol>
        </div>
      </div>

      <!-- HASHTAGS / FORMAT / POLE CIBLE + PUBLIC CIBLE -->
      <div class="dos-two-col">
        <div class="panel-card">
          <h3>Hashtags utilisés, Format &amp; Pôle cible</h3>
          <div class="tags-wrap">
            ${(item.hashtags || []).map((tag) => `<button type="button" class="hash-pill" data-hash-filter="${escHtml(tag)}">${escHtml(tag)}</button>`).join('')}
          </div>
          <div class="meta-kv-grid">
            <div class="meta-kv"><small>Format recommandé</small><strong>${escHtml(item.rec?.format || 'Format court')}</strong></div>
            <div class="meta-kv"><small>Pôle cible Mediawan</small><strong>${escHtml(item.rec?.pole || 'Talent Lab')}</strong></div>
            <div class="meta-kv"><small>Plateformes actives</small><strong>${escHtml((item.platforms || []).join(' · '))}</strong></div>
            <div class="meta-kv"><small>Date d'apparition (t0)</small><strong>${escHtml(item.t0)}</strong></div>
          </div>
        </div>

        <div class="panel-card">
          <h3>Public ciblé</h3>
          <div class="meta-kv-grid">
            <div class="meta-kv"><small>Tranche d'âge cœur</small><strong>${escHtml(item.targetAudience?.ageRange || '15–30 ans')}</strong></div>
            <div class="meta-kv"><small>Zone géographique</small><strong>${escHtml(item.targetAudience?.geo || 'FR / EN')}</strong></div>
            <div class="meta-kv" style="grid-column:1/-1"><small>Profil spectateur</small><strong>${escHtml(item.targetAudience?.profile || '')}</strong></div>
            <div class="meta-kv" style="grid-column:1/-1"><small>Usages &amp; Consommation</small><strong>${escHtml(item.targetAudience?.habits || '')}</strong></div>
          </div>
        </div>
      </div>

      <!-- TABLEAU EXECUTIF : CE QUE CA NOUS RAPPORTE VS RISQUES & LIMITES (BUDGETS) -->
      <div class="panel-card">
        <h3>
          <span>Tableau Décisionnel : Ce que ça nous rapporte vs Risques &amp; Limites (Budgets, Droits, Timing)</span>
        </h3>
        <div class="exec-table-wrap">
          <table class="exec-table">
            <thead>
              <tr>
                <th>Dimension</th>
                <th class="col-gain">Ce que ça nous rapporte (Opportunités &amp; ROI)</th>
                <th class="col-risk">Risques, Budgets &amp; Limites</th>
              </tr>
            </thead>
            <tbody>
              ${item.gainsVsRisks
                .map(
                  (row) => `<tr>
                    <td class="td-axis">${escHtml(row.axis)}</td>
                    <td class="td-gain">${escHtml(row.gain)}</td>
                    <td class="td-risk">${escHtml(row.risk)}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- COMMENTAIRES & NOTES D'EQUIPE -->
      <div class="panel-card">
        <h3>
          <span>Votes &amp; Commentaires Équipe (${comments.length})</span>
          <span style="font-family:var(--font-mono);font-size:10px;color:var(--ink-soft)">${state.fbRuntime ? 'Sync Firestore' : 'Stockage Studio'}</span>
        </h3>
        <form class="comment-form" id="comment-form">
          <input type="text" id="comment-input" placeholder="Ajouter un commentaire éditorial, arbitrage budget ou piste producteur..." required minlength="2" />
          <button type="submit" class="primary-btn">Publier</button>
        </form>
        <div class="comment-list" id="comment-list">
          ${comments.length
            ? comments
                .map(
                  (c) => `<div class="comment-item">
                    <div>
                      <div class="comment-meta"><strong>${escHtml(c.author)}</strong> · ${formatRelativeTime(c.createdAt)}</div>
                      <div>${escHtml(c.text)}</div>
                    </div>
                    <button type="button" class="txt-btn" data-del-comment="${escHtml(c.id)}" style="color:#b91c1c;font-size:10px">Suppr.</button>
                  </div>`
                )
                .join('')
            : '<div style="font-size:12px;color:var(--ink-soft)">Aucun commentaire sur cette tendance. Ajoute une note pour notifier l’équipe.</div>'}
        </div>
      </div>
    `;

    // Play inline video button (avoids upfront cross-origin iframe overhead/compositing glitch)
    const inlinePlayBtn = document.getElementById('btn-play-inline');
    if (inlinePlayBtn) {
      inlinePlayBtn.addEventListener('click', () => {
        const stage = document.getElementById('dos-video-stage');
        const src = inlinePlayBtn.dataset.embedSrc;
        if (stage && src) {
          stage.innerHTML = `<iframe src="${escHtml(src)}" title="${escHtml(inlinePlayBtn.dataset.embedTitle || '')}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
        }
      });
    }

    // Playlist click handlers
    container.querySelectorAll('.vid-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeVideoIdx = Number(btn.dataset.vidIdx);
        renderDossier();
      });
    });

    // Hashtag quick filter click
    container.querySelectorAll('.hash-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const searchEl = document.getElementById('studio-search');
        state.searchQuery = btn.dataset.hashFilter || '';
        if (searchEl) searchEl.value = state.searchQuery;
        renderShowcase();
      });
    });

    // Vote click handlers
    container.querySelectorAll('.vote-btn[data-vote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.vote;
        const cur = { up: 0, down: 0, star: 0, mine: null, ...(state.votes[item.id] || {}) };
        if (cur.mine === kind) {
          cur[kind] = Math.max(0, (cur[kind] || 1) - 1);
          cur.mine = null;
        } else {
          if (cur.mine) cur[cur.mine] = Math.max(0, (cur[cur.mine] || 1) - 1);
          cur[kind] = (cur[kind] || 0) + 1;
          cur.mine = kind;
        }
        state.votes[item.id] = cur;
        localStorage.setItem(STORAGE.VOTES, JSON.stringify(state.votes));
        syncDocToFirestore('mediawan_votes', item.id, cur);
        pushNotification('vote', `Vote enregistré sur « ${item.title} »`, kind === 'up' ? '👍 Signal jugé utile' : kind === 'down' ? '👎 Signal écarté' : '★ Sélectionné pour pitch');
        renderShowcase();
        renderDossier();
      });
    });

    // PDF Export button
    const pdfBtn = document.getElementById('btn-export-pdf');
    if (pdfBtn) pdfBtn.addEventListener('click', () => exportExecutivePdf(item));

    // Comment submit & delete
    const cForm = document.getElementById('comment-form');
    if (cForm) {
      cForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = document.getElementById('comment-input');
        const txt = (inp?.value || '').trim();
        if (txt.length < 2) return;
        const nextList = [
          { id: `cmt-${Date.now().toString(36)}`, author: state.user?.name || 'Evan Huang', text: txt, createdAt: new Date().toISOString() },
          ...(state.comments[item.id] || []),
        ];
        state.comments[item.id] = nextList;
        localStorage.setItem(STORAGE.COMMENTS, JSON.stringify(state.comments));
        syncDocToFirestore('mediawan_comments', item.id, { signalId: item.id, items: nextList });
        pushNotification('comment', `Nouveau commentaire sur « ${item.title} »`, txt);
        renderDossier();
      });
    }

    container.querySelectorAll('[data-del-comment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextList = (state.comments[item.id] || []).filter((c) => c.id !== btn.dataset.delComment);
        state.comments[item.id] = nextList;
        localStorage.setItem(STORAGE.COMMENTS, JSON.stringify(state.comments));
        syncDocToFirestore('mediawan_comments', item.id, { signalId: item.id, items: nextList });
        pushNotification('comment_delete', `Commentaire supprimé sur « ${item.title} »`, '');
        renderDossier();
      });
    });
  }

  function renderSpineDock() {
    const track = document.getElementById('spine-track');
    const tip = document.getElementById('spine-tooltip');
    const stTitle = document.getElementById('st-title');
    const stSub = document.getElementById('st-sub');
    if (!track) return;

    const list = state.signals.slice(0, 44);
    track.innerHTML = list
      .map((s, idx) => {
        const h = 28 + ((idx * 7) % 12);
        const bg = s.color || EXTRA_SPINE_COLORS[idx % EXTRA_SPINE_COLORS.length];
        return `<button type="button" class="dock-spine${s.id === state.selectedId ? ' active' : ''}" data-dock-id="${escHtml(s.id)}" style="--sh:${h}px;background:${escHtml(bg)}" aria-label="${escHtml(s.title)}"></button>`;
      })
      .join('');

    track.querySelectorAll('.dock-spine').forEach((sp) => {
      sp.addEventListener('mouseenter', () => {
        const item = state.signals.find((x) => x.id === sp.dataset.dockId);
        if (!item || !tip) return;
        stTitle.textContent = `${item.rank ? `#${String(item.rank).padStart(2, '0')} · ` : ''}${item.title}`;
        stSub.textContent = `Émerg. ${item.emergenceScore}/100 · Conf. ${item.confidenceScore}%`;
        tip.classList.add('visible');
      });
      sp.addEventListener('mouseleave', () => tip && tip.classList.remove('visible'));
      sp.addEventListener('click', () => {
        state.selectedId = sp.dataset.dockId;
        state.activeVideoIdx = 0;
        const item = state.signals.find((x) => x.id === state.selectedId);
        if (item && item.isPast && state.activeCategory !== 'archives') {
          state.activeCategory = 'archives';
          renderCategoryBar();
        } else if (item && !item.isPast && state.activeCategory === 'archives') {
          state.activeCategory = 'all';
          renderCategoryBar();
        }
        renderShowcase();
        renderDossier();
        renderSpineDock();
      });
    });
  }

  function renderAll() {
    renderCategoryBar();
    renderShowcase();
    renderDossier();
    renderSpineDock();
    renderNotifications();
    renderApiKeys();
  }

  /* =========================================================================
     7. IMPORT VIDEO & MEASURE SURROUNDING TREND
     ========================================================================= */
  function setupVideoImportModal() {
    const fileInp = document.getElementById('imp-file');
    const previewEl = document.getElementById('imp-local-preview');
    const titleInp = document.getElementById('imp-title');
    const form = document.getElementById('video-import-form');
    const statusEl = document.getElementById('imp-status');
    const resultEl = document.getElementById('imp-result');
    const runBtn = document.getElementById('btn-run-measure');

    if (fileInp) {
      fileInp.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const objUrl = URL.createObjectURL(file);
        const vidEl = document.createElement('video');
        vidEl.preload = 'metadata';
        vidEl.muted = true;
        vidEl.src = objUrl;
        vidEl.onloadeddata = () => {
          vidEl.currentTime = Math.min(1, (vidEl.duration || 2) / 2);
        };
        vidEl.onseeked = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 180;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(vidEl, 0, 0, canvas.width, canvas.height);
          const thumbData = canvas.toDataURL('image/jpeg', 0.8);
          state.localVideoMeta = { name: file.name, sizeMb: (file.size / 1048576).toFixed(1), thumbData };
          if (previewEl) {
            previewEl.style.display = 'flex';
            previewEl.innerHTML = `<img src="${thumbData}" alt="Aperçu vidéo importée" /><div><strong>${escHtml(file.name)}</strong><div style="font-family:var(--font-mono);font-size:10px;color:var(--ink-muted)">${state.localVideoMeta.sizeMb} Mo · Prête pour analyse de tendance</div></div>`;
          }
          if (titleInp && !titleInp.value.trim()) {
            titleInp.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
          }
          URL.revokeObjectURL(objUrl);
        };
      });
    }

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const videoUrl = document.getElementById('imp-url')?.value.trim() || '';
        const title = titleInp?.value.trim() || '';
        const hashtags = document.getElementById('imp-hashtags')?.value.trim() || '';
        const hook = document.getElementById('imp-hook')?.value.trim() || '';
        const market = document.getElementById('imp-market')?.value || 'ALL';

        if (!videoUrl && !title && !hashtags && !hook && !state.localVideoMeta) {
          statusEl.textContent = 'Ajoute une URL vidéo, un fichier local, ou au moins un titre/hashtag à mesurer.';
          return;
        }

        runBtn.disabled = true;
        runBtn.textContent = 'Analyse multi-réseaux en cours...';
        statusEl.textContent = 'Collecte des vidéos récentes (≤30j) autour de ta vidéo sur YouTube, Dailymotion, Bluesky, Google Trends...';
        resultEl.innerHTML = '';

        try {
          const res = await fetch('/api/discover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...getActiveApiHeaders() },
            body: JSON.stringify({ mode: 'measure-video', videoUrl, title, hashtags, hook, market, days: 21 }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok || !data.measuredCluster) throw new Error(data.error || 'Analyse impossible');

          const cluster = enrichExecutiveFields(data.measuredCluster);
          if (state.localVideoMeta?.thumbData && !cluster.cover) {
            cluster.cover = state.localVideoMeta.thumbData;
            cluster.illustrated = true;
          }
          cluster.originTag = 'IMPORT STUDIO';
          cluster.isLiveDiscovered = true;
          state.measuredDraft = cluster;

          statusEl.textContent = `Mesure terminée (${(data.durationMs / 1000).toFixed(1)}s) · ${data.totalVideosCollected} vidéos récentes (≤30j) analysées autour de ce signal.`;
          resultEl.innerHTML = `<div class="measure-result-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <div>
                <div style="font-family:var(--font-mono);font-size:10px;color:var(--indigo);font-weight:700">${escHtml(cluster.category)} · ${escHtml(cluster.t0)}</div>
                <strong style="font-size:16px">${escHtml(cluster.title)}</strong>
              </div>
              <div style="display:flex;gap:10px;font-family:var(--font-mono);font-size:12px">
                <span style="color:var(--accent);font-weight:800">Émergence ${cluster.emergenceScore}/100</span>
                <span style="color:var(--indigo);font-weight:800">Confiance ${cluster.confidenceScore}%</span>
                <span style="color:var(--emerald);font-weight:800">${escHtml(cluster.vel)}</span>
              </div>
            </div>
            <div style="font-size:12px;color:var(--ink-muted)">${escHtml(cluster.whyTrending)}</div>
            <div style="font-size:11.5px"><strong>Recommandation :</strong> ${escHtml(cluster.rec?.head || '')} · <em>${escHtml(cluster.rec?.pole || '')}</em></div>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="primary-btn" id="btn-add-measured">+ Ajouter au classement principal &amp; ouvrir dossier</button>
            </div>
          </div>`;

          document.getElementById('btn-add-measured')?.addEventListener('click', () => {
            if (!state.measuredDraft) return;
            state.signals.unshift(state.measuredDraft);
            recomputeRankings();
            state.selectedId = state.measuredDraft.id;
            state.activeCategory = 'all';
            pushNotification(
              'video_import',
              `Vidéo importée & classée (#${String(state.measuredDraft.rank || 1).padStart(2, '0')})`,
              `${state.measuredDraft.title} · Émerg. ${state.measuredDraft.emergenceScore}/100 · Conf. ${state.measuredDraft.confidenceScore}%`
            );
            closeAllModals();
            renderAll();
          });
        } catch (err) {
          statusEl.textContent = `Erreur lors de la mesure : ${err.message}`;
        } finally {
          runBtn.disabled = false;
          runBtn.textContent = "✦ Mesurer l'émergence & la confiance";
        }
      });
    }
  }

  /* =========================================================================
     8. ORIANE EDGE CSV / JSON IMPORTER
     ========================================================================= */
  function parseCsvRows(text) {
    const clean = text.replace(/^\uFEFF/, '');
    const firstLine = clean.split(/\r?\n/)[0] || '';
    const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let cur = [];
    let val = '';
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"' && clean[i + 1] === '"') { val += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else val += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === sep) { cur.push(val); val = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        cur.push(val);
        if (cur.some((x) => x.trim())) rows.push(cur);
        cur = []; val = '';
      } else val += ch;
    }
    if (val.trim() || cur.length) { cur.push(val); rows.push(cur); }
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => h.trim());
    return rows.slice(1).map((cols) => {
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = (cols[idx] || '').trim(); });
      return obj;
    });
  }

  function handleOrianeText(filename, rawText) {
    const statusEl = document.getElementById('oriane-status');
    const previewEl = document.getElementById('oriane-preview-list');
    try {
      let rows = [];
      if (filename.endsWith('.json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
        const parsed = JSON.parse(rawText);
        rows = Array.isArray(parsed) ? parsed : parsed?.data?.results || parsed?.results || [];
      } else {
        rows = parseCsvRows(rawText);
      }

      if (!rows.length) throw new Error('Aucune ligne exploitable dans le fichier.');

      // Group strictly recent videos (<= 30 days) by first rare hashtag or topic
      const groups = new Map();
      rows.forEach((r) => {
        const pub = r.publishedAt || new Date().toISOString();
        const ageDays = Math.max(0.5, (Date.now() - Date.parse(pub)) / 86_400_000);
        if (Number.isFinite(ageDays) && ageDays > 30) return;

        const tags = Array.isArray(r.hashtags)
          ? r.hashtags.map((h) => String(h).replace(/^#/, '').toLowerCase())
          : String(r.hashtags || '').split(/[\s,;]+/).map((h) => h.replace(/^#/, '').toLowerCase()).filter(Boolean);
        const groupKey = r.audioPlatformId || tags[0] || String(r.profileHandle || 'oriane');
        const list = groups.get(groupKey) || [];
        list.push({ r, tags, ageDays: Number.isFinite(ageDays) ? ageDays : 3 });
        groups.set(groupKey, list);
      });

      const created = [];
      for (const [gKey, items] of groups.entries()) {
        const lead = items[0].r;
        const creators = new Set(items.map((x) => x.r.profileHandle || 'creator')).size;
        const plats = Array.from(new Set(items.map((x) => String(x.r.platform || 'tiktok').toUpperCase())));
        const totalViews = items.reduce((acc, x) => acc + (Number(x.r.viewsCount) || 10000), 0);
        const medianRate = Number(lead.viewsRatePerFollowers) || 2400;
        const liftX = Math.min(50, Math.max(2, medianRate / 100));
        const cluster = enrichExecutiveFields({
          id: `oriane-${gKey.replace(/[^a-z0-9]/gi, '')}-${Date.now().toString(36)}`,
          title: lead.audioTitle || (items[0].tags[0] ? `#${items[0].tags[0]}` : String(lead.caption || 'Trend Oriane').slice(0, 56)),
          artist: `${creators} créateur${creators > 1 ? 's' : ''} (@${String(lead.profileHandle || 'oriane').replace(/^@/, '')})`,
          creatorName: lead.profileHandle || 'Export Oriane Edge',
          category: 'Animation',
          market: 'FR / EN',
          year: '2026',
          t0: new Date(Date.now() - Math.max(...items.map((x) => x.ageDays)) * 86_400_000).toISOString().slice(0, 10),
          days: Math.max(1, Math.round(Math.max(...items.map((x) => x.ageDays)))),
          vel: `+${Math.round(Math.min(450, 110 + liftX * 8))}%`,
          velNum: Math.round(Math.min(450, 110 + liftX * 8)),
          medianAnomalyX: liftX,
          uniqueCreators: creators,
          originTag: 'ORIANE',
          isLiveDiscovered: true,
          isPast: false,
          color: '#7c3aed',
          cover: lead.thumbnailMediaUrl || ytThumb('MCAdbUaMlAE', true),
          illustrated: true,
          platforms: plats.map((p) => p.charAt(0) + p.slice(1).toLowerCase()),
          hashtags: Array.from(new Set(items.flatMap((x) => x.tags))).slice(0, 5).map((h) => `#${h}`),
          totalViewsFormatted: `${Math.round(totalViews / 1000)}K`,
          rec: {
            head: `Sécuriser la vague Oriane « ${lead.audioTitle || gKey} » avant saturation`,
            body: `${items.length} vidéos récentes importées depuis Oriane Edge (${plats.join(', ')}) avec un lift moyen de ${liftX.toFixed(1)}×.`,
            format: 'Format Social + Déclinaison Pilote',
            pole: 'Mediawan Talent Lab / Kids & Family',
          },
          videos: items.map((x, idx) => ({
            id: String(x.r.platformId || ''),
            platform: String(x.r.platform || 'TikTok').replace(/^[a-z]/, (c) => c.toUpperCase()),
            title: String(x.r.caption || `Vidéo Oriane #${idx + 1}`).slice(0, 90),
            creator: `@${String(x.r.profileHandle || 'creator').replace(/^@/, '')}`,
            views: `${Math.round((Number(x.r.viewsCount) || 50000) / 1000)}K`,
            anomalyX: `${Math.min(50, Math.max(1.5, (Number(x.r.viewsRatePerFollowers) || 2000) / 100)).toFixed(1)}x`,
            ageDays: x.ageDays,
            ageLabelFr: `Il y a ${Math.round(x.ageDays)}j`,
            thumbnail: x.r.thumbnailMediaUrl || '',
            url: 'https://app.oriane.xyz',
          })),
        });
        created.push(cluster);
        state.signals.unshift(cluster);
      }

      const savedOriane = created.slice(0, 8);
      localStorage.setItem(STORAGE.ORIANE_RANKED, JSON.stringify(savedOriane));
      recomputeRankings();
      if (created.length) state.selectedId = created[0].id;
      renderAll();

      pushNotification('oriane', `Export Oriane « ${filename} » importé`, `${created.length} tendances récentes (≤30j) classées`);
      if (statusEl) statusEl.textContent = `Fichier « ${filename} » analysé : ${created.length} tendance(s) récente(s) intégrée(s) au classement principal !`;
      if (previewEl) {
        previewEl.innerHTML = created
          .map((c) => `<div class="measure-result-card"><strong>#${String(c.rank || 1).padStart(2, '0')} · ${escHtml(c.title)}</strong><div style="font-family:var(--font-mono);font-size:10px;color:var(--indigo)">Émergence ${c.emergenceScore}/100 · Confiance ${c.confidenceScore}% · ${escHtml(c.vel)}</div></div>`)
          .join('');
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `Erreur lecture « ${filename} » : ${err.message}`;
    }
  }

  /* =========================================================================
     9. COMPLETE EXECUTIVE A4 PDF EXPORT
     ========================================================================= */
  function exportExecutivePdf(item) {
    if (!item) return;
    const votes = state.votes[item.id] || { up: 0, down: 0, star: 0 };
    const comments = state.comments[item.id] || [];
    const w = window.open('', '_blank', 'width=900,height=1120');
    if (!w) { window.print(); return; }

    w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Mediawan — ${escHtml(item.title)}</title>
      <style>
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111318; margin: 0; padding: 20px; background: #fff; font-size: 12px; }
        .mast { display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #111318; padding-bottom:10px; margin-bottom:14px; }
        .brand { font-size:18px; font-weight:800; letter-spacing:-0.02em; }
        .pill { padding:3px 10px; border-radius:999px; background:#111318; color:#fff; font-size:10px; font-weight:700; }
        h1 { font-size:21px; margin:0 0 4px; }
        .meta { color:#555; font-size:11px; margin-bottom:14px; }
        .kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-bottom:14px; }
        .kpi { border:1px solid #d1d5db; border-radius:8px; padding:8px 10px; background:#f9fafb; }
        .kpi small { display:block; font-size:9px; color:#6b7280; text-transform:uppercase; }
        .kpi strong { font-size:16px; }
        .section { border:1px solid #e5e7eb; border-radius:8px; padding:11px 13px; margin-bottom:12px; }
        .section h3 { margin:0 0 6px; font-size:11px; text-transform:uppercase; color:#4338ca; }
        table { width:100%; border-collapse:collapse; font-size:11px; }
        th, td { border:1px solid #e5e7eb; padding:7px 9px; text-align:left; vertical-align:top; }
        th { background:#f3f4f6; font-size:10px; text-transform:uppercase; }
        .rec { background:#eef2ff; border-left:4px solid #4338ca; padding:10px 12px; border-radius:6px; margin-bottom:12px; }
      </style>
    </head><body>
      <div class="mast">
        <div><span class="brand">mediawan<span style="color:#e5482e">*</span> SIGNAL STUDIO</span></div>
        <span class="pill">${item.rank ? `RANG #${String(item.rank).padStart(2, '0')}` : 'ARCHIVE'} · ${escHtml(item.category)}</span>
      </div>
      <h1>${escHtml(item.title)}</h1>
      <div class="meta">Créateur : ${escHtml(item.creatorName || item.artist)} · Date d'apparition : ${escHtml(item.t0)} (J+${item.days}) · Marché : ${escHtml(item.market)} · Public : ${escHtml(item.targetAudience?.ageRange || '')}</div>

      <div class="kpis">
        <div class="kpi"><small>Score d'Émergence</small><strong style="color:#e5482e">${item.emergenceScore} / 100</strong></div>
        <div class="kpi"><small>Score de Confiance</small><strong style="color:#4338ca">${item.confidenceScore} %</strong></div>
        <div class="kpi"><small>Évolution</small><strong style="color:#059669">${escHtml(item.vel)}</strong></div>
        <div class="kpi"><small>Pôle cible</small><strong style="font-size:11px">${escHtml(item.rec?.pole || '')}</strong></div>
      </div>

      <div class="section">
        <h3>Pourquoi ça devient une tendance &amp; Hashtags</h3>
        <p style="margin:0 0 6px">${escHtml(item.whyTrending)}</p>
        <div><strong>Hashtags :</strong> ${escHtml((item.hashtags || []).join(' '))} &nbsp;|&nbsp; <strong>Format :</strong> ${escHtml(item.rec?.format || '')}</div>
      </div>

      <div class="rec">
        <div style="font-size:10px;font-weight:700;color:#4338ca">RECOMMANDATIONS MEDIAWAN</div>
        <h3 style="margin:4px 0">${escHtml(item.rec?.head || '')}</h3>
        <p style="margin:0 0 6px">${escHtml(item.rec?.body || '')}</p>
        <ul style="margin:0;padding-left:18px">${(item.rec?.steps || []).map((st) => `<li>${escHtml(st)}</li>`).join('')}</ul>
      </div>

      <div class="section">
        <h3>Tableau : Ce que ça nous rapporte vs Risques &amp; Limites (Budgets)</h3>
        <table>
          <thead><tr><th>Dimension</th><th>Ce que ça nous rapporte</th><th>Risques, Budgets &amp; Limites</th></tr></thead>
          <tbody>${item.gainsVsRisks.map((r) => `<tr><td><strong>${escHtml(r.axis)}</strong></td><td>${escHtml(r.gain)}</td><td>${escHtml(r.risk)}</td></tr>`).join('')}</tbody>
        </table>
      </div>

      <div class="section">
        <h3>Public ciblé &amp; Vidéos récentes (≤30j)</h3>
        <div><strong>Profil :</strong> ${escHtml(item.targetAudience?.profile || '')} (${escHtml(item.targetAudience?.ageRange || '')}) — ${escHtml(item.targetAudience?.habits || '')}</div>
        <ul style="margin:6px 0 0;padding-left:18px">${(item.videos || []).map((v) => `<li>${escHtml(v.platform || 'YouTube')} (${escHtml(v.ageLabelFr || '')}) : ${escHtml(v.title)} — ${escHtml(v.creator)} (${escHtml(v.views)})</li>`).join('')}</ul>
      </div>

      <div class="section">
        <h3>Votes &amp; Commentaires Équipe (👍 ${votes.up || 0} / 👎 ${votes.down || 0} / ★ ${votes.star || 0})</h3>
        ${comments.length ? `<ul>${comments.map((c) => `<li><strong>${escHtml(c.author)}</strong> : ${escHtml(c.text)}</li>`).join('')}</ul>` : '<div>Aucun commentaire enregistré.</div>'}
      </div>

      <script>window.onload = () => { setTimeout(() => window.print(), 250); };<\/script>
    </body></html>`);
    w.document.close();
    pushNotification('pdf', `Export PDF généré pour « ${item.title} »`, `Émerg. ${item.emergenceScore}/100 · Conf. ${item.confidenceScore}%`);
  }

  /* =========================================================================
     10. MODALS, AUTHENTICATION & EVENT WIRING
     ========================================================================= */
  function openModal(id) {
    closeAllModals();
    document.getElementById('modal-backdrop')?.classList.add('open');
    document.getElementById(id)?.classList.add('open');
  }

  function closeAllModals() {
    document.getElementById('modal-backdrop')?.classList.remove('open');
    document.querySelectorAll('.studio-modal').forEach((m) => m.classList.remove('open'));
  }

  function applyAuthUi() {
    const gate = document.getElementById('login-gate');
    const nameEl = document.getElementById('header-user-name');
    if (state.user) {
      gate?.classList.add('hidden');
      if (nameEl) nameEl.textContent = state.user.firstName || state.user.name || 'Evan';
    } else {
      gate?.classList.remove('hidden');
    }
  }

  function studioLocalSignIn(email) {
    const clean = (email || 'ehuang@albertschool.com').trim().toLowerCase();
    const first = clean === 'ehuang@albertschool.com' ? 'Evan' : clean.split('@')[0].split(/[._-]/)[0];
    const cap = first.charAt(0).toUpperCase() + first.slice(1);
    state.user = { email: clean, name: clean === 'ehuang@albertschool.com' ? 'Evan Huang' : cap, firstName: cap, firebase: false };
    localStorage.setItem(STORAGE.AUTH, JSON.stringify(state.user));
    applyAuthUi();
  }

  function bindGlobalUi() {
    // Search & Sorting
    document.getElementById('studio-search')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderShowcase();
    });
    document.getElementById('sort-select')?.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderShowcase();
    });
    document.querySelectorAll('.seg-opt[data-list-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.listMode = btn.dataset.listMode;
        document.querySelectorAll('.seg-opt[data-list-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        renderShowcase();
      });
    });

    // Top Buttons
    document.getElementById('btn-refresh')?.addEventListener('click', () => refreshLiveData({ silent: false }));
    document.getElementById('btn-open-import-video')?.addEventListener('click', () => openModal('video-import-modal'));
    document.getElementById('btn-open-oriane')?.addEventListener('click', () => openModal('oriane-modal'));
    document.getElementById('btn-open-keys')?.addEventListener('click', () => openModal('api-keys-modal'));
    document.getElementById('btn-firebase-status')?.addEventListener('click', () => {
      openModal('api-keys-modal');
      document.querySelector('[data-keys-tab="firebase"]')?.click();
    });

    // Modal tabs & close
    document.getElementById('modal-backdrop')?.addEventListener('click', closeAllModals);
    document.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeAllModals));
    document.querySelectorAll('.m-tab[data-keys-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.keysTab;
        document.querySelectorAll('.m-tab[data-keys-tab]').forEach((t) => t.classList.toggle('active', t === tab));
        document.querySelectorAll('.m-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${target}`));
      });
    });

    // API Keys Form
    document.getElementById('key-add-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const provider = document.getElementById('key-provider')?.value || 'custom';
      const label = document.getElementById('key-label')?.value.trim();
      const value = document.getElementById('key-value')?.value.trim();
      if (!label || !value) return;
      state.apiKeys = [{ id: `key-${Date.now().toString(36)}`, provider, label, value, addedAt: new Date().toISOString() }, ...state.apiKeys];
      localStorage.setItem(STORAGE.KEYS, JSON.stringify(state.apiKeys));
      document.getElementById('key-label').value = '';
      document.getElementById('key-value').value = '';
      renderApiKeys();
      pushNotification('key_add', `Clé API ajoutée : ${label}`, `Fournisseur : ${provider}`);
    });

    // Firebase Config Form
    if (state.fbConfig) {
      if (document.getElementById('fb-apikey')) document.getElementById('fb-apikey').value = state.fbConfig.apiKey || '';
      if (document.getElementById('fb-authdomain')) document.getElementById('fb-authdomain').value = state.fbConfig.authDomain || '';
      if (document.getElementById('fb-projectid')) document.getElementById('fb-projectid').value = state.fbConfig.projectId || '';
      if (document.getElementById('fb-appid')) document.getElementById('fb-appid').value = state.fbConfig.appId || '';
    }

    document.getElementById('fb-config-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawJson = document.getElementById('fb-json')?.value.trim();
      let cfg = null;
      if (rawJson) {
        try {
          const sanitized = rawJson.replace(/^[^{]*/, '').replace(/;\s*$/, '');
          cfg = JSON.parse(sanitized);
        } catch {
          document.getElementById('fb-test-status').textContent = 'JSON Firebase invalide. Vérifie les accolades et guillemets doubles.';
          return;
        }
      } else {
        cfg = {
          apiKey: document.getElementById('fb-apikey')?.value.trim(),
          authDomain: document.getElementById('fb-authdomain')?.value.trim(),
          projectId: document.getElementById('fb-projectid')?.value.trim(),
          appId: document.getElementById('fb-appid')?.value.trim(),
        };
      }
      if (!cfg?.apiKey || !cfg?.projectId) {
        document.getElementById('fb-test-status').textContent = 'Renseigne au minimum apiKey et projectId.';
        return;
      }
      state.fbConfig = cfg;
      localStorage.setItem(STORAGE.FB_CONFIG, JSON.stringify(cfg));
      const ok = await initFirebaseIfConfigured();
      if (ok) pushNotification('firebase', `Firebase connecté (${cfg.projectId})`, 'Auth + Firestore activés en temps réel.');
    });

    document.getElementById('btn-fb-disconnect')?.addEventListener('click', async () => {
      try {
        if (state.fbRuntime?.auth) await state.fbRuntime.authMod.signOut(state.fbRuntime.auth);
      } catch {}
      localStorage.removeItem(STORAGE.FB_CONFIG);
      state.fbConfig = null;
      state.fbRuntime = null;
      await initFirebaseIfConfigured();
      document.getElementById('fb-test-status').textContent = 'Configuration Firebase supprimée (retour en Mode Studio Local).';
      pushNotification('firebase', 'Firebase déconnecté', 'Bascule vers le stockage Studio local.');
    });

    // Notifications Drawer
    const btnNotif = document.getElementById('btn-notif');
    const drawer = document.getElementById('notif-drawer');
    btnNotif?.addEventListener('click', (e) => {
      e.stopPropagation();
      drawer?.classList.toggle('open');
    });
    document.addEventListener('click', (e) => {
      if (drawer && !drawer.contains(e.target) && btnNotif && !btnNotif.contains(e.target)) {
        drawer.classList.remove('open');
      }
    });
    document.getElementById('btn-notif-read-all')?.addEventListener('click', () => {
      state.notifications.forEach((n) => { n.read = true; });
      localStorage.setItem(STORAGE.NOTIFS, JSON.stringify(state.notifications));
      renderNotifications();
    });
    document.getElementById('btn-notif-clear')?.addEventListener('click', () => {
      state.notifications = [];
      localStorage.setItem(STORAGE.NOTIFS, JSON.stringify([]));
      renderNotifications();
    });

    // Oriane CSV/JSON Importer
    document.getElementById('oriane-file-input')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => handleOrianeText(f.name, String(r.result || ''));
      r.readAsText(f, 'utf-8');
    });
    document.getElementById('btn-oriane-demo')?.addEventListener('click', () => {
      const d = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
      const sample = {
        data: {
          results: [
            { platform: 'tiktok', platformId: '7492108841221', profileHandle: 'lila.anim2d', viewsCount: 610000, profileFollowersCount: 14200, viewsRatePerFollowers: 4295, audioPlatformId: 'aud_carnet_2d', audioTitle: 'Carnet Animé 2D (≤30j)', hashtags: ['pilote2d', 'carnetanime'], caption: 'Pilote 2D image par image dans le métro #pilote2d', thumbnailMediaUrl: ytThumb('MCAdbUaMlAE', true), publishedAt: d(2) },
            { platform: 'instagram', platformId: 'C9xCarnet01', profileHandle: 'studio_plume', viewsCount: 420000, profileFollowersCount: 9800, viewsRatePerFollowers: 3877, audioPlatformId: 'aud_carnet_2d', audioTitle: 'Carnet Animé 2D (≤30j)', hashtags: ['pilote2d', 'carnetanime'], caption: 'Réponse au défi #carnetanime en studio indie', thumbnailMediaUrl: ytThumb('SJvNlf-Hs04', true), publishedAt: d(1.5) },
          ],
        },
      };
      handleOrianeText('export-oriane-recent.json', JSON.stringify(sample));
    });
    document.getElementById('btn-oriane-reset')?.addEventListener('click', () => {
      localStorage.removeItem(STORAGE.ORIANE_RANKED);
      state.signals = state.signals.filter((s) => s.originTag !== 'ORIANE');
      recomputeRankings();
      renderAll();
      document.getElementById('oriane-preview-list').innerHTML = '';
      document.getElementById('oriane-status').textContent = 'Imports Oriane réinitialisés.';
      pushNotification('oriane_clear', 'Imports Oriane réinitialisés', '');
    });

    // Login / Logout (Firebase Auth + Studio Gmail)
    document.getElementById('btn-login-open-fb')?.addEventListener('click', () => {
      openModal('api-keys-modal');
      document.querySelector('[data-keys-tab="firebase"]')?.click();
    });

    document.getElementById('btn-google-login')?.addEventListener('click', async () => {
      if (state.fbRuntime?.auth && state.fbRuntime?.authMod) {
        try {
          const { GoogleAuthProvider, signInWithPopup } = state.fbRuntime.authMod;
          await signInWithPopup(state.fbRuntime.auth, new GoogleAuthProvider());
          return;
        } catch (err) {
          const errEl = document.getElementById('login-error');
          if (errEl) { errEl.textContent = err.message; errEl.style.display = 'block'; }
          return;
        }
      }
      const typed = document.getElementById('login-email')?.value.trim();
      studioLocalSignIn(typed || 'ehuang@albertschool.com');
    });

    document.getElementById('login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email')?.value.trim() || '';
      const pass = document.getElementById('login-pass')?.value.trim() || '';
      const errEl = document.getElementById('login-error');
      if (state.fbRuntime?.auth && state.fbRuntime?.authMod) {
        try {
          const { signInWithEmailAndPassword } = state.fbRuntime.authMod;
          await signInWithEmailAndPassword(state.fbRuntime.auth, email, pass);
          return;
        } catch (err) {
          if (errEl) { errEl.textContent = err.message; errEl.style.display = 'block'; }
          return;
        }
      }
      if (!email.includes('@') || pass.length < 4) {
        if (errEl) {
          errEl.textContent = 'Utilise un e-mail valide et un mot de passe (min. 4 caractères), ou clique sur Continuer avec Google / Gmail.';
          errEl.style.display = 'block';
        }
        return;
      }
      studioLocalSignIn(email);
    });

    document.getElementById('btn-logout')?.addEventListener('click', async () => {
      try {
        if (state.fbRuntime?.auth) await state.fbRuntime.authMod.signOut(state.fbRuntime.auth);
      } catch {}
      state.user = null;
      localStorage.removeItem(STORAGE.AUTH);
      applyAuthUi();
    });
  }

  /* =========================================================================
     11. INITIALIZATION
     ========================================================================= */
  initSignals();
  setupVideoImportModal();
  bindGlobalUi();
  applyAuthUi();
  renderAll();
  initFirebaseIfConfigured();
  refreshLiveData({ silent: true });
})();
