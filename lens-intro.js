/* =============================================================================
   MEDIAWAN — Intro "Transition 3D optique" (v2, fidèle à la planche)
   01 Écran de connexion · 02 Pivot 3D de l'objectif · 03 Plongée dans la lentille
   04 Projection du dashboard (ligne néon qui révèle les éléments)

   Rendu : Three.js r147 + chaîne de post-production maison (HDR, bloom,
   profondeur de champ, flou radial de vitesse, aberration chromatique,
   grain, vignettage, ACES).

   ANNULER / DÉSACTIVER :
   - Mettre LENS_INTRO_ENABLED à false ci-dessous : la connexion redevient un
     simple fondu, sans 3D (le formulaire reste le même).
   - Ou ouvrir le site avec ?intro=off dans l'URL.
   - Revenir entièrement à l'ancien site : git reset --hard avant-transition-objectif
   ============================================================================= */
(() => {
  const LENS_INTRO_ENABLED = true;
  const THREE_SRC = 'https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js';

  const params = new URLSearchParams(location.search);
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const enabled = LENS_INTRO_ENABLED && params.get('intro') !== 'off';

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sstep = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const EASE = {
    none: (u) => u,
    'sine.inOut': (u) => -(Math.cos(Math.PI * u) - 1) / 2,
    'power2.inOut': (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2),
    'power3.inOut': (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
    'power2.out': (u) => 1 - (1 - u) * (1 - u),
    'power2.in': (u) => u * u,
    'power3.out': (u) => 1 - Math.pow(1 - u, 3),
    'power3.in': (u) => u * u * u,
    'power4.in': (u) => u * u * u * u,
    // approche de l'objectif : démarre tout doucement, file, puis se pose sans à-coup (vitesse nulle à l'arrivée)
    approach: (u) => { const s = u * u * (3 - 2 * u); return Math.pow(s, 1.5); },
  };
  function kf(T, keys) {
    if (T <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const k1 = keys[i], k0 = keys[i - 1];
      if (T <= k1[0]) {
        const u = (EASE[k1[2]] || EASE['power2.inOut'])((T - k0[0]) / (k1[0] - k0[0]));
        if (Array.isArray(k0[1])) return k0[1].map((a, j) => a + (k1[1][j] - a) * u);
        return k0[1] + (k1[1] - k0[1]) * u;
      }
    }
    return keys[keys.length - 1][1];
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------------------------------------------------------------------
     Timeline (secondes "vidéo") — l'écran de connexion est figé à T = 3.9
     3.9  clic "Accéder au Radar"      4.4  la carte recule en 3D (reste visible)
     4.9  anneaux dorés                7.8  objectif de face, centré
     8.7  l'iris s'ouvre sur la pièce  9.4  plongée (power4.in) + flou radial
     11.15 traversée : verre et anneaux passent sur le mur
     11.3 projection (ligne néon)      13.6 fin
     ------------------------------------------------------------------------- */
  const T_CLICK = 3.9;
  const T_GATE_OFF = 11.15;
  const T_PROJECT = 11.3;
  const T_END = 13.6;
  const BORE = 0.66; // rayon de l'ouverture (le trou vers le Signal Wall)

  let scene3d = null;
  let threeLoading = null;
  let rafId = 0;
  let running = false;
  let mode = 'idle'; // idle | ambient | transition
  let tStart = 0, tTrans = 0, lastNow = 0;
  let Tcur = 3.9, sceneT = 0; // temps de la timeline et temps de la scène, intégrés image par image (rampe de vitesse)
  /* Rampe de vitesse (« speed ramp ») : un seul mouvement direct du clic au cercle noir (l'iris ouvert) —
     départ lent, un peu plus rapide au milieu, puis on ralentit en arrivant sur le cercle ; ensuite on reprend
     de la vitesse dans la plongée jusqu'au site, et retour à la vitesse normale pour la projection (animations
     CSS en temps réel). Tout ralentit ensemble : timeline ET mouvements ambiants. */
  function speedAt(T) {
    return kf(T, [[3.9, 1.05], [6.6, 1.55, 'sine.inOut'], [9.1, 0.75, 'sine.inOut'], [9.25, 0.75], [10.15, 1.8, 'power2.in'], [10.65, 1.8], [11.05, 1, 'power2.out']]);
  }
  const dbg = { scale: 1, freeze: null, fullTx: false }; // réglage manuel depuis la console (MWLensIntro._dbg)
  let onDoneCb = null;
  let projected = false;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  function loadThree() {
    if (window.THREE) return Promise.resolve(true);
    if (threeLoading) return threeLoading;
    threeLoading = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = THREE_SRC; s.async = true;
      s.onload = () => resolve(!!window.THREE);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
    return threeLoading;
  }
  function webglOk() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
    catch { return false; }
  }

  /* =========================================================================
     POST-PRODUCTION : HDR → bloom (mips) + flou DOF → composition finale
     ========================================================================= */
  function makePost(THREE, renderer) {
    const gl2 = renderer.capabilities.isWebGL2;
    const hdr = gl2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const mkRT = (depth, samples) => {
      const r = new THREE.WebGLRenderTarget(4, 4, {
        type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        depthBuffer: !!depth, stencilBuffer: false, samples: gl2 ? (samples || 0) : 0,
      });
      r.texture.generateMipmaps = false;
      return r;
    };
    let main = mkRT(true, 4);
    let dofOn = true;
    const D1 = mkRT(), D2 = mkRT(), D3 = mkRT(), DOF = mkRT();
    const B = [mkRT(), mkRT(), mkRT(), mkRT(), mkRT(), mkRT()];
    const U = [mkRT(), mkRT(), mkRT(), mkRT(), mkRT()];

    const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fsScene = new THREE.Scene();
    const fsMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    fsMesh.frustumCulled = false; fsScene.add(fsMesh);
    const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
    const mk = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

    const down = mk(`
      uniform sampler2D tSrc;uniform vec2 uTexel;uniform float uThresh,uThreshold,uKnee;varying vec2 vUv;
      vec3 s(vec2 o){return texture2D(tSrc,vUv+o*uTexel).rgb;}
      void main(){
        vec3 c=s(vec2(0.))*0.125+(s(vec2(-2.,2.))+s(vec2(2.,2.))+s(vec2(-2.,-2.))+s(vec2(2.,-2.)))*0.03125
          +(s(vec2(0.,2.))+s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.)))*0.0625
          +(s(vec2(-1.,1.))+s(vec2(1.,1.))+s(vec2(-1.,-1.))+s(vec2(1.,-1.)))*0.125;
        if(uThresh>0.5){float br=max(c.r,max(c.g,c.b));float sf=clamp(br-uThreshold+uKnee,0.,2.*uKnee);sf=sf*sf/(4.*uKnee+1e-4);
          c*=max(sf,br-uThreshold)/max(br,1e-4);}
        gl_FragColor=vec4(min(c,vec3(60.)),1.);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 0 }, uThreshold: { value: hdr ? 1.0 : 0.72 }, uKnee: { value: 0.55 } });

    const up = mk(`
      uniform sampler2D tSrc,tBase;uniform vec2 uTexel;uniform float uRadius,uBase;varying vec2 vUv;
      vec3 s(vec2 o){return texture2D(tSrc,vUv+o*uTexel*uRadius).rgb;}
      void main(){
        vec3 c=s(vec2(0.))*4.+(s(vec2(-1.,0.))+s(vec2(1.,0.))+s(vec2(0.,-1.))+s(vec2(0.,1.)))*2.
          +s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.));
        c/=16.;
        if(uBase>0.5)c+=texture2D(tBase,vUv).rgb;
        gl_FragColor=vec4(c,1.);
      }`, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1 }, uBase: { value: 0 } });

    const fin = mk(`
      uniform sampler2D tScene,tBlur,tBloom;uniform vec2 uRes,uFocus;
      uniform float uTime,uBloom,uExposure,uZoom,uCA,uGrain,uVig,uFocusR,uDof,uLift;
      varying vec2 vUv;
      vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.);}
      vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-0.055,step(vec3(0.0031308),c));}
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){
        vec2 uv=vUv;vec2 d=uv-0.5;
        vec3 col;
        if(uZoom>0.002){
          vec3 acc=vec3(0.);float ws=0.;
          float ca=uCA*(0.4+dot(d,d)*5.);
          for(int i=0;i<TAPS;i++){float t=float(i)/float(TAPS-1);float sc=1.-uZoom*0.22*t*(0.35+length(d)*1.6);float w=1.-t*0.55;
            vec2 p=0.5+d*sc;
            acc+=vec3(texture2D(tScene,p-d*ca).r,texture2D(tScene,p).g,texture2D(tScene,p+d*ca).b)*w;ws+=w;}
          col=acc/ws;
        } else {
          float ca=uCA*(0.4+dot(d,d)*5.);
          col=vec3(texture2D(tScene,uv-d*ca).r,texture2D(tScene,uv).g,texture2D(tScene,uv+d*ca).b);
        }
        vec2 asp=vec2(uRes.x/uRes.y,1.);
        float coc=smoothstep(uFocusR,uFocusR*2.3,length((uv-uFocus)*asp))*uDof;
        col=mix(col,texture2D(tBlur,uv).rgb,coc);
        col+=texture2D(tBloom,uv).rgb*uBloom;
        col=col*uExposure+uLift*vec3(0.010,0.006,0.003);
        col=aces(col*vec3(1.03,1.,0.95));
        float v=smoothstep(1.05,0.2,length(d*vec2(1.,0.9))*1.25);
        col*=mix(1.-uVig,1.,v);
        col=srgb(col);
        col+=(h(uv*uRes+fract(uTime*7.3)*91.7)-0.5)*uGrain;
        gl_FragColor=vec4(col,1.);
      }`, {
      tScene: { value: null }, tBlur: { value: null }, tBloom: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) }, uFocus: { value: new THREE.Vector2(0.5, 0.5) },
      uTime: { value: 0 }, uBloom: { value: 0.16 }, uExposure: { value: 1 }, uZoom: { value: 0 }, uCA: { value: 0.0015 },
      uGrain: { value: 0.018 }, uVig: { value: 0.5 }, uFocusR: { value: 0.3 }, uDof: { value: 0.8 }, uLift: { value: 1 },
    });
    fin.defines = { TAPS: 10 };

    const size = { w: 4, h: 4 };
    function setSize(w, h) {
      size.w = w; size.h = h;
      const hw = (k) => Math.max(1, Math.round(w / k)), hh = (k) => Math.max(1, Math.round(h / k));
      main.setSize(w, h);
      D1.setSize(hw(2), hh(2)); D2.setSize(hw(4), hh(4)); D3.setSize(hw(8), hh(8)); DOF.setSize(hw(4), hh(4));
      [2, 4, 8, 16, 32, 64].forEach((k, i) => B[i].setSize(hw(k), hh(k)));
      [2, 4, 8, 16, 32].forEach((k, i) => U[i].setSize(hw(k), hh(k)));
      fin.uniforms.uRes.value.set(w, h);
    }
    function pass(mat, target) { fsMesh.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }
    function downTo(src, dst, thresh) {
      down.uniforms.tSrc.value = src.texture;
      down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      down.uniforms.uThresh.value = thresh ? 1 : 0;
      pass(down, dst);
    }
    function upTo(src, base, dst) {
      up.uniforms.tSrc.value = src.texture;
      up.uniforms.tBase.value = base ? base.texture : null;
      up.uniforms.uBase.value = base ? 1 : 0;
      up.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      pass(up, dst);
    }
    function render(scene, camera) {
      renderer.setRenderTarget(main);
      renderer.clear();
      renderer.render(scene, camera);
      if (dofOn) { downTo(main, D1); downTo(D1, D2); downTo(D2, D3); upTo(D3, null, DOF); }
      downTo(main, B[0], true);
      for (let i = 1; i < B.length; i++) downTo(B[i - 1], B[i]);
      upTo(B[5], B[4], U[4]);
      for (let i = 3; i >= 0; i--) upTo(U[i + 1], B[i], U[i]);
      fin.uniforms.tScene.value = main.texture;
      fin.uniforms.tBlur.value = DOF.texture;
      fin.uniforms.tBloom.value = U[0].texture;
      pass(fin, null);
    }
    // Plan 04 : la surimpression est composée par le navigateur AU-DESSUS du mur. On la rend dans le RT
    // multi-échantillonné (bords nets), puis on écrit une couleur prémultipliée valide avec alpha = luminosité :
    // en s'effaçant, couleur et alpha tendent ensemble vers 0 → fondu doux, jamais de silhouette noire,
    // et jamais de pixel « couleur sans alpha » que certains navigateurs jettent.
    const ovComp = mk(`uniform sampler2D tSrc;varying vec2 vUv;
      vec3 srgb(vec3 c){c=clamp(c,0.,1.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-0.055,step(0.0031308,c));}
      void main(){vec3 c=srgb(texture2D(tSrc,vUv).rgb);float a=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c,a);}`, { tSrc: { value: null } });
    ovComp.blending = THREE.NoBlending;
    function renderOver(scene, camera) {
      renderer.setRenderTarget(main);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      ovComp.uniforms.tSrc.value = main.texture;
      pass(ovComp, null);
    }
    // réglages par niveau de qualité
    function setSamples(n) {
      if (!gl2 || main.samples === n) return;
      main.dispose(); main = mkRT(true, n); main.setSize(size.w, size.h);
    }
    function setDof(on) { dofOn = on; }
    function setTaps(n) { if (fin.defines.TAPS !== n) { fin.defines.TAPS = n; fin.needsUpdate = true; } }
    return { setSize, render, renderOver, setSamples, setDof, setTaps, u: fin.uniforms, hdr };
  }

  /* =========================================================================
     SCÈNE
     ========================================================================= */
  function buildScene() {
    const THREE = window.THREE;
    const canvas = $('lens-gl');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance', stencil: false });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.NoToneMapping; // ACES appliqué dans la composition finale
    renderer.setClearColor(0x000000, 0);
    // r147 : la passe de transmission (verre) est rendue à la taille du canvas, mipmaps compris.
    // À mi-résolution la réfraction est identique à l'œil (elle est floue par nature) et coûte 4× moins.
    {
      const dbs = renderer.getDrawingBufferSize.bind(renderer);
      renderer.getDrawingBufferSize = (t) => (dbg.fullTx ? dbs(t) : dbs(t).multiplyScalar(0.5).floor().max(new THREE.Vector2(1, 1)));
    }
    const post = makePost(THREE, renderer);
    const rng = mulberry32(2024);

    const scene = new THREE.Scene();
    // fond (photo) : noir légèrement froid (ardoise), halos ambrés aux sources des faisceaux en haut à gauche et à droite
    {
      const c = document.createElement('canvas'); c.width = 2048; c.height = 1152;
      const g = c.getContext('2d');
      g.scale(2, 2);
      g.fillStyle = '#030405'; g.fillRect(0, 0, 1024, 576);
      const blob = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 576); };
      blob(470, 330, 560, 'rgba(16,21,25,0.75)');
      blob(110, 520, 380, 'rgba(13,18,22,0.6)');
      blob(930, 520, 320, 'rgba(14,18,21,0.5)');
      blob(40, 0, 520, 'rgba(140,92,42,0.5)');
      blob(1000, 40, 400, 'rgba(118,82,42,0.34)');
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
      scene.background = t;
    }

    const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 120);

    // environnement : boîtes à lumière chaudes (reflets du verre et du chrome)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x020101);
    const strip = (w, h, col, pos) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
      m.position.set(pos[0], pos[1], pos[2]); m.lookAt(0, 0, 0); envScene.add(m);
    };
    strip(10, 4.5, new THREE.Color(7, 4.4, 2.0), [-6, 7, 5]);
    strip(1.2, 10, new THREE.Color(4.0, 2.5, 1.2), [8, 1, 4]);
    strip(10, 0.8, new THREE.Color(0.5, 0.56, 0.75), [0, 4, -8]);
    strip(3.5, 3.5, new THREE.Color(1.8, 1.0, 0.45), [4, -5, 6]);
    strip(0.7, 7, new THREE.Color(2.6, 1.7, 0.9), [-8, -1, -2]);
    strip(6, 0.5, new THREE.Color(3.0, 2.0, 1.1), [0, -6, 2]);
    const envTex = pmrem.fromScene(envScene, 0.025).texture;
    scene.environment = envTex;

    const key = new THREE.DirectionalLight(0xffcf98, 2.4); key.position.set(-5, 6, 6); scene.add(key);
    const fill = new THREE.DirectionalLight(0x8a96b8, 0.25); fill.position.set(6, -2, 3); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffae6a, 2.0); rim.position.set(4, 3, -6); scene.add(rim);
    scene.add(new THREE.AmbientLight(0xffe0c0, 0.05));
    const glint = new THREE.PointLight(0xffd7a0, 3.2, 7, 2); scene.add(glint);

    // textures utilitaires
    const glowTex = (stops) => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      stops.forEach((s) => gr.addColorStop(s[0], s[1]));
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
    };
    const texGlow = glowTex([[0, 'rgba(255,244,220,1)'], [0.1, 'rgba(255,210,140,0.9)'], [0.38, 'rgba(255,160,70,0.3)'], [1, 'rgba(255,120,40,0)']]);
    const texDot = glowTex([[0, 'rgba(255,244,225,1)'], [0.28, 'rgba(255,214,160,0.6)'], [1, 'rgba(255,180,100,0)']]);

    // matériaux
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd9d0c4, metalness: 1, roughness: 0.16, envMapIntensity: 1.35 });
    const darkChrome = new THREE.MeshStandardMaterial({ color: 0x5c534b, metalness: 1, roughness: 0.24, envMapIntensity: 1.2 });
    const blackMetal = new THREE.MeshStandardMaterial({ color: 0x0f0c0a, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe9b86a, metalness: 1, roughness: 0.2, emissive: 0x6a3e12, emissiveIntensity: 0.6, envMapIntensity: 1.3 });
    // verre : vraie transmission (réfraction) en qualité haute ; verre "léger" (transparence + reflets) sinon.
    // fakeOp = opacité du verre léger, réglée par pièce pour garder le même rendu à l'œil.
    const glassMats = [];
    const glass = (o) => {
      const { fakeOp = 0.3, fakeGlow = 0.3, fakeTint = [0.07, 0.04, 0.016], fakeDepth = false, fakeEnv = 0.55, fakeCoat = null, ...rest } = o || {};
      const m = new THREE.MeshPhysicalMaterial(Object.assign({
        color: 0xffffff, metalness: 0, roughness: 0.035, transmission: 1, thickness: 0.35, ior: 1.5,
        envMapIntensity: 1.8, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 1,
        attenuationColor: new THREE.Color(0xffc68a), attenuationDistance: 2.2,
      }, rest));
      m.userData.irid = m.iridescence; m.userData.fakeOp = fakeOp; m.userData.fakeGlow = fakeGlow; m.userData.fakeTint = fakeTint; m.userData.fakeDepth = fakeDepth; m.userData.color = m.color.clone();
      m.userData.fakeEnv = fakeEnv; m.userData.coat = m.clearcoat; m.userData.fakeCoat = fakeCoat == null ? m.clearcoat : fakeCoat;
      glassMats.push(m);
      return m;
    };
    const fresnel = (color, power, intensity, base) => new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uPow: { value: power }, uInt: { value: intensity }, uBase: { value: base || 0 }, uOp: { value: 1 } },
      vertexShader: 'varying vec3 vN;varying vec3 vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'uniform vec3 uColor;uniform float uPow,uInt,uBase,uOp;varying vec3 vN;varying vec3 vV;void main(){float d=abs(dot(normalize(vN),normalize(vV)));float f=pow(clamp(1.-d,0.,1.),uPow);gl_FragColor=vec4(uColor*(uBase+f*uInt)*uOp,1.);}',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const spriteMat = (map, extra) => new THREE.SpriteMaterial(Object.assign({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }, extra || {}));

    /* ---------------- OBJECTIF (axe z, lentille frontale en z = 0) ---------------- */
    const lens = new THREE.Group(); scene.add(lens);
    const body = new THREE.Group(); lens.add(body);
    const lathe = (profile, mat, seg) => {
      const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), seg || 180);
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, mat); body.add(m); return m;
    };
    const tube = (r, z0, z1, mat, segs, side) => {
      const g = new THREE.CylinderGeometry(r, r, z1 - z0, segs || 128, 1, true);
      g.rotateX(Math.PI / 2);
      if (side) mat.side = side;
      const m = new THREE.Mesh(g, mat); m.position.z = (z0 + z1) / 2; body.add(m); return m;
    };
    const ring = (r, t, z, mat, arc) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 20, 220, arc || Math.PI * 2), mat);
      m.position.z = z; return m;
    };
    const ridged = (r0, z0, z1, depth, count, mat) => {
      const g = new THREE.CylinderGeometry(r0, r0, z1 - z0, 660, 1, true);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const s = Math.sin(Math.atan2(z, x) * count);
        const k = r0 + depth * (s > 0 ? Math.min(1, s * 3) : Math.max(-1, s * 3)) * 0.5;
        const l = Math.hypot(x, z); p.setX(i, (x / l) * k); p.setZ(i, (z / l) * k);
      }
      g.computeVertexNormals(); g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, mat); m.position.z = (z0 + z1) / 2; body.add(m); return m;
    };

    /* Fût entièrement en verre fumé, d'après la référence : une pile d'anneaux de verre épais aux arêtes
       arrondies et brillantes, des gradins de verre en entonnoir vers le cœur, une bague moletée dorée. */
    // profil d'anneau à coins arrondis (r intérieur → extérieur, z avant → arrière)
    const ringProfile = (Ri, Ro, z0, z1, c, n = 5) => {
      const pts = [];
      const arc = (cx, cz, a0, a1) => { for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; pts.push([cx + Math.cos(a) * c, cz + Math.sin(a) * c]); } };
      arc(Ri + c, z0 - c, Math.PI, Math.PI / 2);
      arc(Ro - c, z0 - c, Math.PI / 2, 0);
      arc(Ro - c, z1 + c, 0, -Math.PI / 2);
      arc(Ri + c, z1 + c, -Math.PI / 2, -Math.PI);
      pts.push(pts[0].slice());
      return pts;
    };
    const smoke = glass({
      // verre noir fumé (photo) : anneaux épais presque noirs, seules les arêtes polies et les reflets chauds ressortent
      fakeOp: 0.82, fakeGlow: 0.0, fakeTint: [0.012, 0.011, 0.01], fakeDepth: true, fakeEnv: 0.25, fakeCoat: 0.25, thickness: 0.32, roughness: 0.04, envMapIntensity: 0.7, color: 0x3a3631,
      attenuationColor: new THREE.Color(0x0e0d0c), attenuationDistance: 0.18,
    });
    const rimMat = fresnel(0xffe2b8, 5.5, 0.3, 0.0); // arêtes polies : un liseré fin, sinon l'objectif paraît blanc
    const glassRing = (Ri, Ro, z0, z1, c) => {
      const prof = ringProfile(Ri, Ro, z0, z1, c);
      lathe(prof, smoke, 160);
      const rim = lathe(prof, rimMat, 160); rim.renderOrder = 3;
    };
    // gradins frontaux (entonnoir de verre vers l'alésage)
    glassRing(1.0, 1.25, 0.05, -0.3, 0.07);
    glassRing(0.87, 1.0, -0.04, -0.24, 0.05);
    glassRing(0.76, 0.87, -0.12, -0.32, 0.045);
    glassRing(BORE, 0.76, -0.2, -0.4, 0.04);
    // pile d'anneaux du fût (rayons légèrement alternés : chaque arête se détache)
    [[0.98, 1.2, -0.68, -0.98], [0.97, 1.23, -1.02, -1.34], [0.96, 1.17, -1.38, -1.68],
      [0.94, 1.2, -1.72, -2.02], [0.92, 1.13, -2.06, -2.34], [0.9, 1.08, -2.38, -2.62]]
      .forEach((d) => glassRing(d[0], d[1], d[2], d[3], 0.055));
    // bague moletée noire (photo) entre l'avant et le fût : les crans accrochent juste un peu de lumière
    const knurlMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, metalness: 0.9, roughness: 0.34, envMapIntensity: 1.0 });
    ridged(1.19, -0.33, -0.64, 0.035, 150, knurlMat);
    body.add(ring(1.2, 0.012, -0.33, darkChrome));
    body.add(ring(1.2, 0.012, -0.645, darkChrome));
    // cœur noir du fût (corps de l'appareil noir, photo) + quelques reflets internes
    tube(0.89, -0.3, -2.62, blackMetal.clone(), 128);
    [-0.98, -1.7, -2.36].forEach((z) => body.add(ring(0.93, 0.01, z, darkChrome)));
    // monture arrière sombre
    lathe([[0.88, -2.64], [0.95, -2.68], [0.95, -2.86], [0.86, -2.9], [0.66, -2.9]], darkChrome);
    // alésage noir + chicanes concentriques (vue "dans le fût" du plan 03)
    tube(BORE, -0.36, -2.7, blackMetal.clone(), 96, THREE.BackSide);
    [-0.42, -0.7, -1.0, -1.32, -1.66, -2.0].forEach((z, i) => body.add(ring(BORE - 0.02 - i * 0.012, 0.012, z, i % 2 ? darkChrome : chrome)));
    // éléments optiques internes (faux verre lumineux)
    [-0.62, -1.05, -1.5, -1.95].forEach((z, i) => {
      const r = BORE - 0.06 - i * 0.03;
      const g = new THREE.SphereGeometry(1.0, 72, 18, 0, Math.PI * 2, 0, Math.asin(r));
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, fresnel(0xffb060, 2.0, 0.6 - i * 0.1));
      m.position.z = z - Math.cos(Math.asin(r)); body.add(m);
    });
    // lentille frontale bombée, traitement irisé
    const capR = 1.45, capA = Math.asin(0.71 / capR);
    const capGeo = new THREE.SphereGeometry(capR, 120, 28, 0, Math.PI * 2, 0, capA);
    capGeo.rotateX(Math.PI / 2);
    // lentille frontale presque invisible (photo : on voit les anneaux internes et le cœur, pas un dôme laiteux)
    const front = new THREE.Mesh(capGeo, glass({ fakeOp: 0.06, fakeGlow: 0.3, fakeTint: [0.1, 0.05, 0.015], thickness: 0.08, iridescence: 0.04, iridescenceIOR: 1.5, roughness: 0.015, envMapIntensity: 1.0, attenuationColor: new THREE.Color(0xffb060), attenuationDistance: 3 }));
    front.position.z = -0.12 - capR; lens.add(front);
    const frontFres = new THREE.Mesh(capGeo, fresnel(0xffc27a, 2.8, 0.32)); frontFres.position.copy(front.position); lens.add(frontFres);
    // iris à 9 lamelles
    const blades = [];
    {
      const sh = new THREE.Shape();
      sh.moveTo(0, -0.05); sh.quadraticCurveTo(-0.45, -0.22, -0.98, -0.1); sh.lineTo(-0.98, 0.16);
      sh.quadraticCurveTo(-0.45, 0.16, 0, 0.22); sh.lineTo(0, -0.05);
      const bg = new THREE.ShapeGeometry(sh, 16);
      const bm = new THREE.MeshStandardMaterial({ color: 0x14110e, metalness: 0.8, roughness: 0.36, side: THREE.DoubleSide, envMapIntensity: 1.2 });
      const irisG = new THREE.Group(); irisG.position.z = -0.3; irisG.scale.setScalar(BORE / 0.745); body.add(irisG);
      irisG.visible = false; // pas de lamelles visibles sur les photos de référence : alésage dégagé jusqu'au cœur
      for (let i = 0; i < 9; i++) {
        const phi = (i / 9) * Math.PI * 2;
        const piv = new THREE.Group(); piv.position.set(Math.cos(phi) * 0.74, Math.sin(phi) * 0.74, i * 0.0025); piv.rotation.z = phi;
        const b = new THREE.Mesh(bg, bm); piv.add(b); irisG.add(piv); blades.push(b);
      }
    }
    // cœur lumineux (opaque : visible réfracté au travers du verre)
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.7, 1.0) });
    const coreDisc = new THREE.Mesh(new THREE.CircleGeometry(0.34, 64), coreMat); coreDisc.position.z = -1.7; body.add(coreDisc);
    // halos du cœur : dessinés par-dessus la lentille frontale (sinon masqués par le verre)
    const core1 = new THREE.Sprite(spriteMat(texGlow, { color: new THREE.Color(1.55, 0.66, 0.15), depthTest: false })); core1.position.z = -0.95; core1.renderOrder = 8; lens.add(core1);
    const core2 = new THREE.Sprite(spriteMat(texGlow, { color: new THREE.Color(1.9, 1.18, 0.46), depthTest: false })); core2.position.z = -0.6; core2.scale.set(0.55, 0.55, 1); core2.renderOrder = 9; lens.add(core2);
    const coreLight = new THREE.PointLight(0xff9a40, 1.4, 4.5, 2); coreLight.position.z = -0.4; lens.add(coreLight);

    /* ---------------- ANNEAUX DORÉS (plan 02) ---------------- */
    const ringsG = new THREE.Group(); ringsG.position.z = 0.08; lens.add(ringsG);
    const ringMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
    // grand anneau doré lumineux juste autour de l'objectif (référence), puis anneaux fins concentriques
    const frontRing = ring(1.42, 0.011, 0, ringMat(new THREE.Color(3.2, 1.85, 0.6))); ringsG.add(frontRing);
    const orbit = [];
    [[1.62, 0.005, Math.PI * 2, 0.3], [1.86, 0.004, 4.6, -0.2], [2.15, 0.006, Math.PI * 2, 0.14], [2.55, 0.004, 3.4, -0.1], [3.0, 0.005, Math.PI * 2, 0.07]]
      .forEach((d, i) => { const m = ring(d[0], d[1], 0, ringMat(new THREE.Color(2.3, 1.3, 0.42)), d[2]); ringsG.add(m); orbit.push({ m, r: d[0], speed: d[3], delay: i * 0.16, arc: d[2] }); });
    // reflets spéculaires des anneaux : comme un vrai reflet, ils restent face à la lumière (haut-gauche) au lieu de
    // tourner avec l'anneau ; un trait de lumière fin allongé le long de l'anneau, plus un reflet faible à l'opposé.
    // Ils s'éteignent quand l'ouverture d'un anneau incomplet passe devant.
    const sparkles = [];
    [[-1, 2.3, 1.0], [-1, -0.85, 0.3], [0, 2.42, 0.75], [1, 2.25, 0.6], [2, 2.38, 0.7], [2, -0.8, 0.22], [3, 2.3, 0.45], [4, 2.36, 0.4]]
      .forEach(([ringI, ang, k]) => {
        const s = new THREE.Sprite(spriteMat(texDot, { opacity: 0, color: new THREE.Color(2.6, 2.0, 1.35), rotation: ang + Math.PI / 2 }));
        s.scale.set(0.36 * (ringI < 0 ? 1.3 : 1), 0.045, 1);
        ringsG.add(s); sparkles.push({ s, ring: ringI, ang, k });
      });

    /* ---------------- PELLICULES ---------------- */
    function filmTexture(seed) {
      const r = mulberry32(seed);
      const W = 2048, H = 256;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      // pellicule 35 mm noire et brillante (référence) : support noir, vues gris fumé translucides, perforations
      const base = x.createLinearGradient(0, 0, 0, H);
      base.addColorStop(0, 'rgba(12,11,10,0.98)'); base.addColorStop(0.5, 'rgba(5,5,5,0.97)'); base.addColorStop(1, 'rgba(12,11,10,0.98)');
      x.fillStyle = base; x.fillRect(0, 0, W, H);
      x.fillStyle = 'rgba(255,238,215,0.1)'; x.fillRect(0, 2, W, 2); x.fillRect(0, H - 4, W, 2);
      for (let f = 0; f < 8; f++) {
        const fx = f * 256 + 16, fy = 60, fw = 224, fh = 136;
        x.clearRect(fx, fy, fw, fh);
        const v = 40 + r() * 22;
        const g = x.createLinearGradient(fx, fy, fx + fw * 0.5, fy + fh);
        g.addColorStop(0, `rgba(${v + 8 | 0},${v + 4 | 0},${v | 0},0.5)`);
        g.addColorStop(1, `rgba(${v * 0.45 | 0},${v * 0.42 | 0},${v * 0.4 | 0},0.66)`);
        x.fillStyle = g; x.fillRect(fx, fy, fw, fh);
        // image latente très désaturée
        for (let b = 0; b < 3; b++) {
          const bx = fx + r() * fw, by = fy + r() * fh, br = 18 + r() * 52;
          const gg = x.createRadialGradient(bx, by, 0, bx, by, br);
          gg.addColorStop(0, `rgba(${170 + r() * 30 | 0},${158 + r() * 26 | 0},${140 + r() * 20 | 0},${0.1 + r() * 0.16})`); gg.addColorStop(1, 'rgba(150,140,128,0)');
          x.fillStyle = gg; x.fillRect(fx, fy, fw, fh);
        }
        x.fillStyle = `rgba(6,6,6,${0.2 + r() * 0.25})`;
        const hy = fy + fh * (0.55 + r() * 0.2); x.fillRect(fx, hy, fw, fy + fh - hy);
        x.strokeStyle = 'rgba(255,240,222,0.12)'; x.lineWidth = 2; x.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
        x.fillStyle = 'rgba(214,202,186,0.2)'; x.font = 'bold 11px monospace'; x.fillText(`MEDIAWAN  ${5200 + f * 7 + (seed % 9)}`, fx + 6, 54);
      }
      x.globalCompositeOperation = 'destination-out';
      x.fillStyle = '#000';
      for (let i = 0; i < 64; i++) for (const y of [14, H - 38]) { x.beginPath(); if (x.roundRect) x.roundRect(i * 32 + 8, y, 16, 24, 4); else x.rect(i * 32 + 8, y, 16, 24); x.fill(); }
      x.globalCompositeOperation = 'source-over';
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return t;
    }
    function makeRibbon(N, width, path, rep, seed) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array((N + 1) * 6), uv = new Float32Array((N + 1) * 4), idx = [];
      for (let i = 0; i <= N; i++) {
        uv[i * 4] = (i / N) * rep; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = (i / N) * rep; uv[i * 4 + 3] = 1;
        if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const tex = filmTexture(seed);
      const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
        map: tex, transparent: true, alphaTest: 0.04, roughness: 0.2, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.04,
        envMapIntensity: 1.7, side: THREE.DoubleSide, emissive: new THREE.Color(1, 0.8, 0.6), emissiveMap: tex, emissiveIntensity: 0.03,
      }));
      const P = new THREE.Vector3(), P2 = new THREE.Vector3(), Tn = new THREE.Vector3(), Sd = new THREE.Vector3(), ref = new THREE.Vector3();
      return {
        mesh,
        update(t) {
          for (let i = 0; i <= N; i++) {
            const s = i / N;
            path(s, t, P, ref); path(s + 0.002, t, P2, null);
            Tn.subVectors(P2, P).normalize();
            Sd.copy(ref).addScaledVector(Tn, -ref.dot(Tn)).normalize().multiplyScalar(width / 2);
            pos[i * 6] = P.x + Sd.x; pos[i * 6 + 1] = P.y + Sd.y; pos[i * 6 + 2] = P.z + Sd.z;
            pos[i * 6 + 3] = P.x - Sd.x; pos[i * 6 + 4] = P.y - Sd.y; pos[i * 6 + 5] = P.z - Sd.z;
          }
          geo.attributes.position.needsUpdate = true;
          geo.computeVertexNormals(); geo.computeBoundingSphere();
          tex.offset.x = -t * 0.05;
        },
      };
    }
    const helix = (a0, turns, rA, rB, zA, zB, wob, twist, tw0) => (s, t, out, ref) => {
      const a = a0 + s * turns * Math.PI * 2 + t * 0.045;
      const r = rA + (rB - rA) * s + wob * Math.sin(s * 7 + t * 0.55);
      const z = zA + (zB - zA) * s + wob * 0.8 * Math.sin(s * 5.3 + t * 0.4 + 1.3);
      out.set(Math.cos(a) * r, Math.sin(a) * r, z);
      if (ref) { const tw = tw0 + s * twist + Math.sin(t * 0.28 + s * 3) * 0.25; ref.set(Math.cos(a) * Math.sin(tw), Math.sin(a) * Math.sin(tw), Math.cos(tw)); }
    };
    const ribbonsG = new THREE.Group(); lens.add(ribbonsG);
    const ribbons = [
      makeRibbon(440, 0.46, helix(-2.3, 0.95, 1.7, 2.0, -3.1, 1.0, 0.2, 2.2, 0.3), 9, 11),
      makeRibbon(440, 0.4, helix(1.1, 0.8, 2.8, 1.6, -4.5, -0.7, 0.24, 3.0, 1.1), 8, 23),
      makeRibbon(380, 0.5, helix(3.7, 0.5, 2.1, 3.7, 0.7, 3.1, 0.22, -2.4, 0.6), 6, 37), // premier plan (flou)
    ];
    ribbons.forEach((r) => ribbonsG.add(r.mesh));

    /* ---------------- BLOCS DE VERRE (lumière piégée) ---------------- */
    const roundedBox = (sx, sy, sz, r, seg) => {
      const g = new THREE.BoxGeometry(sx, sy, sz, seg, seg, seg);
      const p = g.attributes.position, n = g.attributes.normal;
      const v = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
      const hx = sx / 2 - r, hy = sy / 2 - r, hz = sz / 2 - r;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        c.set(clamp(v.x, -hx, hx), clamp(v.y, -hy, hy), clamp(v.z, -hz, hz));
        d.subVectors(v, c);
        if (d.lengthSq() > 1e-10) { d.normalize(); v.copy(c).addScaledVector(d, r); p.setXYZ(i, v.x, v.y, v.z); n.setXYZ(i, d.x, d.y, d.z); }
      }
      return g;
    };
    // lueur dorée piégée dans l'acrylique : dégradé vertical (chaud en bas) + bords lumineux, sans rectangle opaque
    const innerGlow = (hx, hy, col, k) => new THREE.ShaderMaterial({
      uniforms: { uHalf: { value: new THREE.Vector2(hx, hy) }, uColor: { value: col }, uK: { value: k }, uOp: { value: 1 } },
      vertexShader: 'uniform vec2 uHalf;varying vec2 vP;varying vec3 vN;varying vec3 vV;void main(){vP=position.xy/uHalf;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'uniform vec3 uColor;uniform float uK,uOp;varying vec2 vP;varying vec3 vN;varying vec3 vV;void main(){float bottom=pow(clamp(0.5-0.5*vP.y,0.,1.),3.2);float edge=pow(clamp(max(abs(vP.x),abs(vP.y)),0.,1.),8.);float d=abs(dot(normalize(vN),normalize(vV)));float g=(0.03+1.1*bottom+0.45*edge)*(0.4+0.6*d);vec3 c=mix(uColor*vec3(1.,1.12,1.3),uColor,bottom);gl_FragColor=vec4(c*g*uK*uOp,1.);}',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const slabGlass = glass({ fakeOp: 0.26, fakeGlow: 0.08, fakeTint: [0.05, 0.04, 0.03], thickness: 0.7, attenuationColor: new THREE.Color(0xffb870), attenuationDistance: 1.4, roughness: 0.035, envMapIntensity: 1.0 });
    const cubesG = new THREE.Group(); scene.add(cubesG);
    const cubes = [];
    // [x, y, z au repos (écran de connexion, photo 2), x, y, z pendant le pivot/la plongée, largeur, phase]
    // deux blocs visibles à la connexion (haut-droite de l'objectif, grand bloc bas-gauche) + deux hors champ qui frôlent la caméra en plongée
    [[-0.86, 1.03, -2.5, 1.6, 0.95, 0.9, 0.72, 1.7], [-2.56, -0.98, 3.0, -1.55, -1.25, 1.9, 0.95, 0.4],
      [-3.6, 0.9, 4.0, -0.85, 0.72, 4.7, 0.36, 0.9], [3.2, -2.2, 3.5, 0.95, -0.62, 3.3, 0.42, 2.2]]
      .forEach((d) => {
        const g = new THREE.Group();
        const s = d[6];
        const geo = roundedBox(s, s * 1.22, s * 0.46, s * 0.08, 5);
        const outer = new THREE.Mesh(geo, slabGlass);
        const core = new THREE.Mesh(roundedBox(s * 0.88, s * 1.1, s * 0.36, s * 0.06, 3), innerGlow(s * 0.44, s * 0.55, new THREE.Color(1.6, 0.7, 0.18), 0.7));
        // dans la liste opaque (mais additif, sans écriture de profondeur) : la lueur est capturée par la passe
        // de transmission et vue À TRAVERS le verre, au lieu d'être masquée par sa profondeur
        core.material.transparent = false;
        const edge = new THREE.Mesh(geo, fresnel(0xffd09a, 3.4, 1.15, 0.006)); edge.renderOrder = 4;
        const glow = new THREE.Sprite(spriteMat(texGlow, { opacity: 0.045, color: new THREE.Color(1.2, 0.8, 0.45) })); glow.scale.set(s * 1.3, s * 1.3, 1);
        g.add(core, outer, edge, glow);
        cubesG.add(g);
        cubes.push({ g, rest: new THREE.Vector3(d[0], d[1], d[2]), end: new THREE.Vector3(d[3], d[4], d[5]), base: new THREE.Vector3(), ph: d[7] });
      });

    /* ---------------- FAISCEAUX DE LUMIÈRE + POUSSIÈRE ---------------- */
    const beamMat = (op, col) => new THREE.ShaderMaterial({
      uniforms: { uOp: { value: op }, uK: { value: 1 }, uTime: { value: 0 }, uColor: { value: col || new THREE.Color(1.0, 0.7, 0.4) } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float uOp,uK,uTime;uniform vec3 uColor;varying vec2 vUv;
        float n(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(n(i),n(i+vec2(1,0)),f.x),mix(n(i+vec2(0,1)),n(i+vec2(1,1)),f.x),f.y);}
        void main(){float a=vUv.y*2.-1.;float soft=exp(-a*a*3.2);float along=smoothstep(0.,0.12,vUv.x)*(1.-smoothstep(0.3,1.,vUv.x));
          float st=0.7+0.3*vn(vec2(vUv.x*2.5-uTime*0.04,vUv.y*16.));gl_FragColor=vec4(uColor*soft*along*st*uOp*uK,1.);}`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const beams = [];
    const addBeam = (len, w, x, y, z, rot, op, col) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), beamMat(op, col));
      m.geometry.translate(len / 2, 0, 0);
      m.position.set(x, y, z); m.rotation.z = rot; scene.add(m); beams.push(m); return m;
    };
    addBeam(18, 2.2, -9.5, 6.4, -4.5, -0.5, 0.27);
    addBeam(16, 0.9, -9.0, 5.2, -3.0, -0.42, 0.24);
    addBeam(17, 3.2, -10.5, 7.8, -6.5, -0.6, 0.15);
    addBeam(14, 0.6, -8.5, 4.6, 1.2, -0.46, 0.07);
    const beamR = addBeam(15, 2.2, 10, 6.5, -5, Math.PI + 0.55, 0.0, new THREE.Color(1.0, 0.75, 0.45)); // faisceau droit (plan 02)

    /* Poussière de faisceau, comme filmée : tailles très inégales (beaucoup de grains minuscules, de rares flocons),
       éclairée surtout DANS les faisceaux (presque invisible ailleurs), floue hors du plan de netteté (petit disque pâle),
       dérive lente et irrégulière, et seuls quelques flocons renvoient brièvement la lumière en tournant — pas de
       scintillement régulier de tous les points. Animation entièrement calculée par le GPU. */
    const dustU = { uTime: { value: 0 }, uScale: { value: 800 }, uFocus: { value: 9.5 }, uOp: { value: 1 }, uBeamR: { value: 0 } };
    const DUST_VS = `attribute vec2 aAux;
      uniform float uTime,uScale,uFocus,uOp,uGain,uBeamR;
      varying float vA;varying float vSoft;
      float beam(vec2 p,vec2 o,vec2 d,float w,float len){vec2 q=p-o;float a=dot(q,d);float c=q.x*d.y-q.y*d.x;
        return exp(-c*c/(w*w))*smoothstep(0.,2.5,a)*(1.-smoothstep(len*0.4,len,a));}
      void main(){
        float s=aAux.x;vec3 p=position;float t=uTime;
        p.x+=sin(t*0.13+s*31.)*0.3+sin(t*0.047+s*17.)*0.45;
        p.y=mod(p.y+t*(0.02+0.045*s)+4.5,9.)-4.5;
        p.z+=cos(t*0.11+s*23.)*0.22;
        vec4 mv=modelViewMatrix*vec4(p,1.);float dep=max(0.05,-mv.z);
        float lit=beam(p.xy,vec2(-9.5,6.4),vec2(0.878,-0.479),1.15,19.)+0.55*beam(p.xy,vec2(-10.5,7.8),vec2(0.825,-0.565),1.7,18.)
          +uBeamR*beam(p.xy,vec2(10.,6.5),vec2(-0.852,-0.523),1.1,15.);
        float glint=pow(max(0.,sin(t*(0.31+s*0.8)+s*213.)),120.)*step(0.72,fract(s*7.31))*4.;
        float flick=0.82+0.18*sin(t*(0.5+s)+s*50.);
        float coc=clamp(abs(dep-uFocus)*0.003,0.,0.018);
        float sz=aAux.y+coc;float px=sz*uScale/dep;
        gl_PointSize=max(px,1.4);
        float e=aAux.y/sz;
        vA=uOp*uGain*(0.02+lit)*(flick+glint*lit)*mix(1.,e*e,0.95)*min(1.,px*px/1.96)*smoothstep(1.,3.,dep);
        vSoft=clamp(coc*35.,0.,1.);
        gl_Position=projectionMatrix*mv;}`;
    const DUST_FS = `uniform vec3 uColor;varying float vA;varying float vSoft;
      void main(){vec2 c=gl_PointCoord*2.-1.;float r2=dot(c,c);if(r2>1.)discard;float r=sqrt(r2);
        float core=exp(-r2*5.5);float disc=(1.-smoothstep(0.74,1.,r))*(0.72+0.28*smoothstep(0.45,0.95,r));
        gl_FragColor=vec4(uColor*mix(core,disc*0.55,vSoft)*vA,1.);}`;
    const dustCloud = (count, gen, color, gain, big) => {
      const pos = new Float32Array(count * 3), aux = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        pos.set(gen(), i * 3);
        aux[i * 2] = rng(); aux[i * 2 + 1] = 0.005 + big * Math.pow(rng(), 7); // loi de puissance : surtout des grains fins
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aAux', new THREE.BufferAttribute(aux, 2));
      const m = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uColor: { value: color }, uGain: { value: gain } }, dustU),
        vertexShader: DUST_VS, fragmentShader: DUST_FS,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
      return g;
    };
    // peu de grains, presque tous minuscules : de la vraie poussière dans la lumière, pas une pluie de points ronds
    const DN = 380, MN = 150;
    const dGeo = dustCloud(DN, () => [rng() * 20 - 10, rng() * 9 - 4.5, rng() * 13 - 8.5], new THREE.Color(1.5, 1.2, 0.85), 1.3, 0.022);
    // grains supplémentaires concentrés dans le faisceau principal
    const mGeo = dustCloud(MN, () => { const t = rng() * 13 + 1; return [-9.5 + t * 0.878 + (rng() - 0.5) * 1.2, 6.4 - t * 0.479 + (rng() - 0.5) * 2.2, -6 + rng() * 6]; },
      new THREE.Color(1.7, 1.3, 0.85), 1.5, 0.028);
    // bokeh : rares disques flous d'ouverture (7 lamelles), près des sources de lumière, très discrets
    const texBokeh = (() => {
      const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
      const x = c.getContext('2d');
      if ('filter' in x) x.filter = 'blur(2.5px)';
      x.beginPath();
      for (let i = 0; i <= 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.3; const r = N * 0.43; x[i ? 'lineTo' : 'moveTo'](N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r); }
      x.closePath();
      const g = x.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N * 0.45);
      g.addColorStop(0, 'rgba(255,214,166,0.34)'); g.addColorStop(0.8, 'rgba(255,214,166,0.42)'); g.addColorStop(1, 'rgba(255,226,190,0.6)');
      x.fillStyle = g; x.fill();
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
    })();
    // seulement quatre disques, à peine perceptibles, loin derrière (comme un vrai objectif ouvert)
    const bokeh = [];
    [[-8.5, 4.6, -13, 1.5, 0.016], [-4.2, -3.6, -11, 1.1, 0.012], [7.6, 1.8, -14, 1.7, 0.014], [9.2, -3.2, -12, 1.2, 0.01]].forEach(([x, y, z, sc, op]) => {
      const s = new THREE.Sprite(spriteMat(texBokeh, { opacity: op, color: 0xffd2a0, rotation: rng() * 6.28 }));
      s.scale.set(sc, sc, 1); s.position.set(x, y, z); scene.add(s); bokeh.push(s);
    });
    // objectif fantôme flou en arrière-plan, en haut à droite (référence)
    const ghost = (() => {
      const N = 512, C = N / 2;
      const c = document.createElement('canvas'); c.width = c.height = N;
      const x = c.getContext('2d');
      if ('filter' in x) x.filter = 'blur(7px)';
      const g = x.createRadialGradient(C, C, 0, C, C, C * 0.92);
      g.addColorStop(0, 'rgba(255,196,120,0.95)'); g.addColorStop(0.14, 'rgba(255,160,80,0.5)'); g.addColorStop(0.3, 'rgba(90,60,34,0.28)');
      g.addColorStop(0.75, 'rgba(40,28,18,0.12)'); g.addColorStop(1, 'rgba(30,20,12,0)');
      x.fillStyle = g; x.fillRect(0, 0, N, N);
      [[0.3, 7, 0.55], [0.42, 4, 0.32], [0.55, 9, 0.42], [0.67, 3, 0.26], [0.8, 6, 0.22]].forEach(([r, w, a]) => {
        x.strokeStyle = `rgba(255,214,160,${a})`; x.lineWidth = w; x.beginPath(); x.arc(C, C, r * C, 0, Math.PI * 2); x.stroke();
      });
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
      const s = new THREE.Sprite(spriteMat(t, { opacity: 0, color: new THREE.Color(1.1, 0.85, 0.6) }));
      s.scale.set(5.2, 5.2, 1); s.position.set(7.2, 3.6, -12); scene.add(s);
      return s;
    })();

    /* ---------------- SCÈNE DE SURIMPRESSION (plan 04, au-dessus du mur) ---------------- */
    const ovScene = new THREE.Scene(); ovScene.environment = envTex;
    ovScene.add(new THREE.AmbientLight(0xffe0c0, 0.25));
    const ovKey = new THREE.DirectionalLight(0xffcf98, 1.6); ovKey.position.set(-4, 5, 6); ovScene.add(ovKey);
    const ovCam = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 60); ovCam.position.set(0, 0, 7);
    const ov = { cubes: [], rings: [], sparks: null };
    // rendu direct (sans tone mapping) : couleurs LDR, petits volumes qui filent vers les bords
    [[-0.9, 0.35, -3.3, 1.3, 0.5], [1.0, -0.3, 3.4, -0.9, 0.42], [-0.5, -0.6, -2.4, -1.9, 0.36], [0.6, 0.55, 2.3, 1.8, 0.32], [0.1, -0.8, 0.9, -2.3, 0.26]].forEach((d, i) => {
      const s = d[4];
      const geo = roundedBox(s, s * 1.22, s * 0.46, s * 0.08, 4);
      // corps en lumière additive : ne peut jamais apparaître sombre au-dessus du mur, quel que soit le GPU
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.78, 0.52), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
      const coreM = innerGlow(s * 0.44, s * 0.55, new THREE.Color(0.95, 0.56, 0.2), 0.34);
      const edgeM = fresnel(0xffc98a, 2.8, 0.75, 0.02);
      const glowM = spriteMat(texGlow, { opacity: 0.12, color: new THREE.Color(1.0, 0.7, 0.4) });
      const g = new THREE.Group();
      const coreMesh = new THREE.Mesh(roundedBox(s * 0.88, s * 1.1, s * 0.36, s * 0.06, 3), coreM);
      g.add(coreMesh, new THREE.Mesh(geo, mat), new THREE.Mesh(geo, edgeM));
      const gl = new THREE.Sprite(glowM); gl.scale.set(s * 1.5, s * 1.5, 1); g.add(gl);
      ovScene.add(g);
      ov.cubes.push({ g, from: new THREE.Vector3(d[0], d[1], 2.2), to: new THREE.Vector3(d[2], d[3], -0.4 - i * 0.35), mats: [mat, coreM, edgeM, glowM], base: [0.05, 0.4, 0.75, 0.12], ph: i * 1.3 });
    });
    [1.1, 1.6].forEach((r, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 12, 200), ringMat(new THREE.Color(1.0, 0.68, 0.3)));
      ovScene.add(m); ov.rings.push(m);
    });
    {
      // éclats qui traversent le mur : peu nombreux, tailles et intensités très inégales (pas une pluie de points identiques)
      const SN = 16, sp = new Float32Array(SN * 3), aux = new Float32Array(SN * 2);
      for (let i = 0; i < SN; i++) {
        const a = rng() * 6.28, r = 0.5 + rng() * 2.6;
        sp[i * 3] = Math.cos(a) * r * 1.6; sp[i * 3 + 1] = Math.sin(a) * r * 0.9; sp[i * 3 + 2] = rng() * 2 - 1;
        aux[i * 2] = rng(); aux[i * 2 + 1] = 0.008 + 0.05 * Math.pow(rng(), 5);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(sp, 3)); g.setAttribute('aAux', new THREE.BufferAttribute(aux, 2));
      ov.sparks = new THREE.Points(g, new THREE.ShaderMaterial({
        uniforms: { uOp: { value: 0 }, uScale: { value: 800 }, uTime: { value: 0 } },
        vertexShader: `attribute vec2 aAux;uniform float uOp,uScale,uTime;varying float vA;
          void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float dep=max(0.1,-mv.z);float px=aAux.y*uScale/dep;
            gl_PointSize=max(px,1.4);float tw=0.7+0.3*sin(uTime*(1.+aAux.x*2.)+aAux.x*40.);
            vA=uOp*(0.25+0.75*aAux.x*aAux.x)*tw*min(1.,px*px/1.96);gl_Position=projectionMatrix*mv;}`,
        fragmentShader: `varying float vA;void main(){vec2 c=gl_PointCoord*2.-1.;float r2=dot(c,c);if(r2>1.)discard;
          gl_FragColor=vec4(vec3(1.,0.86,0.62)*exp(-r2*5.)*vA,1.);}`,
      }));
      ov.sparks.frustumCulled = false;
      ovScene.add(ov.sparks);
    }
    // La surimpression est composée par le navigateur au-dessus du mur. Le mélange additif standard écrit
    // aussi l'alpha : en s'effaçant, la couleur tend vers 0 mais l'alpha reste → silhouettes NOIRES.
    // Ici on n'ajoute que de la lumière (couleur × alpha) sans jamais toucher l'alpha du canvas.
    ovScene.traverse((o) => {
      if (!o.material) return;
      const m = o.material;
      m.blending = THREE.CustomBlending;
      m.blendEquation = THREE.AddEquation;
      m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor;
      m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
      m.transparent = true; m.depthWrite = false;
    });

    return {
      THREE, renderer, post, scene, camera, lens, body, blades, core1, core2, coreMat, coreLight, glint, rimMat,
      frontRing, orbit, sparkles, ribbons, ribbonsG, cubesG, cubes, beams, beamR, dustU, dGeo, DN, mGeo, MN,
      ovScene, ovCam, ov, glassMats, bokeh, ghost,
      v1: new THREE.Vector3(), v2: new THREE.Vector3(), v3: new THREE.Vector3(), v4: new THREE.Vector3(),
      w: 0, h: 0, pr: 1, prMax: 1.5, cost: 0, heavy: 0, probeIn: 90, px: new Uint8Array(4),
    };
  }

  /* ------------------------------------------------------------------------- */
  function applySize() {
    const S = scene3d;
    S.renderer.setPixelRatio(S.pr);
    S.renderer.setSize(S.w, S.h, false);
    const bw = Math.max(1, Math.round(S.w * S.pr)), bh = Math.max(1, Math.round(S.h * S.pr));
    S.post.setSize(bw, bh);
  }
  function resize() {
    if (!scene3d) return;
    const w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
    // la densité d'écran compte aussi (fenêtre déplacée vers un autre écran, zoom du navigateur)
    if (w === scene3d.w && h === scene3d.h && dpr === scene3d.dpr) return;
    const S = scene3d;
    if (S.dpr && dpr !== S.dpr) S.sized = false;
    S.w = w; S.h = h; S.dpr = dpr;
    // résolution selon le niveau de qualité, jamais sous la résolution CSS de la page (sinon : pixellisé)
    const c = S.tierCfg || TIERS.high;
    const floor = Math.min(dpr, 1);
    S.prMax = Math.max(floor, Math.min(dpr, c.prCap, Math.sqrt(c.mpx * 1e6 / Math.max(1, w * h))));
    S.prMin = Math.max(0.75, S.prMax * 0.75); // plancher réservé à la transition (mouvement rapide)
    if (!S.sized) { S.pr = S.prMax; S.sized = true; }
    S.pr = clamp(S.pr, S.prMin, S.prMax);
    S.camera.aspect = w / h; S.camera.updateProjectionMatrix();
    S.ovCam.aspect = w / h; S.ovCam.updateProjectionMatrix();
    applySize();
  }
  /* Qualité adaptative, fondée sur le VRAI temps de calcul d'une image (sonde synchrone), jamais
     sur le rythme d'affichage : les modes économie d'énergie des navigateurs plafonnent l'affichage
     à 30 i/s même quand le GPU est à l'aise, ce qui faisait croire à une surcharge et dégradait l'image.
     - écran de connexion : la définition ne baisse JAMAIS ; si le GPU peine vraiment, 30 i/s nettes ;
       un changement de niveau n'arrive que si le coût reste énorme (vrai PC très faible) ;
     - transition : légère baisse de définition possible (mouvement rapide), rétablie ensuite. */
  function probeCost(ms) {
    const S = scene3d;
    S.cost = S.cost ? S.cost * 0.5 + ms * 0.5 : ms;
    if (mode === 'transition') {
      if (S.cost > 19 && S.pr > S.prMin + 0.01) { S.pr = Math.max(S.prMin, S.pr * 0.88); S.prReduced = true; applySize(); }
      return;
    }
    if (mode !== 'ambient') return;
    if (!S.half && S.cost > 24) S.half = true;
    else if (S.half && S.cost < 13) S.half = false;
    if (S.cost > 40 && ++S.heavy >= 3 && S.tier !== 'minimal' && !forcedTier) {
      S.heavy = 0; S.cost = 0;
      applyTier(TIER_ORDER[TIER_ORDER.indexOf(S.tier) + 1]); saveTier();
    } else if (S.cost <= 40) S.heavy = 0;
  }

  /* -------------------------------------------------------------------------
     NIVEAUX DE QUALITÉ — choisis automatiquement d'après une mesure du GPU au chargement.
     haute   : verre réfractant, MSAA 4×, profondeur de champ, jusqu'à ~2,9 Mpx
     moyenne : verre léger (pas de 2e rendu de la scène), mêmes effets, ~2,6 Mpx
     basse   : verre léger, MSAA 2×, sans profondeur de champ, moins de particules, ~2,2 Mpx
     minimale: comme basse, encore moins de particules, ~1,6 Mpx
     Dans tous les cas la définition ne descend jamais sous la résolution CSS de la page.
     ----------------------------------------------------------------------- */
  const TIERS = {
    // la définition baisse peu d'un niveau à l'autre : on allège d'abord les effets, pas la netteté
    high:   { tx: true,  samples: 4, mpx: 2.9, prCap: 1.5,  dof: 1, taps: 10, irid: true,  fx: 1 },
    medium: { tx: false, samples: 4, mpx: 2.6, prCap: 1.5,  dof: 1, taps: 8,  irid: true,  fx: 1 },
    low:    { tx: false, samples: 2, mpx: 2.2, prCap: 1.35, dof: 0, taps: 6,  irid: false, fx: 0.5 },
    minimal:{ tx: false, samples: 2, mpx: 1.6, prCap: 1.25, dof: 0, taps: 4,  irid: false, fx: 0.35 },
  };
  const TIER_ORDER = ['high', 'medium', 'low', 'minimal'];
  const TIER_KEY = 'mw_lens_tier_v1';
  const forcedTier = (() => {
    try { const q = new URLSearchParams(location.search).get('quality'); return TIERS[q] || q === 'off' ? q : null; } catch { return null; }
  })();
  function gpuName() {
    try {
      const gl = scene3d.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    } catch { return ''; }
  }
  function saveTier() {
    try { localStorage.setItem(TIER_KEY, JSON.stringify({ gpu: gpuName(), tier: scene3d.tier })); } catch { /* stockage indisponible */ }
  }
  function applyTier(name) {
    const S = scene3d, c = TIERS[name];
    S.tier = name; S.tierCfg = c;
    S.glassMats.forEach((m) => {
      const u = m.userData;
      if (u.env == null) u.env = m.envMapIntensity;
      if (c.tx) {
        m.transmission = 1; m.transparent = false; m.opacity = 1; m.depthWrite = true; m.color.copy(u.color);
        m.emissive.setRGB(0, 0, 0); m.envMapIntensity = u.env; m.clearcoat = u.coat;
      } else {
        // sans réfraction, les reflets des couches empilées s'additionnent : on les modère (sinon verre laiteux)
        m.envMapIntensity = u.env * u.fakeEnv; m.clearcoat = u.fakeCoat;
        // verre léger : teinte sombre, reflets (env + vernis), et une lueur ambrée qui remplace
        // la lumière que la vraie réfraction ferait passer à travers le verre
        // fakeDepth : le verre masque les arêtes polies situées derrière lui (sinon pile d'anneaux laiteuse)
        m.transmission = 0; m.transparent = true; m.opacity = u.fakeOp; m.depthWrite = !!u.fakeDepth;
        m.color.setRGB(u.fakeTint[0], u.fakeTint[1], u.fakeTint[2]);
        m.emissive.setRGB(1.0, 0.55, 0.2).multiplyScalar(u.fakeGlow);
      }
      m.iridescence = c.irid ? u.irid : 0;
      m.needsUpdate = true;
    });
    // sans réfraction, toutes les arêtes de la pile restent visibles : on les atténue pour garder des anneaux nets
    S.rimMat.uniforms.uInt.value = c.tx ? 0.3 : 0.24;
    S.post.setSamples(c.samples); S.post.setDof(c.dof > 0); S.post.setTaps(c.taps);
    S.dGeo.setDrawRange(0, Math.round(S.DN * c.fx));
    S.mGeo.setDrawRange(0, Math.round(S.MN * c.fx));
    S.bokeh.forEach((s, i) => { s.visible = i < S.bokeh.length * c.fx; });
    S.half = false; S.sized = false; S.w = 0; resize();
  }
  // coût GPU réel d'une image (ms) au niveau donné, à la résolution qu'il utilisera
  function measureTier(name) {
    applyTier(name);
    const S = scene3d, gl = S.renderer.getContext(), px = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < 2; i++) { renderFrame(T_CLICK, 5 + i / 60); sync(); } // compilation + chauffe
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) { renderFrame(T_CLICK, 5.1 + i / 60); sync(); }
    return (performance.now() - t0) / 5;
  }
  function chooseTier() {
    const S = scene3d;
    if (forcedTier === 'off') { S.tier = 'off'; S.tierWhy = 'forcé'; return; }
    if (forcedTier) { applyTier(forcedTier); S.tierWhy = 'forcé'; return; }
    const gpu = gpuName();
    if (/swiftshader|llvmpipe|basic render|software/i.test(gpu)) { applyTier('low'); S.tierWhy = 'rendu logiciel'; return; }
    try {
      const saved = JSON.parse(localStorage.getItem(TIER_KEY) || 'null');
      if (saved && saved.gpu === gpu && saved.tier === 'off') { S.tier = 'off'; S.tierWhy = 'mémorisé'; return; }
      if (saved && saved.gpu === gpu && TIERS[saved.tier]) { applyTier(saved.tier); S.tierWhy = 'mémorisé'; return; }
    } catch { /* ignore */ }
    // marge pour la plongée (~+30 %) : ~12 ms ici ≈ 15 ms au pire moment, sous les 16,7 ms d'un écran 60 Hz.
    // On descend d'un niveau tant que c'est trop lent ; si même le minimum ne tient pas, écran de connexion sans 3D.
    const limits = { high: 11.5, medium: 12, low: 13, minimal: 20 };
    S.bench = {};
    for (const name of TIER_ORDER) {
      const ms = measureTier(name);
      S.bench[name] = +ms.toFixed(1);
      if (ms <= limits[name]) { S.tierWhy = 'mesure'; saveTier(); return; }
    }
    S.tier = 'off'; S.tierWhy = 'GPU trop lent'; saveTier();
  }

  /* -------------------------------------------------------------------------
     Image principale. T = temps "vidéo", tr = temps réel continu.
     ----------------------------------------------------------------------- */
  function renderFrame(T, tr) {
    const S = scene3d;
    const w = S.w, h = S.h, aspect = w / h;
    const narrow = aspect < 1.05 || w <= 560;
    const intro = sstep(0.1, 2.2, tr);

    // écran de connexion (photo) : objectif plus loin, à gauche, vu de trois quarts (face avant tournée vers le haut-droite)
    const restZ = narrow ? -7 : -4.2;
    const halfW = (9.5 - restZ) * Math.tan((15 * Math.PI) / 180) * aspect;
    const restX = narrow ? 0.2 : clamp(-0.42 * halfW, -3.4, -1.6);
    const restY = narrow ? 2.5 : 0.5;
    const yaw = narrow ? 0.45 : 0.74;
    const pitch = narrow ? -0.2 : -0.48;

    const k = sstep(T_CLICK, T_CLICK + 0.6, T);
    pointer.sx += (pointer.x - pointer.sx) * 0.05;
    pointer.sy += (pointer.y - pointer.sy) * 0.05;
    const px = pointer.sx * (1 - k), py = pointer.sy * (1 - k);

    // caméra : une seule approche continue du clic jusqu'au cercle noir (pas d'arrêt au milieu), puis plongée power4.in
    const cp = kf(T, [[3.9, [0, 0, 9.5]], [9.4, [0, 0, 4.0], 'approach'], [11.1, [0, 0, 0.12], 'power4.in']]);
    const introPush = (1 - EASE['power3.out'](clamp(tr / 2.6, 0, 1))) * 1.1 * (1 - k);
    S.camera.position.set(cp[0] + px * 0.35 + Math.sin(tr * 0.21) * 0.06 * (1 - k), cp[1] - py * 0.22 + Math.sin(tr * 0.17) * 0.04 * (1 - k), cp[2] + introPush);
    S.camera.lookAt(px * 0.12, -py * 0.08, 0);
    S.camera.updateMatrixWorld();

    const lp = kf(T, [[3.9, [restX, restY, restZ]], [7.8, [0, 0, 0]]]);
    S.lens.position.set(lp[0], lp[1], lp[2]);
    const sway = (1 - k) * Math.sin(tr * 0.33) * 0.06;
    const lr = kf(T, [[3.9, [pitch, yaw, 0]], [9.0, [0, 0, 0]]]); // pivot d'un seul tenant jusqu'à la vue de face
    S.lens.rotation.set(lr[0] + sway * 0.4, lr[1] + sway, lr[2]);
    S.body.rotation.z = tr * 0.05 + kf(T, [[4.4, 0], [9.2, 1.0]]);

    // reflets mobiles sur le verre
    S.glint.position.set(S.lens.position.x + Math.cos(tr * 0.55) * 2.0, S.lens.position.y + 1.3 + Math.sin(tr * 0.4) * 0.6, S.lens.position.z + 2.2);
    S.glint.intensity = 3.2 * intro;

    const rp = kf(T, [[4.9, 0], [7.3, 1, 'power3.out']]);
    const shot3 = kf(T, [[8.4, 0], [9.4, 1, 'power2.out']]);
    // écran de connexion : pas d'anneaux (photo 2) ; au clic l'anneau doré s'allume puis les anneaux fins s'ouvrent (photo 1)
    const ringIn = kf(T, [[4.0, 0], [5.3, 1, 'power2.out']]);
    S.frontRing.material.opacity = (0.8 + 0.2 * Math.max(rp, shot3)) * intro * ringIn;
    S.frontRing.scale.setScalar(1 + 0.012 * Math.sin(tr * 2) + 0.06 * rp);
    S.orbit.forEach((o, i) => {
      const p = clamp((rp * 2.4 - o.delay * 2.4) / 1.2, 0, 1);
      const pe = EASE['power3.out'](p);
      const base = 0.34 * (1 - i * 0.13) * intro * ringIn;
      o.m.material.opacity = base + ((0.9 - i * 0.1) - base) * pe;
      o.m.scale.setScalar(1 + 0.1 * pe);
      o.m.rotation.z = tr * o.speed + i;
      o.m.rotation.x = Math.sin(tr * 0.4 + i) * 0.05 * (1 - shot3);
    });
    S.sparkles.forEach((sp) => {
      const o = sp.ring < 0 ? { m: S.frontRing, r: 1.42, arc: Math.PI * 2 } : S.orbit[sp.ring];
      const R = o.r * o.m.scale.x;
      sp.s.position.set(Math.cos(sp.ang) * R, Math.sin(sp.ang) * R, 0.01);
      // présence de matière sous le reflet (anneaux incomplets) : angle dans le repère de l'anneau
      let on = 1;
      if (o.arc < 6.2) {
        const la = (((sp.ang - o.m.rotation.z) % 6.2832) + 6.2832) % 6.2832;
        on = sstep(0, 0.25, la) * (1 - sstep(o.arc - 0.25, o.arc, la));
      }
      // le reflet respire légèrement avec l'oscillation de l'anneau (sa normale bouge par rapport à la lumière)
      const wob = 0.8 + 0.2 * Math.cos(o.m.rotation.x * 30 + sp.ang);
      sp.s.material.opacity = clamp(o.m.material.opacity * sp.k * on * wob, 0, 1);
    });

    const iris = kf(T, [[8.7, 0], [9.55, 1, 'power2.out']]);
    // cœur : ambre profond au repos (photo 2), or orangé intense pendant le pivot (photo 1)
    const coreI = intro * kf(T, [[3.9, 0.8], [4.2, 0.85], [6.6, 1.5], [8.6, 1.9], [9.6, 1.2]]) * (0.92 + 0.08 * Math.sin(tr * 1.7));
    S.core1.material.opacity = clamp(coreI * 0.62, 0, 1);
    S.core1.scale.setScalar(1.2 + coreI * 0.6);
    S.core2.material.opacity = clamp(coreI * 0.45, 0, 1);
    S.coreMat.color.setRGB(3.3 * coreI, 1.3 * coreI, 0.26 * coreI);
    S.coreLight.intensity = 0.4 + coreI * 0.8;

    S.ribbons.forEach((r) => r.update(tr));
    S.ribbonsG.rotation.z = tr * 0.03;
    // blocs : composition de la photo au repos, puis glissement vers leurs positions de plongée pendant le pivot
    const cubeM = narrow ? 1 : kf(T, [[4.4, 0], [7.8, 1]]);
    S.cubes.forEach((c) => {
      c.base.lerpVectors(c.rest, c.end, cubeM);
      c.g.position.set(c.base.x, c.base.y + Math.sin(tr * 0.5 + c.ph) * 0.08, c.base.z);
      c.g.rotation.set(0.35 + Math.sin(tr * 0.21 + c.ph) * 0.35, 0.5 + tr * 0.12 + c.ph * 0.7, 0.15 + Math.sin(tr * 0.17 + c.ph) * 0.2);
    });
    const beamK = intro * (1 - 0.6 * shot3);
    S.beams.forEach((b) => { b.material.uniforms.uTime.value = tr; b.material.uniforms.uK.value = beamK * (0.9 + 0.1 * Math.sin(tr * 0.7 + b.position.y)); });
    S.beamR.material.uniforms.uOp.value = 0.2 + 0.15 * sstep(4.6, 6.6, T);
    S.ghost.material.opacity = 0.34 * intro * (1 - shot3);
    // poussière (GPU) : temps, netteté calée sur l'objectif, taille des points en pixels du rendu
    const DU = S.dustU;
    DU.uTime.value = tr;
    DU.uFocus.value = S.camera.position.distanceTo(S.lens.position);
    DU.uScale.value = (h * S.pr * 0.5) / Math.tan((15 * Math.PI) / 180);
    DU.uOp.value = intro * (1 - 0.5 * shot3);
    DU.uBeamR.value = 0.35 + 0.4 * sstep(4.6, 6.6, T);

    // post-production
    const U = S.post.u;
    S.v4.copy(S.lens.position).project(S.camera);
    U.uFocus.value.set(S.v4.x * 0.5 + 0.5, S.v4.y * 0.5 + 0.5);
    const zoom = kf(T, [[9.6, 0], [10.95, 1, 'power3.in'], [11.15, 1]]);
    U.uFocusR.value = narrow ? 0.4 : 0.38 + 0.1 * k;
    U.uDof.value = 0.5 * S.tierCfg.dof * (1 - sstep(8.6, 9.8, T));
    U.uZoom.value = zoom;
    U.uCA.value = 0.0012 + 0.0035 * zoom;
    U.uExposure.value = (0.08 + 0.92 * intro) * (0.82 + 0.22 * kf(T, [[8.6, 0], [9.3, 1], [10.2, 0.2]]));
    U.uBloom.value = S.post.hdr ? 0.11 : 0.18;
    U.uTime.value = tr;
    S.renderer.setClearColor(0x000000, 0);
    S.post.render(S.scene, S.camera);

    // trou vers le Signal Wall, calé sur l'alésage projeté
    const stage = $('lens-stage'), ringEl = $('lens-ring');
    if (iris > 0) {
      S.v1.set(0, 0, -0.2); S.lens.localToWorld(S.v1);
      S.v2.set(BORE, 0, -0.2); S.lens.localToWorld(S.v2);
      S.v3.copy(S.v1).applyMatrix4(S.camera.matrixWorldInverse);
      let cx = w / 2, cy = h / 2, R;
      if (S.v3.z > -0.06) R = 20000;
      else {
        const p1 = S.v1.clone().project(S.camera), p2 = S.v2.clone().project(S.camera);
        cx = (p1.x * 0.5 + 0.5) * w; cy = (-p1.y * 0.5 + 0.5) * h;
        const x2 = (p2.x * 0.5 + 0.5) * w, y2 = (-p2.y * 0.5 + 0.5) * h;
        R = Math.hypot(x2 - cx, y2 - cy) * iris;
      }
      const m = `radial-gradient(circle ${Math.max(0.5, R)}px at ${cx}px ${cy}px, transparent 0, transparent calc(100% - 1.5px), #000 100%)`;
      stage.style.webkitMaskImage = m; stage.style.maskImage = m;
      const rs = Math.min(R, 4000) / 300;
      ringEl.style.transform = `translate(${cx - R}px, ${cy - R}px) scale(${rs})`;
      ringEl.style.opacity = clamp(iris * 1.4, 0, 1) * (1 - sstep(700, 1250, R / Math.max(1, h / 1080)));
    } else {
      stage.style.webkitMaskImage = 'none'; stage.style.maskImage = 'none';
      ringEl.style.opacity = 0;
    }
  }

  /* Plan 04 : verre, anneaux et étincelles qui traversent le mur, sur fond transparent */
  function renderOverlay(T, tr) {
    const S = scene3d;
    const u = clamp((T - T_GATE_OFF) / (T_END - 0.2 - T_GATE_OFF), 0, 1);
    const out = 1 - sstep(0.3, 0.95, u); // disparition lente et progressive (~1,5 s)
    const fade = sstep(0, 0.08, u) * out;
    const e = EASE['power2.out'](u);
    if (S.ovCleared && fade === 0) return; // plus rien à dessiner : on libère le GPU pour la projection
    S.ovCleared = fade === 0 && u > 0.5;
    S.ov.cubes.forEach((c) => {
      c.g.position.lerpVectors(c.from, c.to, e);
      c.g.scale.setScalar(0.8 + 0.2 * out);
      c.g.rotation.set(0.4 + tr * 0.3 + c.ph, 0.6 + tr * 0.4 + c.ph, 0.2 + tr * 0.1);
      c.mats.forEach((m, i) => { m.opacity = c.base[i] * fade; if (m.uniforms) m.uniforms.uOp.value = fade; });
    });
    S.ov.rings.forEach((m, i) => {
      const s = 0.7 + e * (2.4 + i * 0.8);
      m.scale.set(s, s, s); m.rotation.z = tr * (0.3 - i * 0.5);
      m.material.opacity = fade * (0.6 - i * 0.2);
    });
    const SU = S.ov.sparks.material.uniforms;
    SU.uOp.value = fade * 0.9; SU.uTime.value = tr;
    SU.uScale.value = (S.h * S.pr * 0.5) / Math.tan((16 * Math.PI) / 180);
    S.ov.sparks.scale.setScalar(0.8 + e * 0.9);
    S.post.renderOver(S.ovScene, S.ovCam);
  }

  /* ------------------------------------------------------------------------- */
  function applyDomTimeline(T) {
    const vp = $('viewport');
    if (vp && mode === 'transition') {
      // arrivée sur le mur : la plongée le dépasse légèrement (0,985) puis il se pose, avec une petite secousse amortie
      const s = kf(T, [[9.4, 1.6], [11.05, 1.06, 'power3.in'], [11.5, 0.986, 'power2.out'], [12.35, 1.0, 'sine.inOut']]);
      const u = T - T_GATE_OFF;
      const shake = u > 0 ? Math.exp(-u * 8) * Math.sin(u * 52) * 3.2 : 0;
      vp.style.transform = `translate3d(0, ${shake.toFixed(2)}px, 0) scale(${s})`;
      const dim = $('lens-dim');
      if (dim) dim.style.opacity = String(kf(T, [[9.7, 0.2], [11.2, 0, 'power2.inOut']]));
      // éclair chaud au passage de la lentille (exposition qui sature une fraction de seconde)
      const flash = $('lens-flash');
      if (flash) flash.style.opacity = String(kf(T, [[10.85, 0], [11.12, 0.78, 'power2.in'], [11.8, 0, 'power2.out']]));
    }
    // plan 02 : la carte recule en perspective et reste visible, puis s'efface avant la plongée
    const card = document.querySelector('#login-gate .login-card');
    if (card && mode === 'transition') {
      const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 1.05 || window.innerWidth <= 560;
      const u = narrow ? kf(T, [[4.45, 0], [7.6, 1, 'power3.inOut']]) : kf(T, [[4.0, 0], [6.4, 1, 'power2.inOut']]);
      if (narrow) {
        card.style.transform = `translate3d(0, ${460 * u}px, ${-520 * u}px) rotateX(${32 * u}deg)`;
        card.style.opacity = String(1 - kf(T, [[4.5, 0], [6.1, 1, 'power2.in']]));
      } else {
        // photo 1 : la carte pivote autour de son bord gauche (face tournée vers l'objectif, côté droit qui fuit),
        // puis, sans s'arrêter, elle accélère et sort par la droite de l'écran en s'effaçant : elle a disparu
        // avant que l'objectif soit de face (plus de carte qui traîne pendant la plongée).
        // a = pivot (ralentit) ; b = sortie (démarre doucement pendant que le pivot finit) → vitesse continue
        const a = kf(T, [[4.0, 0], [5.6, 1, 'power2.inOut']]);
        const b = kf(T, [[5.1, 0], [6.9, 1, 'power3.in']]);
        card.style.transformOrigin = '0% 50%';
        card.style.transform = `translate3d(${(7 * a + 68 * b).toFixed(3)}vw, ${(-1.2 * a).toFixed(3)}vh, ${(-40 * a - 90 * b).toFixed(1)}px) rotateX(${(6 * a).toFixed(2)}deg) rotateY(${(36 * a + 24 * b).toFixed(2)}deg) rotateZ(${(-1.5 * a).toFixed(2)}deg)`;
        const blur = 1.6 * a + 4 * b;
        card.style.filter = blur > 0.02 ? `blur(${blur.toFixed(2)}px)` : '';
        card.style.opacity = String(1 - kf(T, [[5.5, 0], [6.85, 1, 'power2.in']]));
      }
      card.style.visibility = parseFloat(card.style.opacity) <= 0.01 ? 'hidden' : '';
    }
    const streaks = $('lens-streaks');
    if (streaks) {
      const u = clamp((T - 9.9) / 1.15, 0, 1);
      const e = EASE['power3.in'](u) * (1 - sstep(11.1, 11.4, T));
      streaks.style.opacity = String(0.8 * e);
      streaks.style.transform = `translate(-50%, -50%) scale(${0.85 + 0.5 * e}) rotate(${6 * e}deg)`;
    }
    // plan 04 : balayage de lumière chaude sur le mur pendant la projection
    const sweep = $('lens-sweep');
    if (sweep && mode === 'transition') {
      const u = clamp((T - 11.2) / 1.6, 0, 1);
      sweep.style.opacity = String(Math.sin(Math.PI * u) * 0.9);
      sweep.style.transform = `translateX(${(1 - EASE['power2.inOut'](u)) * 70 - 35}vw) skewX(-18deg)`;
    }
  }

  function loop(now) {
    if (!running) return;
    rafId = requestAnimationFrame(loop);
    const dt = lastNow ? now - lastNow : 16; lastNow = now;
    const dts = Math.min(dt, 100) / 1000; // un onglet en pause ne fait pas sauter la timeline
    const spd = mode === 'transition' ? speedAt(Tcur) : 1;
    sceneT += dts * spd;
    const tr = sceneT;
    let T = T_CLICK;
    if (mode === 'transition') {
      if (dbg.freeze == null) Tcur += dts * dbg.scale * spd;
      T = dbg.freeze != null ? dbg.freeze : Tcur;
      if (T >= T_GATE_OFF && !$('login-gate').classList.contains('lens-overlay')) gateOff();
      if (T >= T_PROJECT && !projected) project();
      if (T >= T_END) { finish(); return; }
    }
    resize();
    if (scene3d) {
      const S = scene3d;
      // écran de connexion sur GPU modeste : une image sur deux, à pleine netteté
      if (mode === 'ambient' && S.half && (S.tick = (S.tick || 0) + 1) % 2) return;
      if (T < T_GATE_OFF) {
        // sonde : de temps en temps, on mesure le coût réel d'une image (CPU + GPU, attente comprise)
        const probe = --S.probeIn <= 0;
        const gl = S.renderer.getContext();
        // on attend d'abord que le GPU ait fini le travail en cours, pour ne mesurer que cette image
        if (probe) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, S.px);
        const t0 = probe ? performance.now() : 0;
        renderFrame(T, tr);
        if (probe) {
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, S.px);
          S.probeIn = mode === 'transition' ? 25 : 120;
          probeCost(performance.now() - t0);
        }
      } else renderOverlay(T, tr);
    }
    applyDomTimeline(T);
  }

  function project() {
    projected = true;
    const wall = $('wall');
    const canvas = $('canvas');
    if (!wall) return;
    wall.classList.remove('mw-preproject');
    let scan = $('mw-scan');
    if (!scan && canvas) { scan = document.createElement('div'); scan.id = 'mw-scan'; canvas.appendChild(scan); }
    // chaque élément est dévoilé PAR la ligne néon : la découpe commence quand la ligne atteint son bord haut
    // (moins la marge d'ombre de 60 px) et descend à la même vitesse qu'elle → le bord du contenu colle à la ligne
    const SCAN_Y0 = 50, SCAN_DY = 654, SCAN_TRAVEL = 1.36 * 0.88; // mêmes valeurs que #mw-scan dans index.html
    const SPEED = SCAN_DY / SCAN_TRAVEL, PAD = 60; // px (repère du canvas 1600×893) par seconde
    const targets = wall.querySelectorAll(':scope > .wall-header, :scope > .api-float-card, .portrait-card, .radar-actions-row');
    if (canvas) {
      const cRect = canvas.getBoundingClientRect();
      const k = cRect.height / 893 || 1;
      targets.forEach((el) => {
        const r = el.getBoundingClientRect();
        const top = (r.top - cRect.top) / k - PAD, hh = r.height / k + PAD * 2;
        el.style.setProperty('--wd', ((top - SCAN_Y0) / SPEED).toFixed(3) + 's');
        el.style.setProperty('--wt', Math.max(0.05, hh / SPEED).toFixed(3) + 's');
      });
    }
    wall.classList.remove('mw-projecting'); void wall.offsetWidth;
    if (scan) { scan.classList.remove('run'); void scan.offsetWidth; scan.classList.add('run'); }
    wall.classList.add('mw-projecting');
    // nettoyage groupé une fois toutes les animations terminées : un seul re-rendu, hors mouvement
    setTimeout(() => {
      wall.classList.remove('mw-projecting');
      targets.forEach((el) => { el.style.removeProperty('--wd'); el.style.removeProperty('--wt'); });
      const vp = $('viewport');
      if (vp && mode !== 'transition' && mode !== 'ambient') vp.style.willChange = '';
    }, 3200);
  }

  // fin de la traversée : le canvas devient une surimpression transparente au-dessus du mur
  function gateOff() {
    const gate = $('login-gate');
    gate.classList.add('lens-overlay');
    const stage = $('lens-stage');
    if (stage) { stage.style.webkitMaskImage = 'none'; stage.style.maskImage = 'none'; }
    const ring = $('lens-ring'); if (ring) ring.style.opacity = 0;
  }

  function finish() {
    running = false;
    cancelAnimationFrame(rafId);
    // le calque du mur reste promu jusqu'au nettoyage de project() : pas de re-rendu complet à la dernière image
    const vp = $('viewport');
    if (vp) vp.style.transform = '';
    const fl = $('lens-flash'); if (fl) fl.style.opacity = '0';
    const wasProjected = projected;
    if (!projected) project();
    mode = 'idle';
    if (!wasProjected && vp) setTimeout(() => { if (mode === 'idle') vp.style.willChange = ''; }, 3300);
    const gate = $('login-gate');
    gate?.classList.add('lens-done');
    // lens-overlay reste jusqu'au prochain affichage (resetDom) : le fond sombre ne réapparaît jamais
    gate?.classList.remove('lens-transition');
    $('lens-skip')?.setAttribute('hidden', '');
    const cb = onDoneCb; onDoneCb = null;
    cb && cb();
  }

  function startLoop() {
    if (running) return;
    running = true;
    tStart = performance.now(); lastNow = 0; sceneT = 0;
    rafId = requestAnimationFrame(loop);
  }

  function resetDom() {
    const gate = $('login-gate');
    gate?.classList.remove('lens-done', 'lens-transition', 'lens-pressed', 'lens-overlay');
    $('lens-skip')?.setAttribute('hidden', '');
    const vp = $('viewport'); if (vp) vp.style.transform = '';
    const dim = $('lens-dim'); if (dim) dim.style.opacity = '0';
    const stage = $('lens-stage');
    if (stage) { stage.style.webkitMaskImage = 'none'; stage.style.maskImage = 'none'; }
    const ring = $('lens-ring'); if (ring) ring.style.opacity = 0;
    const sweep = $('lens-sweep'); if (sweep) sweep.style.opacity = '0';
    const fl = $('lens-flash'); if (fl) fl.style.opacity = '0';
    const card = document.querySelector('#login-gate .login-card');
    if (card) { card.style.transform = ''; card.style.transformOrigin = ''; card.style.filter = ''; card.style.opacity = ''; card.style.visibility = ''; }
    if (vp) vp.style.willChange = '';
    $('wall')?.classList.remove('mw-preproject', 'mw-projecting');
    projected = false;
  }

  /* Prépare pendant l'écran de connexion tout ce qui coûte cher au premier rendu :
     shaders de la surimpression, mur déjà rendu à l'échelle 1,6, contenu masqué. */
  function prewarm() {
    try { scene3d.renderer.setRenderTarget(null); scene3d.renderer.compile(scene3d.ovScene, scene3d.ovCam); } catch { /* facultatif */ }
    const vp = $('viewport');
    if (vp) { vp.style.willChange = 'transform'; vp.style.transform = 'scale(1.6)'; }
    $('wall')?.classList.add('mw-preproject');
    // décode les visuels du mur pendant l'écran de connexion (sinon décodage au moment de la projection)
    document.querySelectorAll('#wall img').forEach((img) => { try { img.decode().catch(() => {}); } catch { /* ancien navigateur */ } });
  }
  function unwarm() {
    const vp = $('viewport');
    if (vp) { vp.style.willChange = ''; vp.style.transform = ''; }
    $('wall')?.classList.remove('mw-preproject');
  }

  /* =========================== API publique ============================== */
  const api = {
    _dbg: dbg,
    _info() {
      if (!scene3d) return null;
      const S = scene3d, c = S.renderer.domElement;
      return { tier: S.tier, why: S.tierWhy, bench: S.bench, gpu: gpuName(), buffer: [c.width, c.height], pr: +S.pr.toFixed(2), half: !!S.half, cost: +(S.cost || 0).toFixed(1) };
    },
    // mesure du coût GPU réel d'une image (ms), indépendante de la cadence d'affichage
    _bench(n = 20, T = T_CLICK, pr, cpuOnly) {
      if (!scene3d) return null;
      const S = scene3d, gl = S.renderer.getContext(), keep = S.pr, px = new Uint8Array(4);
      const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // bloque jusqu'à la fin du GPU
      if (pr) { S.pr = pr; applySize(); }
      const buf = [S.renderer.domElement.width, S.renderer.domElement.height];
      renderFrame(T, 5); sync();
      const t0 = performance.now();
      for (let i = 0; i < n; i++) { renderFrame(T, 5 + i / 60); if (!cpuOnly) sync(); }
      const ms = (performance.now() - t0) / n;
      if (pr) { S.pr = keep; applySize(); }
      return { ms: +ms.toFixed(2), buf };
    },
    show() {
      resetDom();
      mode = 'ambient';
      // définition pleine rétablie si la transition précédente l'avait réduite
      if (scene3d && scene3d.prReduced) { scene3d.prReduced = false; scene3d.sized = false; scene3d.w = 0; }
      if (!enabled || !webglOk()) { $('login-gate')?.classList.add('lens-fallback'); return; }
      loadThree().then((ok) => {
        if (!ok) { $('login-gate')?.classList.add('lens-fallback'); return; }
        if (!scene3d) {
          try {
            scene3d = buildScene();
            scene3d.tierCfg = TIERS.high;
            resize();
            chooseTier(); // mesure du GPU pendant que le canvas est encore invisible
          } catch (err) { console.warn('[lens-intro]', err); scene3d = null; $('login-gate')?.classList.add('lens-fallback'); return; }
        }
        // PC trop lent même au niveau minimal : écran de connexion statique, entrée en fondu (aucune saccade)
        if (scene3d.tier === 'off') { $('login-gate')?.classList.add('lens-fallback'); return; }
        $('login-gate')?.classList.add('lens-ready');
        if (reduceMotion) { resize(); renderFrame(T_CLICK, 3); return; }
        setTimeout(() => { if (mode === 'ambient') prewarm(); }, 600);
        startLoop();
      });
    },
    hide() {
      running = false;
      cancelAnimationFrame(rafId);
      if (mode !== 'transition') { mode = 'idle'; if (!projected) unwarm(); }
    },
    enter({ onDone } = {}) {
      const gate = $('login-gate');
      const canAnimate = enabled && scene3d && !reduceMotion && gate?.classList.contains('lens-ready');
      if (!canAnimate) {
        const vpf = $('viewport'); if (vpf) { vpf.style.willChange = ''; vpf.style.transform = ''; }
        $('wall')?.classList.add('mw-preproject');
        gate?.classList.add('lens-fade-out');
        setTimeout(() => { gate?.classList.remove('lens-fade-out'); onDone && onDone(); project(); }, 450);
        return;
      }
      onDoneCb = onDone;
      mode = 'transition';
      // GPU modeste : la transition doit rester fluide → résolution un peu réduite pendant le mouvement
      const S3 = scene3d;
      S3.ovCleared = false; S3.half = false; S3.probeIn = 12;
      // coût réel mesuré sur l'écran de connexion trop élevé pour 60 i/s : définition un peu réduite
      // le temps du mouvement (invisible en plein mouvement), rétablie au prochain affichage
      if (S3.cost > 15) { S3.pr = Math.max(S3.prMin, S3.pr * Math.sqrt(14 / S3.cost)); S3.prReduced = true; applySize(); }
      projected = false;
      gate.classList.add('lens-pressed', 'lens-transition');
      const vpl = $('viewport'); if (vpl && vpl.style.willChange !== 'transform') { vpl.style.willChange = 'transform'; vpl.style.transform = 'scale(1.6)'; }
      $('wall')?.classList.add('mw-preproject');
      const skip = $('lens-skip'); if (skip) skip.removeAttribute('hidden');
      tTrans = performance.now(); Tcur = T_CLICK;
      startLoop();
    },
    skip() {
      if (mode !== 'transition') return;
      gateOff();
      finish();
    },
  };

  window.addEventListener('pointermove', (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  window.MWLensIntro = api;
})();
