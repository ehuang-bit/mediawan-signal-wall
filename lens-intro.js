/* =============================================================================
   MEDIAWAN — Intro "Transition 3D optique"
   Écran de connexion avec objectif 3D (Three.js), puis plongée dans la lentille
   jusqu'au Signal Wall.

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
     Timeline (secondes, même échelle que la vidéo) :
     3.9  clic "Accéder au Radar"     4.45 la carte recule en 3D
     4.9  anneaux dorés               7.8  objectif centré
     8.7  l'iris s'ouvre              9.4  plongée (power4.in)
     11.1 traversée de la lentille    11.3 projection du Signal Wall
     ------------------------------------------------------------------------- */
  const T_CLICK = 3.9;
  const T_GATE_OFF = 11.15;
  const T_PROJECT = 11.3;
  const T_END = 12.6;

  let scene3d = null;          // objets Three.js, créés à la demande
  let threeLoading = null;
  let rafId = 0;
  let running = false;
  let mode = 'idle';           // idle | ambient | transition
  let tStart = 0, tTrans = 0;
  let onDoneCb = null;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  function loadThree() {
    if (window.THREE) return Promise.resolve(true);
    if (threeLoading) return threeLoading;
    threeLoading = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = THREE_SRC;
      s.async = true;
      s.onload = () => resolve(!!window.THREE);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
    return threeLoading;
  }

  function webglOk() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch { return false; }
  }

  /* ========================================================================= */
  function buildScene() {
    const THREE = window.THREE;
    const canvas = $('lens-gl');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const rng = mulberry32(1234);

    const scene = new THREE.Scene();
    const bgC = document.createElement('canvas');
    bgC.width = 960; bgC.height = 540;
    {
      const g = bgC.getContext('2d');
      g.fillStyle = '#050403'; g.fillRect(0, 0, 960, 540);
      const blob = (x, y, r, c) => {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 960, 540);
      };
      blob(180, 40, 620, 'rgba(120,78,38,0.62)');
      blob(760, 60, 420, 'rgba(90,58,28,0.38)');
      blob(480, 300, 380, 'rgba(40,28,18,0.5)');
      blob(900, 520, 300, 'rgba(30,20,12,0.35)');
    }
    const bgTex = new THREE.CanvasTexture(bgC);
    bgTex.encoding = THREE.sRGBEncoding;
    scene.background = bgTex;

    const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 100);

    // environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x020202);
    const strip = (w, h, col, pos) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
      m.position.set(pos[0], pos[1], pos[2]); m.lookAt(0, 0, 0); envScene.add(m);
    };
    strip(9, 4, new THREE.Color(6, 3.8, 1.8), [-6, 7, 5]);
    strip(1.4, 9, new THREE.Color(3.4, 2.1, 1.0), [8, 1, 3]);
    strip(9, 0.9, new THREE.Color(0.55, 0.62, 0.8), [0, 4, -8]);
    strip(3, 3, new THREE.Color(1.4, 0.8, 0.35), [4, -5, 6]);
    strip(0.8, 6, new THREE.Color(2.2, 1.5, 0.8), [-8, -1, -2]);
    scene.environment = pmrem.fromScene(envScene, 0.03).texture;

    const key = new THREE.DirectionalLight(0xffd2a0, 2.6); key.position.set(-5, 6, 6); scene.add(key);
    const fill = new THREE.DirectionalLight(0x8090b0, 0.35); fill.position.set(6, -2, 3); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffb070, 1.8); rim.position.set(4, 3, -6); scene.add(rim);
    scene.add(new THREE.AmbientLight(0xffe0c0, 0.08));

    // textures
    const glowTex = (stops) => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      stops.forEach((s) => gr.addColorStop(s[0], s[1]));
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
    };
    const texGlow = glowTex([[0, 'rgba(255,240,210,1)'], [0.12, 'rgba(255,200,120,0.9)'], [0.4, 'rgba(255,150,60,0.32)'], [1, 'rgba(255,120,40,0)']]);
    const texDot = glowTex([[0, 'rgba(255,240,215,1)'], [0.3, 'rgba(255,210,150,0.6)'], [1, 'rgba(255,180,100,0)']]);
    const texBokeh = glowTex([[0, 'rgba(255,210,150,0.55)'], [0.75, 'rgba(255,200,140,0.45)'], [0.9, 'rgba(255,210,160,0.6)'], [1, 'rgba(255,200,140,0)']]);

    function filmTexture(seed) {
      const r = mulberry32(seed);
      const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
      const x = c.getContext('2d');
      x.fillStyle = 'rgba(16,13,11,0.95)'; x.fillRect(0, 0, 2048, 256);
      x.fillStyle = 'rgba(255,236,210,0.14)'; x.fillRect(0, 4, 2048, 2); x.fillRect(0, 250, 2048, 2);
      for (let f = 0; f < 8; f++) {
        const fx = f * 256 + 16;
        const gr = x.createLinearGradient(fx, 52, fx + 224, 204);
        const warm = r() * 40;
        gr.addColorStop(0, `rgba(${46 + warm},${36 + warm * 0.7},${28 + warm * 0.4},0.8)`);
        gr.addColorStop(1, `rgba(${22 + warm * 0.3},${18 + warm * 0.2},15,0.9)`);
        x.fillStyle = gr; x.fillRect(fx, 52, 224, 152);
        for (let b = 0; b < 3; b++) {
          const bx = fx + 20 + r() * 184, by = 70 + r() * 116, br = 14 + r() * 40;
          const g2 = x.createRadialGradient(bx, by, 0, bx, by, br);
          g2.addColorStop(0, `rgba(255,${200 + r() * 40},${150 + r() * 50},${0.12 + r() * 0.2})`);
          g2.addColorStop(1, 'rgba(255,200,140,0)');
          x.fillStyle = g2; x.fillRect(fx, 52, 224, 152);
        }
        x.strokeStyle = 'rgba(255,225,180,0.22)'; x.lineWidth = 2; x.strokeRect(fx, 52, 224, 152);
      }
      x.globalCompositeOperation = 'destination-out';
      x.fillStyle = '#000';
      for (let i = 0; i < 64; i++) for (const y of [14, 218]) { x.beginPath(); x.roundRect ? x.roundRect(i * 32 + 8, y, 16, 24, 4) : x.rect(i * 32 + 8, y, 16, 24); x.fill(); }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
      return t;
    }

    // materials
    const metalDark = new THREE.MeshStandardMaterial({ color: 0x2b2420, metalness: 1, roughness: 0.42, envMapIntensity: 1.15 });
    const metalBlack = new THREE.MeshStandardMaterial({ color: 0x100d0b, metalness: 0.85, roughness: 0.48, envMapIntensity: 0.9 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xcfc4b6, metalness: 1, roughness: 0.24, envMapIntensity: 1.25 });
    const goldM = new THREE.MeshStandardMaterial({ color: 0xe3b66c, metalness: 1, roughness: 0.3, emissive: 0x3a2208, emissiveIntensity: 0.6 });
    const fresnelMat = (color, power, intensity, base) => new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uPow: { value: power }, uInt: { value: intensity }, uBase: { value: base || 0 } },
      vertexShader: 'varying vec3 vN;varying vec3 vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'uniform vec3 uColor;uniform float uPow;uniform float uInt;uniform float uBase;varying vec3 vN;varying vec3 vV;void main(){float d=abs(dot(normalize(vN),normalize(vV)));float f=pow(clamp(1.-d,0.,1.),uPow);gl_FragColor=vec4(uColor*(uBase+f*uInt),1.);}',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });

    // lens
    const lens = new THREE.Group(); scene.add(lens);
    const body = new THREE.Group(); lens.add(body);
    const lathe = (profile, mat) => {
      const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), 180);
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, mat); body.add(m); return m;
    };
    const ridged = (r0, z0, z1, depth, count, mat) => {
      const g = new THREE.CylinderGeometry(r0, r0, z1 - z0, 720, 1, true);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const s = Math.sin(Math.atan2(z, x) * count);
        const k = r0 + depth * (s > 0 ? Math.min(1, s * 3) : Math.max(-1, s * 3)) * 0.5;
        const l = Math.hypot(x, z);
        p.setX(i, (x / l) * k); p.setZ(i, (z / l) * k);
      }
      g.computeVertexNormals(); g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, mat); m.position.z = (z0 + z1) / 2; body.add(m); return m;
    };
    const torus = (r, tube, z, mat, arc) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 20, 240, arc || Math.PI * 2), mat);
      m.position.z = z; return m;
    };
    lathe([[0.7, -2.78], [0.86, -2.78], [0.86, -2.5], [0.7, -2.5]], chrome);
    lathe([[0.88, -2.52], [0.94, -2.46], [0.94, -2.02], [0.88, -1.98]], metalDark);
    ridged(1.0, -1.96, -1.26, 0.03, 90, metalBlack);
    body.add(torus(1.0, 0.012, -1.22, goldM));
    body.add(torus(1.0, 0.012, -1.98, goldM));
    lathe([[0.96, -1.22], [0.985, -1.17], [0.985, -0.9], [0.96, -0.87]], chrome);
    ridged(1.045, -0.86, -0.54, 0.024, 120, metalBlack);
    body.add(torus(1.05, 0.01, -0.52, goldM));
    lathe([[1.04, -0.52], [1.12, -0.44], [1.145, -0.1], [1.1, -0.01], [0.98, 0.02], [0.88, -0.03], [0.8, -0.09], [0.745, -0.14]], metalDark);
    body.add(torus(1.13, 0.008, -0.26, goldM));
    {
      const boreMat = metalBlack.clone(); boreMat.side = THREE.BackSide;
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.745, 0.745, 2.6, 96, 1, true), boreMat);
      bore.geometry.rotateX(Math.PI / 2); bore.position.z = -1.44; body.add(bore);
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(1.27, 1.27, 1.5, 128, 1, true), fresnelMat(0xffc788, 2.6, 0.75, 0));
      shell.geometry.rotateX(Math.PI / 2); shell.position.z = -1.0; body.add(shell);
      body.add(torus(1.27, 0.035, -0.25, fresnelMat(0xffd09a, 1.6, 1.4)));
      body.add(torus(1.27, 0.035, -1.75, fresnelMat(0xffd09a, 1.6, 1.1)));
      body.add(torus(1.21, 0.05, -0.02, fresnelMat(0xffcf96, 1.8, 1.2)));
    }
    const capR = 1.2, capA = Math.asin(0.745 / capR);
    const capGeo = new THREE.SphereGeometry(capR, 120, 32, 0, Math.PI * 2, 0, capA);
    capGeo.rotateX(Math.PI / 2);
    const capZ = -0.14 - capR * Math.cos(capA);
    const glassCap = new THREE.Mesh(capGeo, new THREE.MeshPhysicalMaterial({
      color: 0x0d0a08, roughness: 0.03, transparent: true, opacity: 0.32, envMapIntensity: 2.4,
      clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.7, iridescenceIOR: 1.6, depthWrite: false,
    }));
    glassCap.position.z = capZ; glassCap.renderOrder = 5; lens.add(glassCap);
    const capFres = new THREE.Mesh(capGeo, fresnelMat(0xffb868, 2.2, 0.9));
    capFres.position.z = capZ; capFres.renderOrder = 6; lens.add(capFres);
    [-0.5, -0.9, -1.35, -1.8].forEach((z, i) => {
      const r = 0.7 - i * 0.04;
      const g = new THREE.SphereGeometry(1.0, 80, 20, 0, Math.PI * 2, 0, Math.asin(r));
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, fresnelMat(0xffb060, 2.0, 0.55 - i * 0.08));
      m.position.z = z - Math.cos(Math.asin(r)); body.add(m);
      body.add(torus(r + 0.02, 0.012, z, chrome));
    });
    // iris
    const blades = [];
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, -0.05);
    bladeShape.quadraticCurveTo(-0.45, -0.22, -0.98, -0.1);
    bladeShape.lineTo(-0.98, 0.16);
    bladeShape.quadraticCurveTo(-0.45, 0.16, 0, 0.22);
    bladeShape.lineTo(0, -0.05);
    const bladeGeo = new THREE.ShapeGeometry(bladeShape, 16);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x16120f, metalness: 0.8, roughness: 0.38, side: THREE.DoubleSide, envMapIntensity: 1.2 });
    const irisG = new THREE.Group(); irisG.position.z = -0.32; body.add(irisG);
    for (let i = 0; i < 9; i++) {
      const phi = (i / 9) * Math.PI * 2;
      const piv = new THREE.Group();
      piv.position.set(Math.cos(phi) * 0.74, Math.sin(phi) * 0.74, i * 0.0025);
      piv.rotation.z = phi;
      const b = new THREE.Mesh(bladeGeo, bladeMat); piv.add(b); irisG.add(piv); blades.push(b);
    }
    const spriteMat = (map, extra) => new THREE.SpriteMaterial(Object.assign({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }, extra || {}));
    const core1 = new THREE.Sprite(spriteMat(texGlow)); core1.position.z = -0.9; lens.add(core1);
    const core2 = new THREE.Sprite(spriteMat(texGlow, { color: 0xfff2dc })); core2.position.z = -0.6; core2.scale.set(0.7, 0.7, 1); lens.add(core2);
    const coreLight = new THREE.PointLight(0xff9a40, 1.2, 4.5, 2); coreLight.position.z = -0.45; lens.add(coreLight);

    // gold rings
    const ringsG = new THREE.Group(); ringsG.position.z = 0.03; lens.add(ringsG);
    const ringMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
    const frontRing = torus(0.8, 0.013, 0, ringMat(new THREE.Color(1.6, 1.1, 0.55))); ringsG.add(frontRing);
    const orbit = [];
    [[1.36, 0.006, Math.PI * 2, 0.35], [1.62, 0.0045, 4.4, -0.22], [1.98, 0.007, Math.PI * 2, 0.16], [2.4, 0.004, 3.2, -0.12], [2.85, 0.0055, Math.PI * 2, 0.08]]
      .forEach((d, i) => {
        const m = torus(d[0], d[1], 0, ringMat(new THREE.Color(1.3, 0.92, 0.5)), d[2]);
        ringsG.add(m); orbit.push({ m, r: d[0], speed: d[3], delay: i * 0.18 });
      });
    const sparkles = [];
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(spriteMat(texDot, { opacity: 0 })); s.scale.set(0.12, 0.12, 1);
      ringsG.add(s); sparkles.push({ s, ring: i % 5, ph: rng() * 6.28, sp: 0.4 + rng() * 0.5 });
    }

    // film ribbons
    function makeRibbon(N, width, path, rep, seed) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array((N + 1) * 6);
      const uv = new Float32Array((N + 1) * 4);
      const idx = [];
      for (let i = 0; i <= N; i++) {
        uv[i * 4] = (i / N) * rep; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = (i / N) * rep; uv[i * 4 + 3] = 1;
        if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const tex = filmTexture(seed);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: tex, transparent: true, alphaTest: 0.02, metalness: 0.75, roughness: 0.3, envMapIntensity: 1.2,
        side: THREE.DoubleSide, emissive: 0xffc890, emissiveMap: tex, emissiveIntensity: 0.05,
      }));
      const P = new THREE.Vector3(), P2 = new THREE.Vector3(), Tn = new THREE.Vector3(), S = new THREE.Vector3(), ref = new THREE.Vector3();
      return {
        mesh,
        update(t) {
          for (let i = 0; i <= N; i++) {
            const s = i / N;
            path(s, t, P, ref); path(s + 0.002, t, P2, null);
            Tn.subVectors(P2, P).normalize();
            S.copy(ref).addScaledVector(Tn, -ref.dot(Tn)).normalize().multiplyScalar(width / 2);
            pos[i * 6] = P.x + S.x; pos[i * 6 + 1] = P.y + S.y; pos[i * 6 + 2] = P.z + S.z;
            pos[i * 6 + 3] = P.x - S.x; pos[i * 6 + 4] = P.y - S.y; pos[i * 6 + 5] = P.z - S.z;
          }
          geo.attributes.position.needsUpdate = true;
          geo.computeVertexNormals(); geo.computeBoundingSphere();
          tex.offset.x = -t * 0.06;
        },
      };
    }
    const helix = (a0, turns, rA, rB, zA, zB, wob, twist, tw0) => (s, t, out, ref) => {
      const a = a0 + s * turns * Math.PI * 2 + t * 0.05;
      const r = rA + (rB - rA) * s + wob * Math.sin(s * 7 + t * 0.6);
      const z = zA + (zB - zA) * s + wob * 0.8 * Math.sin(s * 5.3 + t * 0.45 + 1.3);
      out.set(Math.cos(a) * r, Math.sin(a) * r, z);
      if (ref) {
        const tw = tw0 + s * twist + Math.sin(t * 0.3 + s * 3) * 0.25;
        ref.set(Math.cos(a) * Math.sin(tw), Math.sin(a) * Math.sin(tw), Math.cos(tw));
      }
    };
    const ribbonsG = new THREE.Group(); lens.add(ribbonsG);
    const ribbons = [
      makeRibbon(420, 0.36, helix(-2.2, 0.95, 1.55, 1.75, -2.9, 0.9, 0.18, 2.2, 0.3), 9, 11),
      makeRibbon(420, 0.3, helix(1.2, 0.8, 2.6, 1.45, -4.2, -0.6, 0.22, 3.0, 1.1), 8, 23),
      makeRibbon(360, 0.32, helix(3.9, 0.55, 1.5, 3.4, 0.4, -3.4, 0.2, -2.4, 0.6), 7, 37),
    ];
    ribbons.forEach((r) => ribbonsG.add(r.mesh));

    // glass cubes
    const roundedBox = (size, r, seg) => {
      const g = new THREE.BoxGeometry(size, size, size, seg, seg, seg);
      const p = g.attributes.position, n = g.attributes.normal;
      const v = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
      const h = size / 2 - r;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        c.set(clamp(v.x, -h, h), clamp(v.y, -h, h), clamp(v.z, -h, h));
        d.subVectors(v, c);
        if (d.lengthSq() > 1e-10) { d.normalize(); v.copy(c).addScaledVector(d, r); p.setXYZ(i, v.x, v.y, v.z); n.setXYZ(i, d.x, d.y, d.z); }
      }
      return g;
    };
    const cubesG = new THREE.Group(); scene.add(cubesG);
    const cubes = [];
    [[-1.05, -0.95, 1.45, 0.66, 0.4], [1.35, 0.78, 1.05, 0.56, 1.7], [-2.3, 1.15, -1.0, 0.42, 3.1], [2.1, -1.45, -1.6, 0.38, 4.4], [-0.5, 1.9, -3.4, 0.5, 5.2]]
      .forEach((d) => {
        const g = new THREE.Group();
        const geo = roundedBox(d[3], d[3] * 0.1, 6);
        const outer = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
          color: 0xffe2c0, roughness: 0.05, transparent: true, opacity: 0.1, envMapIntensity: 1.7,
          clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false,
        }));
        outer.renderOrder = 3;
        const inner = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.13, 0.08, 0.035), side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        const edge = new THREE.Mesh(geo, fresnelMat(0xffcf96, 3.2, 1.25, 0)); edge.renderOrder = 4;
        const glow = new THREE.Sprite(spriteMat(texGlow, { opacity: 0.22 })); glow.scale.set(d[3] * 1.15, d[3] * 1.15, 1);
        g.add(inner, outer, edge, glow);
        cubesG.add(g);
        cubes.push({ g, base: new THREE.Vector3(d[0], d[1], d[2]), ph: d[4] });
      });

    // dust & bokeh
    const DN = 520;
    const dPos = new Float32Array(DN * 3);
    const dBase = [];
    for (let i = 0; i < DN; i++) dBase.push([rng() * 16 - 8, rng() * 9 - 4.5, rng() * 11 - 7, rng() * 6.28, 0.2 + rng() * 0.6]);
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    scene.add(new THREE.Points(dGeo, new THREE.PointsMaterial({ map: texDot, size: 0.045, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffd9a0, opacity: 0.85 })));
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Sprite(spriteMat(texBokeh, { opacity: 0.05 + rng() * 0.14, color: 0xffcf90 }));
      const sc = 0.4 + rng() * 1.2; s.scale.set(sc, sc, 1);
      s.position.set(rng() * 22 - 11, rng() * 12 - 6, -8 - rng() * 8);
      scene.add(s);
    }

    return {
      THREE, renderer, scene, camera, lens, body, blades, core1, core2, coreLight,
      frontRing, orbit, sparkles, ribbons, ribbonsG, cubesG, cubes, dPos, dBase, dGeo, DN,
      b1: $('lens-bloom1').getContext('2d'), b2: $('lens-bloom2').getContext('2d'),
      v1: new THREE.Vector3(), v2: new THREE.Vector3(), v3: new THREE.Vector3(),
      w: 0, h: 0,
    };
  }

  function resize() {
    if (!scene3d) return;
    const w = window.innerWidth, h = window.innerHeight;
    if (w === scene3d.w && h === scene3d.h) return;
    scene3d.w = w; scene3d.h = h;
    // budget de pixels : ~2,6 Mpx max rendus en 3D, quelle que soit la taille ou la densité de l'écran
    const pr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2.6e6 / Math.max(1, w * h))));
    scene3d.renderer.setPixelRatio(pr);
    scene3d.renderer.setSize(w, h, false);
    scene3d.camera.aspect = w / h;
    scene3d.camera.updateProjectionMatrix();
    const b1 = $('lens-bloom1'), b2 = $('lens-bloom2');
    b1.width = Math.max(64, Math.round(w / 4)); b1.height = Math.max(36, Math.round(h / 4));
    b2.width = Math.max(32, Math.round(w / 8)); b2.height = Math.max(18, Math.round(h / 8));
  }

  /* -------------------------------------------------------------------------
     Une image. T = temps "vidéo" (figé à 3.9 en attente, avance pendant la
     transition) ; tr = temps réel continu pour la vie de la scène.
     ----------------------------------------------------------------------- */
  function renderFrame(T, tr) {
    const S = scene3d;
    const w = S.w, h = S.h;
    const aspect = w / h;
    const narrow = aspect < 1.05 || w <= 560; // même seuil que le CSS de la carte

    // composition : objectif à gauche sur grand écran, en haut sur mobile
    const halfW = 10.4 * Math.tan((16 * Math.PI) / 180) * aspect;
    const restX = narrow ? 0.2 : clamp(-0.3 * halfW, -2.2, -1.1);
    const restY = narrow ? 2.5 : 0.04;
    const restZ = narrow ? -7 : 0;

    const k = sstep(T_CLICK, T_CLICK + 0.6, T); // amortit la parallaxe dès le clic
    pointer.sx += (pointer.x - pointer.sx) * 0.05;
    pointer.sy += (pointer.y - pointer.sy) * 0.05;
    const px = pointer.sx * (1 - k), py = pointer.sy * (1 - k);

    const cp = kf(T, [[3.9, [0.07, 0.07, 9.45]], [4.4, [0.05, 0.06, 9.3], 'sine.inOut'], [7.9, [0, 0, 6.3]], [9.4, [0, 0, 3.95]], [11.1, [0, 0, 0.12], 'power4.in']]);
    S.camera.position.set(cp[0] + px * 0.35, cp[1] - py * 0.22, cp[2]);
    S.camera.lookAt(px * 0.12, -py * 0.08, 0);
    S.camera.updateMatrixWorld();

    const lp = kf(T, [[4.4, [restX, restY, restZ]], [7.8, [0, 0, 0]]]);
    S.lens.position.set(lp[0], lp[1], lp[2]);
    const sway = (1 - k) * Math.sin(tr * 0.35) * 0.06;
    const yaw = narrow ? 0.5 : 0.94; // de trois quarts ; plus de face en portrait
    const lr = kf(T, [[3.9, [-0.19, yaw, 0.085]], [4.4, [-0.18, yaw - 0.02, 0.08], 'sine.inOut'], [7.6, [0.04, 0.16, 0]], [9.0, [0, 0, 0]]]);
    S.lens.rotation.set(lr[0] + sway * 0.4, lr[1] + sway, lr[2]);
    S.body.rotation.z = tr * 0.07 + kf(T, [[4.4, 0], [9.2, 1.1]]);

    const rp = kf(T, [[4.9, 0], [7.3, 1, 'power3.out']]);
    const shot3 = kf(T, [[8.4, 0], [9.4, 1, 'power2.out']]);
    S.frontRing.material.opacity = 0.35 + 0.65 * Math.max(rp, shot3);
    S.frontRing.scale.setScalar(1 + 0.02 * Math.sin(tr * 2));
    S.orbit.forEach((o, i) => {
      const p = clamp((rp * 2.4 - o.delay * 2.4) / 1.2, 0, 1);
      const pe = EASE['power3.out'](p);
      o.m.material.opacity = pe * (0.85 - i * 0.08);
      o.m.scale.setScalar(0.55 + 0.45 * pe);
      o.m.rotation.z = tr * o.speed + i;
      o.m.rotation.x = Math.sin(tr * 0.4 + i) * 0.05 * (1 - shot3);
    });
    S.sparkles.forEach((sp) => {
      const o = S.orbit[sp.ring];
      const a = sp.ph + tr * sp.sp + o.m.rotation.z;
      const R = o.r * o.m.scale.x;
      sp.s.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      sp.s.material.opacity = o.m.material.opacity * (0.6 + 0.4 * Math.sin(tr * 5 + sp.ph));
    });

    const iris = kf(T, [[8.7, 0], [9.55, 1, 'power2.out']]);
    const ap = 0.28 + 0.72 * iris;
    S.blades.forEach((b) => { b.rotation.z = -0.05 - ap * 1.12; });
    const coreI = kf(T, [[3.9, 1.0], [4.2, 1.0], [6.6, 1.5], [8.6, 1.9], [9.6, 1.25]]) * (0.92 + 0.08 * Math.sin(tr * 1.7));
    S.core1.material.opacity = clamp(coreI * 0.75, 0, 1);
    S.core1.scale.setScalar(1.6 + coreI * 0.5);
    S.core2.material.opacity = clamp(coreI * 0.6, 0, 1);
    S.coreLight.intensity = 0.5 + coreI * 0.7;

    S.ribbons.forEach((r) => r.update(tr));
    S.ribbonsG.rotation.z = tr * 0.035;
    S.cubesG.position.copy(S.lens.position).multiplyScalar(0.85);
    S.cubes.forEach((c) => {
      c.g.position.set(c.base.x, c.base.y + Math.sin(tr * 0.55 + c.ph) * 0.08, c.base.z);
      c.g.rotation.set(0.5 + tr * 0.13 + c.ph, 0.3 + tr * 0.17 + c.ph * 0.7, 0.2 + tr * 0.05);
    });
    for (let i = 0; i < S.DN; i++) {
      const d = S.dBase[i];
      S.dPos[i * 3] = d[0] + Math.sin(tr * 0.3 * d[4] + d[3]) * 0.25;
      S.dPos[i * 3 + 1] = ((d[1] + tr * 0.05 * d[4] + 4.5) % 9) - 4.5;
      S.dPos[i * 3 + 2] = d[2] + Math.cos(tr * 0.25 + d[3]) * 0.2;
    }
    S.dGeo.attributes.position.needsUpdate = true;

    S.renderer.render(S.scene, S.camera);
    const c1 = S.b1.canvas, c2 = S.b2.canvas;
    // bloom : le flou est fait ici, sur des canvas 4x et 8x plus petits (bien moins cher qu'un flou CSS plein écran)
    S.b1.filter = 'brightness(0.9) contrast(3.2) saturate(1.2) blur(2.3px)';
    S.b1.clearRect(0, 0, c1.width, c1.height);
    S.b1.drawImage(S.renderer.domElement, 0, 0, c1.width, c1.height);
    S.b2.filter = 'blur(4.2px)';
    S.b2.clearRect(0, 0, c2.width, c2.height);
    S.b2.drawImage(c1, 0, 0, c2.width, c2.height);

    // trou vers le Signal Wall, calé sur l'alésage projeté
    const stage = $('lens-stage'), ringEl = $('lens-ring');
    if (iris > 0) {
      S.v1.set(0, 0, 0.02); S.lens.localToWorld(S.v1);
      S.v2.set(0.745, 0, 0.02); S.lens.localToWorld(S.v2);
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
      const rs = Math.min(R, 4000) / 300; // anneau de 600 px mis à l'échelle
      ringEl.style.transform = `translate(${cx - R}px, ${cy - R}px) scale(${rs})`;
      ringEl.style.opacity = clamp(iris * 1.4, 0, 1) * (1 - sstep(650, 1150, R / Math.max(1, h / 1080)));
    } else {
      stage.style.webkitMaskImage = 'none'; stage.style.maskImage = 'none';
      ringEl.style.opacity = 0;
    }
  }

  /* ------------------------------------------------------------------------- */
  function applyDomTimeline(T) {
    // Signal Wall derrière : zoom synchronisé avec la plongée
    const vp = $('viewport');
    if (vp && mode === 'transition') {
      const s = kf(T, [[9.4, 1.6], [11.05, 1.07, 'power3.in'], [12.45, 1.0, 'power2.out']]);
      vp.style.transform = `scale(${s})`;
      const dim = $('lens-dim');
      if (dim) dim.style.opacity = String(kf(T, [[9.7, 0.45], [11.5, 0, 'power2.inOut']]));
    }
    // la carte de connexion recule et pivote dans la profondeur (plan 02)
    const card = document.querySelector('#login-gate .login-card');
    if (card && mode === 'transition') {
      const u = kf(T, [[4.45, 0], [7.45, 1, 'power2.inOut']]);
      const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 1.05 || window.innerWidth <= 560;
      const dx = narrow ? 0 : 300 * u, dy = narrow ? 460 * u : 0;
      const rot = narrow ? `rotateX(${32 * u}deg)` : `rotateY(${-38 * u}deg)`;
      card.style.transform = `translate3d(${dx}px, ${dy}px, ${-520 * u}px) ${rot}`;
      card.style.opacity = String(1 - (narrow ? kf(T, [[4.5, 0], [6.1, 1, 'power2.in']]) : kf(T, [[4.6, 0], [7.2, 1, 'power2.in']])));
      // une fois invisible, la carte (et son backdrop-filter) sort du rendu
      card.style.visibility = parseFloat(card.style.opacity) <= 0.01 ? 'hidden' : '';
    }
    const streaks = $('lens-streaks');
    if (streaks) {
      const u = clamp((T - 9.95) / 1.1, 0, 1);
      const e = EASE['power3.in'](u);
      streaks.style.opacity = String(0.75 * e);
      streaks.style.transform = `translate(-50%, -50%) scale(${0.85 + 0.5 * e}) rotate(${6 * e}deg)`;
    }
  }

  function loop(now) {
    if (!running) return;
    rafId = requestAnimationFrame(loop);
    const tr = (now - tStart) / 1000;
    let T = T_CLICK;
    if (mode === 'transition') {
      T = T_CLICK + (now - tTrans) / 1000;
      if (T >= T_GATE_OFF && !$('login-gate').classList.contains('lens-done')) gateOff();
      if (T >= T_PROJECT && !projected) project();
      if (T >= T_END) { finish(); return; }
    }
    resize();
    // après la traversée, la scène 3D est cachée : on ne la rend plus, le GPU est libre pour la projection
    if (scene3d && T < T_GATE_OFF) renderFrame(T, tr);
    applyDomTimeline(T);
  }

  let projected = false;
  function project() {
    projected = true;
    const wall = $('wall');
    const canvas = $('canvas');
    if (!wall) return;
    wall.classList.remove('mw-preproject');
    // ligne de scan de projection, dans le repère du mur (canvas 1600x893)
    let scan = $('mw-scan');
    if (!scan && canvas) {
      scan = document.createElement('div');
      scan.id = 'mw-scan';
      canvas.appendChild(scan);
    }
    // chaque élément apparaît au moment exact où la ligne passe sur son bord haut
    const SCAN_Y0 = 50, SCAN_DY = 654, SCAN_TRAVEL = 1.2; // mêmes valeurs que #mw-scan dans index.html
    const targets = wall.querySelectorAll(':scope > .wall-header, :scope > .api-float-card, .portrait-card, .radar-actions-row');
    if (canvas) {
      const cRect = canvas.getBoundingClientRect();
      const k = cRect.height / 893 || 1; // repère du mur (1600x893), quelle que soit l'échelle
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

  function gateOff() {
    const gate = $('login-gate');
    gate.classList.add('lens-done');
  }

  function finish() {
    running = false;
    cancelAnimationFrame(rafId);
    const vp = $('viewport');
    if (vp) { vp.style.transform = ''; vp.style.willChange = ''; }
    if (!projected) project();
    mode = 'idle';
    $('login-gate')?.classList.remove('lens-transition');
    $('lens-skip')?.setAttribute('hidden', '');
    const cb = onDoneCb; onDoneCb = null;
    cb && cb();
  }

  function startLoop() {
    if (running) return;
    running = true;
    tStart = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  function resetDom() {
    const gate = $('login-gate');
    gate?.classList.remove('lens-done', 'lens-transition', 'lens-pressed');
    $('lens-skip')?.setAttribute('hidden', '');
    const vp = $('viewport'); if (vp) vp.style.transform = '';
    const dim = $('lens-dim'); if (dim) dim.style.opacity = '0';
    const stage = $('lens-stage');
    if (stage) { stage.style.webkitMaskImage = 'none'; stage.style.maskImage = 'none'; }
    const ring = $('lens-ring'); if (ring) ring.style.opacity = 0;
    const card = document.querySelector('#login-gate .login-card');
    if (card) { card.style.transform = ''; card.style.opacity = ''; card.style.visibility = ''; }
    if (vp) vp.style.willChange = '';
    $('wall')?.classList.remove('mw-preproject', 'mw-projecting');
    projected = false;
  }

  /* Prépare pendant l'écran de connexion (le Signal Wall est caché derrière)
     tout ce qui coûte cher au premier rendu, pour que le clic ne fige rien :
     shaders compilés, mur déjà rendu à l'échelle 1,6, contenu déjà masqué. */
  function prewarm() {
    try { scene3d.renderer.compile(scene3d.scene, scene3d.camera); } catch { /* facultatif */ }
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
    /** Affiche l'écran de connexion (scène 3D en attente). */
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
        if (reduceMotion) { resize(); renderFrame(T_CLICK, 0); return; }
        // après le fondu d'apparition de la connexion, pour ne pas voir le mur changer d'échelle
        setTimeout(() => { if (mode === 'ambient') prewarm(); }, 600);
        startLoop();
      });
    },
    /** Arrête la boucle (écran de connexion caché). */
    hide() {
      running = false;
      cancelAnimationFrame(rafId);
      if (mode !== 'transition') { mode = 'idle'; if (!projected) unwarm(); }
    },
    /** Lance la transition après validation du formulaire. */
    enter({ onDone } = {}) {
      const gate = $('login-gate');
      const canAnimate = enabled && scene3d && !reduceMotion && gate?.classList.contains('lens-ready');
      if (!canAnimate) {
        // repli : simple fondu, toujours avec la projection du mur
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
      // normalement déjà fait par prewarm() ; filet de sécurité si on clique très vite
      const vpl = $('viewport'); if (vpl && vpl.style.willChange !== 'transform') { vpl.style.willChange = 'transform'; vpl.style.transform = 'scale(1.6)'; }
      $('wall')?.classList.add('mw-preproject');
      const skip = $('lens-skip'); if (skip) skip.removeAttribute('hidden');
      tTrans = performance.now();
      startLoop();
    },
    /** Saute la fin de la transition. */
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
