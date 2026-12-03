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
  const dbg = { scale: 1, freeze: null }; // réglage manuel depuis la console (MWLensIntro._dbg)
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
    const main = mkRT(true, 4);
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
          for(int i=0;i<14;i++){float t=float(i)/13.;float sc=1.-uZoom*0.22*t*(0.35+length(d)*1.6);float w=1.-t*0.55;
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
      uGrain: { value: 0.035 }, uVig: { value: 0.5 }, uFocusR: { value: 0.3 }, uDof: { value: 0.8 }, uLift: { value: 1 },
    });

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
      downTo(main, D1); downTo(D1, D2); downTo(D2, D3); upTo(D3, null, DOF);
      downTo(main, B[0], true);
      for (let i = 1; i < B.length; i++) downTo(B[i - 1], B[i]);
      upTo(B[5], B[4], U[4]);
      for (let i = 3; i >= 0; i--) upTo(U[i + 1], B[i], U[i]);
      fin.uniforms.tScene.value = main.texture;
      fin.uniforms.tBlur.value = DOF.texture;
      fin.uniforms.tBloom.value = U[0].texture;
      pass(fin, null);
    }
    return { setSize, render, u: fin.uniforms, hdr };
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
    const post = makePost(THREE, renderer);
    const rng = mulberry32(2024);

    const scene = new THREE.Scene();
    // fond : brun très sombre, halos chauds diffus
    {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 576;
      const g = c.getContext('2d');
      g.fillStyle = '#030201'; g.fillRect(0, 0, 1024, 576);
      const blob = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 576); };
      blob(150, 40, 560, 'rgba(110,70,34,0.55)');
      blob(820, 70, 420, 'rgba(80,52,26,0.35)');
      blob(430, 320, 420, 'rgba(36,24,15,0.55)');
      blob(980, 560, 300, 'rgba(26,17,10,0.4)');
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
    const texBokeh = glowTex([[0, 'rgba(255,210,150,0.5)'], [0.72, 'rgba(255,200,140,0.42)'], [0.88, 'rgba(255,214,166,0.62)'], [1, 'rgba(255,200,140,0)']]);

    // matériaux
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd9d0c4, metalness: 1, roughness: 0.16, envMapIntensity: 1.35 });
    const darkChrome = new THREE.MeshStandardMaterial({ color: 0x5c534b, metalness: 1, roughness: 0.24, envMapIntensity: 1.2 });
    const blackMetal = new THREE.MeshStandardMaterial({ color: 0x0f0c0a, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe9b86a, metalness: 1, roughness: 0.2, emissive: 0x6a3e12, emissiveIntensity: 0.6, envMapIntensity: 1.3 });
    const glass = (o) => new THREE.MeshPhysicalMaterial(Object.assign({
      color: 0xffffff, metalness: 0, roughness: 0.035, transmission: 1, thickness: 0.35, ior: 1.5,
      envMapIntensity: 1.8, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 1,
      attenuationColor: new THREE.Color(0xffc68a), attenuationDistance: 2.2,
    }, o || {}));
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

    // bague frontale (chrome foncé, chanfrein poli) + filets dorés gravés
    lathe([[0.7, 0.03], [0.8, 0.06], [1.1, 0.06], [1.2, 0.0], [1.225, -0.12], [1.2, -0.3], [1.15, -0.35]], darkChrome);
    lathe([[BORE, -0.2], [0.69, 0.0], [0.71, 0.035]], chrome);
    body.add(ring(0.95, 0.008, 0.062, gold));
    body.add(ring(1.215, 0.007, -0.2, gold));
    // manchon de verre n°1 avec nervures internes visibles au travers
    tube(1.17, -0.36, -1.12, glass({ thickness: 0.22 }));
    tube(0.99, -0.36, -1.12, blackMetal.clone(), 128);
    [-0.55, -0.74, -0.93].forEach((z) => body.add(ring(1.03, 0.018, z, chrome)));
    body.add(ring(1.12, 0.032, -0.37, chrome));
    body.add(ring(1.12, 0.032, -1.11, chrome));
    // bague moletée + filet doré
    ridged(1.11, -1.14, -1.62, 0.03, 110, blackMetal);
    body.add(ring(1.11, 0.008, -1.64, gold));
    // manchon de verre n°2
    tube(1.05, -1.66, -2.4, glass({ thickness: 0.2 }));
    tube(0.88, -1.66, -2.4, blackMetal.clone(), 128);
    [-1.85, -2.05, -2.25].forEach((z) => body.add(ring(0.92, 0.016, z, chrome)));
    body.add(ring(1.0, 0.028, -1.67, chrome));
    // monture arrière
    lathe([[0.97, -2.42], [1.02, -2.46], [1.02, -2.7], [0.94, -2.75], [0.7, -2.75]], chrome);
    // alésage noir + chicanes concentriques (vue "dans le fût" du plan 03)
    tube(BORE, -0.2, -2.7, blackMetal.clone(), 96, THREE.BackSide);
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
    const front = new THREE.Mesh(capGeo, glass({ thickness: 0.12, iridescence: 0.75, iridescenceIOR: 1.55, roughness: 0.02, attenuationDistance: 6 }));
    front.position.z = 0.06 - capR; lens.add(front);
    const frontFres = new THREE.Mesh(capGeo, fresnel(0xffc27a, 2.4, 0.7)); frontFres.position.copy(front.position); lens.add(frontFres);
    // iris à 9 lamelles
    const blades = [];
    {
      const sh = new THREE.Shape();
      sh.moveTo(0, -0.05); sh.quadraticCurveTo(-0.45, -0.22, -0.98, -0.1); sh.lineTo(-0.98, 0.16);
      sh.quadraticCurveTo(-0.45, 0.16, 0, 0.22); sh.lineTo(0, -0.05);
      const bg = new THREE.ShapeGeometry(sh, 16);
      const bm = new THREE.MeshStandardMaterial({ color: 0x14110e, metalness: 0.8, roughness: 0.36, side: THREE.DoubleSide, envMapIntensity: 1.2 });
      const irisG = new THREE.Group(); irisG.position.z = -0.3; irisG.scale.setScalar(BORE / 0.745); body.add(irisG);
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
    const core1 = new THREE.Sprite(spriteMat(texGlow, { color: new THREE.Color(1.3, 0.85, 0.42), depthTest: false })); core1.position.z = -0.95; core1.renderOrder = 8; lens.add(core1);
    const core2 = new THREE.Sprite(spriteMat(texGlow, { color: new THREE.Color(1.8, 1.45, 1.0), depthTest: false })); core2.position.z = -0.6; core2.scale.set(0.55, 0.55, 1); core2.renderOrder = 9; lens.add(core2);
    const coreLight = new THREE.PointLight(0xff9a40, 1.4, 4.5, 2); coreLight.position.z = -0.4; lens.add(coreLight);

    /* ---------------- ANNEAUX DORÉS (plan 02) ---------------- */
    const ringsG = new THREE.Group(); ringsG.position.z = 0.08; lens.add(ringsG);
    const ringMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
    const frontRing = ring(0.8, 0.012, 0, ringMat(new THREE.Color(2.9, 1.7, 0.55))); ringsG.add(frontRing);
    const orbit = [];
    [[1.42, 0.007, Math.PI * 2, 0.3], [1.7, 0.005, 4.6, -0.2], [2.05, 0.008, Math.PI * 2, 0.14], [2.5, 0.005, 3.4, -0.1], [3.0, 0.006, Math.PI * 2, 0.07]]
      .forEach((d, i) => { const m = ring(d[0], d[1], 0, ringMat(new THREE.Color(2.3, 1.3, 0.42)), d[2]); ringsG.add(m); orbit.push({ m, r: d[0], speed: d[3], delay: i * 0.16 }); });
    const sparkles = [];
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Sprite(spriteMat(texDot, { opacity: 0, color: new THREE.Color(3, 2.4, 1.6) })); s.scale.set(0.14, 0.14, 1);
      ringsG.add(s); sparkles.push({ s, ring: i % 5, ph: rng() * 6.28, sp: 0.35 + rng() * 0.5 });
    }

    /* ---------------- PELLICULES ---------------- */
    function filmTexture(seed) {
      const r = mulberry32(seed);
      const W = 2048, H = 256;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      const base = x.createLinearGradient(0, 0, 0, H);
      base.addColorStop(0, 'rgba(44,32,22,0.97)'); base.addColorStop(0.5, 'rgba(22,16,12,0.94)'); base.addColorStop(1, 'rgba(44,32,22,0.97)');
      x.fillStyle = base; x.fillRect(0, 0, W, H);
      x.fillStyle = 'rgba(255,228,186,0.22)'; x.fillRect(0, 3, W, 2); x.fillRect(0, H - 5, W, 2);
      for (let f = 0; f < 8; f++) {
        const fx = f * 256 + 14, fy = 58, fw = 228, fh = 140;
        x.clearRect(fx, fy, fw, fh);
        const warm = r() < 0.75;
        const g = x.createLinearGradient(fx, fy, fx + fw * 0.6, fy + fh);
        g.addColorStop(0, warm ? `rgba(${104 + r() * 50 | 0},${66 + r() * 34 | 0},${34 + r() * 24 | 0},0.84)` : `rgba(52,60,${84 + r() * 34 | 0},0.82)`);
        g.addColorStop(1, `rgba(${22 + r() * 18 | 0},${16 + r() * 12 | 0},12,0.9)`);
        x.fillStyle = g; x.fillRect(fx, fy, fw, fh);
        for (let b = 0; b < 4; b++) {
          const bx = fx + r() * fw, by = fy + r() * fh, br = 14 + r() * 48;
          const gg = x.createRadialGradient(bx, by, 0, bx, by, br);
          gg.addColorStop(0, `rgba(255,${196 + r() * 50 | 0},${136 + r() * 60 | 0},${0.22 + r() * 0.3})`); gg.addColorStop(1, 'rgba(255,200,140,0)');
          x.fillStyle = gg; x.fillRect(fx, fy, fw, fh);
        }
        x.fillStyle = `rgba(12,9,7,${0.25 + r() * 0.3})`;
        const hy = fy + fh * (0.55 + r() * 0.2); x.fillRect(fx, hy, fw, fy + fh - hy);
        x.strokeStyle = 'rgba(255,232,196,0.3)'; x.lineWidth = 2; x.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
        x.fillStyle = 'rgba(255,214,160,0.38)'; x.font = 'bold 11px monospace'; x.fillText(`MEDIAWAN  ${5200 + f * 7 + (seed % 9)}`, fx + 6, 52);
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
        map: tex, transparent: true, alphaTest: 0.04, roughness: 0.26, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06,
        envMapIntensity: 1.3, side: THREE.DoubleSide, emissive: new THREE.Color(1, 0.74, 0.44), emissiveMap: tex, emissiveIntensity: 0.05,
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
    const slabGlass = glass({ thickness: 0.7, attenuationColor: new THREE.Color(0xffc080), attenuationDistance: 1.6, roughness: 0.04, envMapIntensity: 2.1 });
    const cubesG = new THREE.Group(); scene.add(cubesG);
    const cubes = [];
    // [x, y, z, largeur, phase]  — positions calées sur la planche (01/02) + 2 blocs qui frôlent la caméra en plongée
    [[-1.55, -1.25, 1.9, 0.95, 0.4], [1.6, 0.95, 0.9, 0.75, 1.7], [-2.45, 1.35, -1.2, 0.52, 3.1], [2.35, -1.45, -1.6, 0.5, 4.4],
      [0.2, 2.05, -3.2, 0.56, 5.2], [0.95, -0.62, 3.3, 0.42, 2.2], [-0.85, 0.72, 4.7, 0.36, 0.9]]
      .forEach((d) => {
        const g = new THREE.Group();
        const s = d[3];
        const geo = roundedBox(s, s * 1.22, s * 0.46, s * 0.08, 5);
        const outer = new THREE.Mesh(geo, slabGlass);
        const core = new THREE.Mesh(roundedBox(s * 0.34, s * 0.46, s * 0.08, s * 0.03, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.78, 0.26) }));
        core.position.set(-s * 0.08, -s * 0.12, 0);
        const edge = new THREE.Mesh(geo, fresnel(0xffcf98, 2.6, 1.1, 0)); edge.renderOrder = 4;
        const glow = new THREE.Sprite(spriteMat(texGlow, { opacity: 0.12, color: new THREE.Color(1.2, 0.8, 0.45) })); glow.scale.set(s * 1.5, s * 1.5, 1);
        g.add(core, outer, edge, glow);
        cubesG.add(g);
        cubes.push({ g, base: new THREE.Vector3(d[0], d[1], d[2]), ph: d[4] });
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
    addBeam(18, 2.2, -9.5, 6.4, -4.5, -0.5, 0.36);
    addBeam(16, 0.9, -9.0, 5.2, -3.0, -0.42, 0.3);
    addBeam(17, 3.2, -10.5, 7.8, -6.5, -0.6, 0.24);
    addBeam(14, 0.6, -8.5, 4.6, 1.2, -0.46, 0.12);
    const beamR = addBeam(15, 2.2, 10, 6.5, -5, Math.PI + 0.55, 0.0, new THREE.Color(1.0, 0.75, 0.45)); // faisceau droit (plan 02)

    const DN = 600;
    const dPos = new Float32Array(DN * 3);
    const dBase = [];
    for (let i = 0; i < DN; i++) dBase.push([rng() * 16 - 8, rng() * 9 - 4.5, rng() * 11 - 7, rng() * 6.28, 0.2 + rng() * 0.6]);
    const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dustMat = new THREE.PointsMaterial({ map: texDot, size: 0.04, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(1.6, 1.25, 0.8), opacity: 0.9 });
    scene.add(new THREE.Points(dGeo, dustMat));
    // poussière lumineuse dans les faisceaux
    const MN = 160, mPos = new Float32Array(MN * 3), mBase = [];
    for (let i = 0; i < MN; i++) { const t = rng(); mBase.push([-8 + t * 9 + (rng() - 0.5) * 1.6, 5.2 - t * 4.6 + (rng() - 0.5) * 1.4, -4 + rng() * 3, rng() * 6.28]); }
    const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    const moteMat = new THREE.PointsMaterial({ map: texDot, size: 0.075, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.6, 1.9, 1.1), opacity: 0.8 });
    scene.add(new THREE.Points(mGeo, moteMat));
    for (let i = 0; i < 28; i++) {
      const s = new THREE.Sprite(spriteMat(texBokeh, { opacity: 0.03 + rng() * 0.08, color: 0xffcf90 }));
      const sc = 0.4 + rng() * 1.3; s.scale.set(sc, sc, 1);
      s.position.set(rng() * 22 - 11, rng() * 12 - 6, -8 - rng() * 8); scene.add(s);
    }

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
      const mat = new THREE.MeshPhysicalMaterial({ color: 0xffe6c8, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, clearcoat: 1, depthWrite: false });
      const coreM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.58, 0.22), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4 });
      const edgeM = fresnel(0xffc98a, 2.8, 0.75, 0.02);
      const glowM = spriteMat(texGlow, { opacity: 0.12, color: new THREE.Color(1.0, 0.7, 0.4) });
      const g = new THREE.Group();
      const coreMesh = new THREE.Mesh(roundedBox(s * 0.34, s * 0.46, s * 0.08, s * 0.03, 2), coreM);
      coreMesh.position.set(-s * 0.08, -s * 0.12, 0);
      g.add(coreMesh, new THREE.Mesh(geo, mat), new THREE.Mesh(geo, edgeM));
      const gl = new THREE.Sprite(glowM); gl.scale.set(s * 1.5, s * 1.5, 1); g.add(gl);
      ovScene.add(g);
      ov.cubes.push({ g, from: new THREE.Vector3(d[0], d[1], 2.2), to: new THREE.Vector3(d[2], d[3], -0.4 - i * 0.35), mats: [mat, coreM, edgeM, glowM], base: [0.16, 0.4, 0.75, 0.12], ph: i * 1.3 });
    });
    [1.1, 1.6].forEach((r, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 12, 200), ringMat(new THREE.Color(1.0, 0.68, 0.3)));
      ovScene.add(m); ov.rings.push(m);
    });
    {
      const SN = 90, sp = new Float32Array(SN * 3);
      for (let i = 0; i < SN; i++) { const a = rng() * 6.28, r = 0.3 + rng() * 2.8; sp[i * 3] = Math.cos(a) * r * 1.6; sp[i * 3 + 1] = Math.sin(a) * r * 0.9; sp[i * 3 + 2] = rng() * 2 - 1; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      ov.sparks = new THREE.Points(g, new THREE.PointsMaterial({ map: texDot, size: 0.07, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffd9a0, opacity: 0 }));
      ovScene.add(ov.sparks);
    }

    return {
      THREE, renderer, post, scene, camera, lens, body, blades, core1, core2, coreMat, coreLight, glint,
      frontRing, orbit, sparkles, ribbons, ribbonsG, cubesG, cubes, beams, beamR, dPos, dBase, dGeo, DN, mPos, mBase, mGeo, MN,
      ovScene, ovCam, ov,
      v1: new THREE.Vector3(), v2: new THREE.Vector3(), v3: new THREE.Vector3(), v4: new THREE.Vector3(),
      w: 0, h: 0, pr: 1, prMax: 1.5, ft: 16, frames: 0,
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
    const w = window.innerWidth, h = window.innerHeight;
    if (w === scene3d.w && h === scene3d.h) return;
    const S = scene3d;
    S.w = w; S.h = h;
    // budget : ~2,4 Mpx rendus, ajusté ensuite selon la fluidité réelle
    S.prMax = Math.max(0.6, Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2.4e6 / Math.max(1, w * h))));
    S.pr = Math.min(S.pr || S.prMax, S.prMax);
    if (!S.sized) { S.pr = S.prMax * 0.9; S.sized = true; }
    S.camera.aspect = w / h; S.camera.updateProjectionMatrix();
    S.ovCam.aspect = w / h; S.ovCam.updateProjectionMatrix();
    applySize();
  }
  // résolution adaptative : seulement sur l'écran de connexion (jamais pendant la transition)
  function adaptQuality(dt) {
    const S = scene3d;
    S.ft = S.ft * 0.92 + dt * 0.08;
    if (mode !== 'ambient' || ++S.frames % 40) return;
    if (S.ft > 21 && S.pr > 0.6) { S.pr = Math.max(0.6, S.pr * 0.86); applySize(); }
    else if (S.ft < 13 && S.pr < S.prMax) { S.pr = Math.min(S.prMax, S.pr * 1.07); applySize(); }
  }

  /* -------------------------------------------------------------------------
     Image principale. T = temps "vidéo", tr = temps réel continu.
     ----------------------------------------------------------------------- */
  function renderFrame(T, tr) {
    const S = scene3d;
    const w = S.w, h = S.h, aspect = w / h;
    const narrow = aspect < 1.05 || w <= 560;
    const intro = sstep(0.1, 2.2, tr);

    const halfW = 9.5 * Math.tan((15 * Math.PI) / 180) * aspect;
    const restX = narrow ? 0.2 : clamp(-0.32 * halfW, -2.4, -1.2);
    const restY = narrow ? 2.5 : 0.0;
    const restZ = narrow ? -7 : 0;
    const yaw = narrow ? 0.5 : 0.72;

    const k = sstep(T_CLICK, T_CLICK + 0.6, T);
    pointer.sx += (pointer.x - pointer.sx) * 0.05;
    pointer.sy += (pointer.y - pointer.sy) * 0.05;
    const px = pointer.sx * (1 - k), py = pointer.sy * (1 - k);

    // caméra : légère poussée à l'ouverture, dolly au pivot, plongée power4.in
    const cp = kf(T, [[3.9, [0, 0, 9.5]], [4.4, [0, 0.02, 9.35], 'sine.inOut'], [7.9, [0, 0, 6.6]], [9.4, [0, 0, 4.0]], [11.1, [0, 0, 0.12], 'power4.in']]);
    const introPush = (1 - EASE['power3.out'](clamp(tr / 2.6, 0, 1))) * 1.1 * (1 - k);
    S.camera.position.set(cp[0] + px * 0.35 + Math.sin(tr * 0.21) * 0.06 * (1 - k), cp[1] - py * 0.22 + Math.sin(tr * 0.17) * 0.04 * (1 - k), cp[2] + introPush);
    S.camera.lookAt(px * 0.12, -py * 0.08, 0);
    S.camera.updateMatrixWorld();

    const lp = kf(T, [[4.4, [restX, restY, restZ]], [7.8, [0, 0, 0]]]);
    S.lens.position.set(lp[0], lp[1], lp[2]);
    const sway = (1 - k) * Math.sin(tr * 0.33) * 0.06;
    const lr = kf(T, [[3.9, [-0.12, yaw, 0.06]], [4.4, [-0.12, yaw - 0.02, 0.06], 'sine.inOut'], [7.6, [0.03, 0.12, 0]], [9.0, [0, 0, 0]]]);
    S.lens.rotation.set(lr[0] + sway * 0.4, lr[1] + sway, lr[2]);
    S.body.rotation.z = tr * 0.05 + kf(T, [[4.4, 0], [9.2, 1.0]]);

    // reflets mobiles sur le verre
    S.glint.position.set(S.lens.position.x + Math.cos(tr * 0.55) * 2.0, S.lens.position.y + 1.3 + Math.sin(tr * 0.4) * 0.6, S.lens.position.z + 2.2);
    S.glint.intensity = 3.2 * intro;

    const rp = kf(T, [[4.9, 0], [7.3, 1, 'power3.out']]);
    const shot3 = kf(T, [[8.4, 0], [9.4, 1, 'power2.out']]);
    S.frontRing.material.opacity = (0.25 + 0.75 * Math.max(rp, shot3)) * intro;
    S.frontRing.scale.setScalar(1 + 0.02 * Math.sin(tr * 2));
    S.orbit.forEach((o, i) => {
      const p = clamp((rp * 2.4 - o.delay * 2.4) / 1.2, 0, 1);
      const pe = EASE['power3.out'](p);
      o.m.material.opacity = pe * (0.9 - i * 0.1);
      o.m.scale.setScalar(0.55 + 0.45 * pe);
      o.m.rotation.z = tr * o.speed + i;
      o.m.rotation.x = Math.sin(tr * 0.4 + i) * 0.05 * (1 - shot3);
    });
    S.sparkles.forEach((sp) => {
      const o = S.orbit[sp.ring];
      const a = sp.ph + tr * sp.sp + o.m.rotation.z;
      const R = o.r * o.m.scale.x;
      sp.s.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      sp.s.material.opacity = o.m.material.opacity * (0.55 + 0.45 * Math.sin(tr * 5 + sp.ph));
    });

    const iris = kf(T, [[8.7, 0], [9.55, 1, 'power2.out']]);
    const ap = 0.34 + 0.66 * iris;
    S.blades.forEach((b) => { b.rotation.z = -0.05 - ap * 1.12; });
    const coreI = intro * kf(T, [[3.9, 1.0], [4.2, 1.0], [6.6, 1.5], [8.6, 1.9], [9.6, 1.2]]) * (0.92 + 0.08 * Math.sin(tr * 1.7));
    S.core1.material.opacity = clamp(coreI * 0.7, 0, 1);
    S.core1.scale.setScalar(1.5 + coreI * 0.5);
    S.core2.material.opacity = clamp(coreI * 0.55, 0, 1);
    S.coreMat.color.setRGB(3.4 * coreI, 1.7 * coreI, 0.55 * coreI);
    S.coreLight.intensity = 0.4 + coreI * 0.8;

    S.ribbons.forEach((r) => r.update(tr));
    S.ribbonsG.rotation.z = tr * 0.03;
    S.cubesG.position.copy(S.lens.position).multiplyScalar(0.85);
    S.cubes.forEach((c) => {
      c.g.position.set(c.base.x, c.base.y + Math.sin(tr * 0.5 + c.ph) * 0.08, c.base.z);
      c.g.rotation.set(0.35 + Math.sin(tr * 0.21 + c.ph) * 0.35, 0.5 + tr * 0.12 + c.ph * 0.7, 0.15 + Math.sin(tr * 0.17 + c.ph) * 0.2);
    });
    const beamK = intro * (1 - 0.6 * shot3);
    S.beams.forEach((b) => { b.material.uniforms.uTime.value = tr; b.material.uniforms.uK.value = beamK * (0.9 + 0.1 * Math.sin(tr * 0.7 + b.position.y)); });
    S.beamR.material.uniforms.uOp.value = 0.35 * sstep(4.6, 6.6, T);
    for (let i = 0; i < S.DN; i++) {
      const d = S.dBase[i];
      S.dPos[i * 3] = d[0] + Math.sin(tr * 0.3 * d[4] + d[3]) * 0.25;
      S.dPos[i * 3 + 1] = ((d[1] + tr * 0.05 * d[4] + 4.5) % 9) - 4.5;
      S.dPos[i * 3 + 2] = d[2] + Math.cos(tr * 0.25 + d[3]) * 0.2;
    }
    S.dGeo.attributes.position.needsUpdate = true;
    for (let i = 0; i < S.MN; i++) {
      const d = S.mBase[i];
      S.mPos[i * 3] = d[0] + Math.sin(tr * 0.22 + d[3]) * 0.3;
      S.mPos[i * 3 + 1] = d[1] + Math.sin(tr * 0.17 + d[3] * 1.3) * 0.25;
      S.mPos[i * 3 + 2] = d[2];
    }
    S.mGeo.attributes.position.needsUpdate = true;

    // post-production
    const U = S.post.u;
    S.v4.copy(S.lens.position).project(S.camera);
    U.uFocus.value.set(S.v4.x * 0.5 + 0.5, S.v4.y * 0.5 + 0.5);
    const zoom = kf(T, [[9.6, 0], [10.95, 1, 'power3.in'], [11.15, 1]]);
    U.uFocusR.value = narrow ? 0.34 : 0.3 + 0.12 * k;
    U.uDof.value = 0.85 * (1 - sstep(8.6, 9.8, T));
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
      S.v1.set(0, 0, 0.04); S.lens.localToWorld(S.v1);
      S.v2.set(BORE, 0, 0.04); S.lens.localToWorld(S.v2);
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
    const fade = sstep(0, 0.06, u) * (1 - sstep(0.5, 1, u));
    const e = EASE['power2.out'](u);
    S.ov.cubes.forEach((c) => {
      c.g.position.lerpVectors(c.from, c.to, e);
      c.g.rotation.set(0.4 + tr * 0.3 + c.ph, 0.6 + tr * 0.4 + c.ph, 0.2 + tr * 0.1);
      c.mats.forEach((m, i) => { m.opacity = c.base[i] * fade; if (m.uniforms) m.uniforms.uOp.value = fade; });
    });
    S.ov.rings.forEach((m, i) => {
      const s = 0.7 + e * (2.4 + i * 0.8);
      m.scale.set(s, s, s); m.rotation.z = tr * (0.3 - i * 0.5);
      m.material.opacity = fade * (0.6 - i * 0.2);
    });
    S.ov.sparks.material.opacity = fade * 0.9;
    S.ov.sparks.scale.setScalar(0.8 + e * 0.9);
    S.renderer.setRenderTarget(null);
    S.renderer.setClearColor(0x000000, 0);
    S.renderer.clear();
    S.renderer.render(S.ovScene, S.ovCam);
  }

  /* ------------------------------------------------------------------------- */
  function applyDomTimeline(T) {
    const vp = $('viewport');
    if (vp && mode === 'transition') {
      const s = kf(T, [[9.4, 1.6], [11.05, 1.07, 'power3.in'], [12.45, 1.0, 'power2.out']]);
      vp.style.transform = `scale(${s})`;
      const dim = $('lens-dim');
      if (dim) dim.style.opacity = String(kf(T, [[9.7, 0.2], [11.2, 0, 'power2.inOut']]));
    }
    // plan 02 : la carte recule en perspective et reste visible, puis s'efface avant la plongée
    const card = document.querySelector('#login-gate .login-card');
    if (card && mode === 'transition') {
      const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 1.05 || window.innerWidth <= 560;
      const u = kf(T, [[4.45, 0], [7.6, 1, 'power3.inOut']]);
      if (narrow) {
        card.style.transform = `translate3d(0, ${460 * u}px, ${-520 * u}px) rotateX(${32 * u}deg)`;
        card.style.opacity = String(1 - kf(T, [[4.5, 0], [6.1, 1, 'power2.in']]));
      } else {
        card.style.transform = `translate3d(${170 * u}px, 0, ${-380 * u}px) rotateY(${-36 * u}deg)`;
        card.style.opacity = String((1 - 0.45 * u) * (1 - kf(T, [[8.5, 0], [9.3, 1, 'power2.in']])));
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
    const tr = (now - tStart) / 1000;
    let T = T_CLICK;
    if (mode === 'transition') {
      T = dbg.freeze != null ? dbg.freeze : T_CLICK + (now - tTrans) / 1000 * dbg.scale;
      if (T >= T_GATE_OFF && !$('login-gate').classList.contains('lens-overlay')) gateOff();
      if (T >= T_PROJECT && !projected) project();
      if (T >= T_END) { finish(); return; }
    }
    resize();
    if (scene3d) {
      adaptQuality(dt);
      if (T < T_GATE_OFF) renderFrame(T, tr); else renderOverlay(T, tr);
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
    // chaque élément apparaît au moment exact où la ligne néon passe sur son bord haut
    const SCAN_Y0 = 50, SCAN_DY = 654, SCAN_TRAVEL = 1.2; // mêmes valeurs que #mw-scan dans index.html
    const targets = wall.querySelectorAll(':scope > .wall-header, :scope > .api-float-card, .portrait-card, .radar-actions-row');
    if (canvas) {
      const cRect = canvas.getBoundingClientRect();
      const k = cRect.height / 893 || 1;
      targets.forEach((el) => {
        const y = (el.getBoundingClientRect().top - cRect.top) / k;
        const f = clamp((y - SCAN_Y0) / SCAN_DY, 0, 1);
        el.style.animationDelay = (f * SCAN_TRAVEL).toFixed(3) + 's';
      });
    }
    wall.classList.remove('mw-projecting'); void wall.offsetWidth;
    if (scan) { scan.classList.remove('run'); void scan.offsetWidth; scan.classList.add('run'); }
    wall.classList.add('mw-projecting');
    setTimeout(() => {
      wall.classList.remove('mw-projecting');
      targets.forEach((el) => { el.style.animationDelay = ''; });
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
    const vp = $('viewport');
    if (vp) { vp.style.transform = ''; vp.style.willChange = ''; }
    if (!projected) project();
    mode = 'idle';
    const gate = $('login-gate');
    gate?.classList.add('lens-done');
    gate?.classList.remove('lens-transition', 'lens-overlay');
    $('lens-skip')?.setAttribute('hidden', '');
    const cb = onDoneCb; onDoneCb = null;
    cb && cb();
  }

  function startLoop() {
    if (running) return;
    running = true;
    tStart = performance.now(); lastNow = 0;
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
    const card = document.querySelector('#login-gate .login-card');
    if (card) { card.style.transform = ''; card.style.opacity = ''; card.style.visibility = ''; }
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
  }
  function unwarm() {
    const vp = $('viewport');
    if (vp) { vp.style.willChange = ''; vp.style.transform = ''; }
    $('wall')?.classList.remove('mw-preproject');
  }

  /* =========================== API publique ============================== */
  const api = {
    _dbg: dbg,
    show() {
      resetDom();
      mode = 'ambient';
      if (!enabled || !webglOk()) { $('login-gate')?.classList.add('lens-fallback'); return; }
      loadThree().then((ok) => {
        if (!ok) { $('login-gate')?.classList.add('lens-fallback'); return; }
        if (!scene3d) {
          try { scene3d = buildScene(); } catch (err) { console.warn('[lens-intro]', err); $('login-gate')?.classList.add('lens-fallback'); return; }
        }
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
      projected = false;
      gate.classList.add('lens-pressed', 'lens-transition');
      const vpl = $('viewport'); if (vpl && vpl.style.willChange !== 'transform') { vpl.style.willChange = 'transform'; vpl.style.transform = 'scale(1.6)'; }
      $('wall')?.classList.add('mw-preproject');
      const skip = $('lens-skip'); if (skip) skip.removeAttribute('hidden');
      tTrans = performance.now();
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
