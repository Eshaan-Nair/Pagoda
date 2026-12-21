/*
  Eshaan — portfolio hero
  A procedural pagoda (js/pagoda.js) on a misty ink-wash lake. Hello loader -> cloud fly-in -> landing view.
  Scroll climbs the tower floor by floor (each floor opens a page + an animated room, js/rooms.js),
  hovering a floor opens it like a dollhouse, and the top ends on an aerial view of the roof.
*/
(async () => {
  const [
    THREE,
    { mergeGeometries, mergeVertices },
    { EffectComposer },
    { RenderPass },
    { UnrealBloomPass },
    { OutputPass },
    { ShaderPass },
    { Reflector },
    { GTAOPass },
    { GLTFLoader },
    { MeshoptDecoder },
    { RoundedBoxGeometry },
  ] = await Promise.all([
    import('three'),
    import('three/addons/utils/BufferGeometryUtils.js'),
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
    import('three/addons/postprocessing/ShaderPass.js'),
    import('three/addons/objects/Reflector.js'),
    import('three/addons/postprocessing/GTAOPass.js'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
    import('three/addons/geometries/RoundedBoxGeometry.js'),
  ]);

  const $ = (s) => document.querySelector(s);
  const lerp = THREE.MathUtils.lerp;
  const clamp = THREE.MathUtils.clamp;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = matchMedia('(hover: none)').matches;
  const LOWQ = isTouch || /[?&]q=low/.test(location.search); // lighter scene for phones (or ?q=low)
  const isMobile = () => innerWidth < 820;
  const LINES = 1; // render layer for wireframe
  function rng(seed) { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; }

  // ======================================================================
  // Loader UI
  // ======================================================================
  const ld = { pct: $('#ldPct'), bar: $('#ldBar'), text: $('#ldText'), el: $('#loader') };
  let shownPct = 0;
  const setProgress = (p) => {
    shownPct = Math.max(shownPct, Math.round(p * 100));
    ld.pct.textContent = String(shownPct).padStart(3, '0');
    ld.bar.style.transform = `scaleX(${shownPct / 100})`;
  };

  // ======================================================================
  // Renderer / camera
  // ======================================================================
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  let DPR = Math.min(devicePixelRatio, LOWQ ? 1 : 1.5);
  renderer.setPixelRatio(DPR);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // re-rendered only when something that casts shadows changes
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xeeece6, 0.0024);
  const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 1200);
  camera.layers.enable(2);

  // ======================================================================
  // Spring daylight: sky, hills, groves, mist
  // ======================================================================
  const C = (h) => new THREE.Color(h);
  const SKY = { top: C(0xa3b1ba), mid: C(0xd8dcdb), hor: C(0xf2f0ea), sun: C(0xfff3e0) };
  const SUN_DIR = new THREE.Vector3(0.8, 0.57, -0.18).normalize(); // side light: shadows read across the eaves
  const bgTime = [];
  const aoHide = []; // things the ambient-occlusion pass should ignore
  const GLSL_NOISE = `
    float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
      return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
    float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++){ s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.97; }`;

  // ---- Sky: soft blue-grey to warm ivory, gentle sun, long soft cloud streaks
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: SKY.top }, uMid: { value: SKY.mid }, uHor: { value: SKY.hor }, uSun: { value: SKY.sun }, uSunDir: { value: SUN_DIR }, uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uTop, uMid, uHor, uSun, uSunDir; uniform float uTime, uNight; varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        float sd = max(dot(d, uSunDir), 0.0);
        vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.2, h));
        col = mix(col, uTop, smoothstep(0.12, 0.65, h));
        col = mix(col, uHor * 0.92, smoothstep(0.0, -0.1, h));
        col += uSun * (pow(sd, 8.0) * 0.14 + pow(sd, 60.0) * 0.22);
        // long stratus streaks, lit gold toward the sun and lilac away from it
        vec2 cp = d.xz / (max(h, 0.0) + 0.12) * vec2(0.55, 2.4) + vec2(uTime * 0.004, 0.0);
        float cl = fbm(cp);
        float cov = smoothstep(0.5, 0.8, cl) * smoothstep(0.01, 0.1, h) * (1.0 - smoothstep(0.35, 0.8, h));
        vec3 cloudCol = mix(vec3(0.8, 0.83, 0.86), vec3(0.99, 0.97, 0.93), clamp(pow(sd, 3.0) * 1.4, 0.0, 1.0));
        cloudCol *= mix(vec3(1.0), vec3(0.17, 0.2, 0.28), uNight);
        col = mix(col, cloudCol, cov * 0.55);
        // sun (day) or moon (night) disc
        col += uSun * smoothstep(0.9991, 0.9995, sd) * mix(0.7, 1.6, uNight);
        // stars at night, hidden by cloud
        vec2 sp = floor(d.xz / max(0.15, h) * 260.0);
        float st = step(0.9975, h21(sp)) * smoothstep(0.1, 0.6, h) * (1.0 - cov) * (0.35 + 0.65 * h21(sp + 3.0));
        col += st * uNight * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  bgTime.push(skyMat.uniforms.uTime);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyMat);
  scene.add(sky); aoHide.push(sky);

  // ---- Ink-wash mountains (shan-shui). Each range is PAINTED once onto a canvas — sharp leaning peaks,
  // a dark ink ridge line, graded wash, pale strata strokes that follow the slopes, pines on the near
  // islands, and mist that eats the foot of every range — then wrapped around the lake on an open cylinder.
  // The canvas stores lightness (rgb) + coverage (alpha); a tiny shader tints it for day or night.
  const hillMats = [];
  function paintRange({ W, H, seed, count, hMin, hMax, wMul = 1, sharp = 1.4, strata = 1, trees = 0, foot = 0.3, clusters = 0, rim = 1, bands = 0 }) {
    const r = rng(seed * 7919 + 13);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    // ---- peaks (periodic across the texture width so it tiles seamlessly)
    const peaks = [];
    const clusterAt = Array.from({ length: Math.max(1, clusters) }, () => r() * W);
    for (let i = 0; i < count; i++) {
      let x = ((i + 0.15 + r() * 0.7) / count) * W;
      if (clusters) { // islands: pull peaks into a few groups, leaving open water between them
        const cx = clusterAt[i % clusters]; x = (cx + (r() - 0.5) * W * 0.12 + W) % W;
      }
      const ht = (hMin + (hMax - hMin) * Math.pow(r(), 1.3)) * H;
      const p = { x, ht, w: (0.55 + r() * 0.7) * (W / count) * wMul * (0.7 + ht / (hMax * H) * 0.6), lean: (r() - 0.5) * 0.8, s: sharp + r() * 0.5 };
      peaks.push(p);
      // shoulders: smaller crags leaning against each big peak make the ridges read as craggy ranges
      const ns = Math.floor(r() * 3);
      for (let k = 0; k < ns; k++) {
        const side = r() < 0.5 ? -1 : 1;
        peaks.push({ x: (p.x + side * p.w * (0.35 + r() * 0.45) + W) % W, ht: p.ht * (0.45 + r() * 0.3), w: p.w * (0.35 + r() * 0.3), lean: side * (0.2 + r() * 0.4), s: sharp + 0.2 + r() * 0.5 });
      }
    }
    const n1 = Array.from({ length: 64 }, r), n2 = Array.from({ length: 256 }, r);
    const vnoise = (arr, t) => { const L = arr.length, i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return arr[((i % L) + L) % L] * (1 - u) + arr[(((i + 1) % L) + L) % L] * u; };
    const shape = (p, x) => {
      let d = x - p.x; d -= Math.round(d / W) * W;     // wrap
      d /= p.w; d *= 1 + p.lean * Math.sign(d);
      d = Math.sqrt(d * d + 0.004);
      return p.ht * Math.pow(Math.max(0, 1 - d), p.s);
    };
    const ridgeY = new Float32Array(W + 1), owner = new Int16Array(W + 1);
    for (let x = 0; x <= W; x++) {
      let best = 0, bi = -1, sum = 0;
      peaks.forEach((p, i) => { const v = shape(p, x); sum += v; if (v > best) { best = v; bi = i; } });
      let hh = Math.max(best, sum * 0.33);
      hh += ((vnoise(n1, x / W * 64) - 0.5) * 0.035 + (vnoise(n2, x / W * 256) - 0.5) * 0.012) * H * Math.min(1, hh / (H * 0.1));
      ridgeY[x] = H - Math.max(0, hh); owner[x] = bi;
    }
    const outline = () => { g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 2) g.lineTo(x, ridgeY[x]); g.lineTo(W, H); g.closePath(); };
    // ---- body: graded wash, darkest just under the ridge
    g.save(); outline(); g.clip();
    const top = Math.min(...ridgeY);
    // ink wash relative to each column's own ridge: start nearly black, then stack pale copies of the
    // ridge outline shifted downward. Deeper below the ridge = more layers = lighter, and the slightly
    // wavering edges of the copies leave the contour striations of a brushed cliff face.
    g.fillStyle = 'rgb(12,12,12)'; g.fillRect(0, 0, W, H);
    const LAYERS = 34, step = (H - top) / LAYERS * 0.9;
    for (let k = 1; k <= LAYERS; k++) {
      const ph = r() * 50, wob = step * (0.4 + r() * 0.9), f = 0.004 + r() * 0.01;
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 4) g.lineTo(x, ridgeY[x] + k * step + Math.sin(x * f + ph) * wob + (vnoise(n2, x / W * 128 + k * 3.7) - 0.5) * step * 1.6);
      g.lineTo(W, H); g.closePath();
      g.fillStyle = `rgba(255,255,255,${(0.02 + 0.014 * (k / LAYERS)).toFixed(3)})`; g.fill();
    }
    // strata: pale contour strokes that run parallel to the ridge, warped like brushwork
    if (strata > 0) {
      const K = Math.round(8 * strata), sp = (H - top) / (K + 6);
      for (let k = 1; k <= K; k++) {
        g.beginPath();
        let pen = false;
        const ph = r() * 100, amp = sp * (0.6 + r() * 0.8);
        for (let x = 0; x <= W; x += 3) {
          const y = ridgeY[x] + k * sp * (0.7 + 0.6 * vnoise(n1, x / W * 32 + k * 7.3)) + Math.sin(x * 0.02 + ph) * amp * 0.35;
          const visible = vnoise(n2, x / W * 90 + k * 13.1) > 0.42;   // broken, dry-brush lines
          if (visible && y < H) { if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y); } else pen = false;
        }
        g.strokeStyle = `rgba(230,230,230,${(0.32 * (1 - k / (K + 4))).toFixed(3)})`;
        g.lineWidth = 1 + r() * 1.6; g.stroke();
      }
      // slope strokes: from just under each summit down and outward along the flank
      for (const p of peaks) {
        const nS = Math.round((3 + p.ht / H * 14) * strata);
        for (let k = 0; k < nS; k++) {
          const side = r() < 0.5 ? -1 : 1, t0 = 0.05 + r() * 0.5;
          let x = p.x + side * t0 * p.w * 0.6, xx = ((Math.round(x) % W) + W) % W, y = ridgeY[xx] + 3 + r() * 8;
          g.beginPath(); g.moveTo(x, y);
          const len = (H - y) * (0.4 + r() * 0.5), steps = 14, dx = side * (0.35 + r() * 0.5) * (p.w / p.ht);
          for (let s = 1; s <= steps; s++) { y += len / steps; x += dx * len / steps + (r() - 0.5) * 3; g.lineTo(x, y); }
          const lightLine = r() < 0.7;
          g.strokeStyle = lightLine ? `rgba(225,225,225,${(0.08 + r() * 0.12).toFixed(3)})` : `rgba(0,0,0,${(0.1 + r() * 0.12).toFixed(3)})`;
          g.lineWidth = 0.8 + r() * 1.8; g.stroke();
        }
      }
    }
    // a little dry-brush texture
    for (let i = 0; i < W * 1.5; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)'; g.fillRect(r() * W, top + r() * (H - top), 1 + r() * 3, 2 + r() * 10); }
    g.restore();
    // ---- ink rim along the ridge
    if (rim > 0) {
      g.beginPath(); for (let x = 0; x <= W; x += 2) x ? g.lineTo(x, ridgeY[x]) : g.moveTo(x, ridgeY[x]);
      g.strokeStyle = `rgba(10,10,10,${0.7 * rim})`; g.lineWidth = 2; g.stroke();
    }
    // ---- pines along the near ridges
    if (trees > 0) {
      for (let x = 4; x < W; x += H * 0.03 + r() * H * 0.05) {
        const xi = Math.round(x), y = ridgeY[xi];
        if (H - y < H * 0.06 || r() > trees) continue;
        const th = H * (0.05 + r() * 0.07), tw = th * 0.42;
        g.fillStyle = 'rgb(16,16,16)';
        for (let k = 0; k < 4; k++) { const yy = y - th * (k / 4) + 2, ww = tw * (1 - k / 5); g.beginPath(); g.ellipse(x, yy, ww, th * 0.16, 0, 0, Math.PI * 2); g.fill(); }
        g.fillRect(x - 0.7, y - 2, 1.4, 6);
      }
    }
    // ---- mist: erase the foot of the range with a wavy, cloudy edge (and a few drifting bands)
    g.globalCompositeOperation = 'destination-out';
    const fh = H * foot;
    const fg = g.createLinearGradient(0, H - fh, 0, H); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.55, 'rgba(0,0,0,0.75)'); fg.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = fg; g.fillRect(0, H - fh, W, fh);
    const puff = (x, y, rad, a) => {
      for (const off of [0, -W, W]) {
        const rg = g.createRadialGradient(x + off, y, 0, x + off, y, rad);
        rg.addColorStop(0, `rgba(0,0,0,${a})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.beginPath(); g.ellipse(x + off, y, rad * 2.4, rad, 0, 0, Math.PI * 2); g.fill();
      }
    };
    for (let i = 0; i < W / 26; i++) puff(r() * W, H - fh * (0.3 + r() * 0.8), fh * (0.2 + r() * 0.3), 0.5);
    for (let b = 0; b < bands; b++) {
      const by = top + (H - top) * (0.35 + r() * 0.4);
      for (let i = 0; i < W / 40; i++) puff(r() * W, by + (r() - 0.5) * H * 0.05, H * (0.03 + r() * 0.05), 0.4);
    }
    g.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.colorSpace = THREE.NoColorSpace;
    return t;
  }
  function inkRange({ radius, height, ink, haze, order = 0, repeat = 3, paint }) {
    const k = LOWQ ? 0.6 : 1;
    const W = Math.round(3072 * k), H = Math.round(Math.min(1024, height * 3.2) * k);
    const map = paintRange({ W, H, ...paint });
    map.repeat.set(repeat, 1);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, fog: false, transparent: true, depthWrite: false,
      uniforms: { map: { value: map }, uRep: { value: repeat }, uInk: { value: C(ink) }, uHazeC: { value: SKY.hor }, uHaze: { value: haze }, uDim: { value: 1 }, uNight: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform sampler2D map; uniform float uRep, uHaze, uDim, uNight; uniform vec3 uInk, uHazeC; varying vec2 vUv;
        void main(){
          vec4 t = texture2D(map, vec2(vUv.x * uRep, vUv.y));
          if (t.a < 0.01) discard;
          // lightness 0 = full ink, 1 = paper; distance haze pulls everything toward the sky colour
          // at night the 'paper' becomes moonlit blue-grey mist, so the dark peaks still read clearly
          vec3 paper = mix(uHazeC, vec3(0.28, 0.34, 0.48), uNight * 0.65);
          vec3 col = mix(uInk * uDim, paper, t.r);
          col = mix(col, paper * mix(1.0, 0.8, uNight), uHaze);
          col += vec3(0.5, 0.6, 0.85) * uNight * 0.07 * smoothstep(0.25, 0.6, t.r) * (1.0 - uHaze);
          gl_FragColor = vec4(col, t.a);
        }`,
    });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 256, 1, true), mat);
    m.position.y = height / 2 - 2; m.renderOrder = -10 + order;
    scene.add(m); hillMats.push(mat); aoHide.push(m);
    return m;
  }
  // far → near: tall pale peaks, then darker, steeper ranges, then island hills with pines at the water
  inkRange({ radius: 720, height: 340, ink: 0x6f7a80, haze: 0.36, order: 0, paint: { seed: 2, count: 16, hMin: 0.25, hMax: 0.8, sharp: 1.35, strata: 0.5, foot: 0.36, bands: 1, rim: 0.3 } });
  inkRange({ radius: 580, height: 260, ink: 0x3d474d, haze: 0.18, order: 1, paint: { seed: 8, count: 15, hMin: 0.25, hMax: 0.85, sharp: 1.45, strata: 0.7, foot: 0.32, bands: 1, rim: 0.5 } });
  inkRange({ radius: 450, height: 220, ink: 0x1f2629, haze: 0.06, order: 2, paint: { seed: 5, count: 13, hMin: 0.2, hMax: 0.9, sharp: 1.55, strata: 0.9, foot: 0.3, bands: 1, rim: 0.7 } });
  inkRange({ radius: 330, height: 140, ink: 0x101417, haze: 0.0, order: 3, paint: { seed: 11, count: 12, hMin: 0.18, hMax: 0.88, sharp: 1.6, strata: 1, foot: 0.28, clusters: 4, rim: 0.9 } });
  inkRange({ radius: 210, height: 40, ink: 0x0b0d0f, haze: 0.0, order: 4, paint: { seed: 13, count: 14, hMin: 0.25, hMax: 0.75, sharp: 1.1, wMul: 1.4, strata: 0.6, trees: 0.7, foot: 0.18, clusters: 4, rim: 1 } });

  // ---- Soft mist along the shore
  const mistMats = [];
  function mist(radius, height, op, seed) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uOp: { value: op }, uCol: { value: C(0xeeece6) }, uSeed: { value: seed } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uTime, uOp, uSeed; uniform vec3 uCol; varying vec2 vUv;
        ${GLSL_NOISE}
        void main(){
          float n = fbm(vec2(vUv.x * 46.0 + uTime * 0.05 + uSeed, vUv.y * 2.2 - uTime * 0.01));
          float a = smoothstep(0.3, 0.78, n);
          a *= (1.0 - smoothstep(0.08, 0.95, vUv.y)) * smoothstep(0.0, 0.06, vUv.y);
          gl_FragColor = vec4(uCol, a * uOp);
        }`,
    });
    bgTime.push(mat.uniforms.uTime); mistMats.push(mat);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 160, 1, true), mat);
    m.position.y = height / 2 - 1; m.renderOrder = 5;
    m.layers.set(2); scene.add(m); aoHide.push(m);
  }
  mist(120, 8, 0.12, 0);
  mist(200, 14, 0.22, 9);
  mist(320, 26, 0.22, 21);
  mist(520, 50, 0.2, 33);

  // ======================================================================
  // Water (mirror + animated ripple normals + fresnel)
  // ======================================================================
  function waterNormalTexture() {
    const N = 256, h = new Float32Array(N * N);
    const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (const [cells, amp] of [[4, 1], [8, 0.5], [16, 0.25], [32, 0.12]]) {
      const g = Array.from({ length: cells * cells }, rnd);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells, fy = (y / N) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const a = g[(y0 % cells) * cells + (x0 % cells)], b = g[(y0 % cells) * cells + ((x0 + 1) % cells)];
        const c = g[((y0 + 1) % cells) * cells + (x0 % cells)], d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
        h[y * N + x] += (a * (1 - sx) + b * sx) * (1 - sy) * amp + (c * (1 - sx) + d * sx) * sy * amp;
      }
    }
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const l = h[y * N + ((x - 1 + N) % N)], r = h[y * N + ((x + 1) % N)];
      const u = h[((y - 1 + N) % N) * N + x], d = h[((y + 1) % N) * N + x];
      let nx = (l - r) * 3, ny = (u - d) * 3, nz = 1; const L = Math.hypot(nx, ny, nz);
      const i = (y * N + x) * 4;
      img.data[i] = (nx / L * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / L * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    return t;
  }
  const WaterShader = {
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      tNormal: { value: null }, uTime: { value: 0 },
      uDeep: { value: C(0x4f6168) }, uFog: { value: SKY.hor }, uDistort: { value: 0.03 }, uSunDir: { value: SUN_DIR }, uSpec: { value: 1 },
    },
    vertexShader: `
      uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
      void main(){ vUv = textureMatrix * vec4(position, 1.0); vWorld = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 color, uDeep, uFog, uSunDir; uniform sampler2D tDiffuse, tNormal; uniform float uTime, uDistort, uSpec;
      varying vec4 vUv; varying vec3 vWorld;
      void main(){
        vec2 p = vWorld.xz;
        vec3 n1 = texture2D(tNormal, p * 0.035 + vec2(uTime * 0.010, uTime * 0.006)).rgb * 2.0 - 1.0;
        vec3 n2 = texture2D(tNormal, p * 0.09 + vec2(-uTime * 0.016, uTime * 0.012)).rgb * 2.0 - 1.0;
        vec3 n3 = texture2D(tNormal, p * 0.3 + vec2(uTime * 0.03, -uTime * 0.02)).rgb * 2.0 - 1.0;
        vec2 dn = n1.xy * 0.55 + n2.xy * 0.35 + n3.xy * 0.18;
        float dist = length(vWorld - cameraPosition);
        float k = uDistort * (1.0 - smoothstep(14.0, 110.0, dist) * 0.92);
        vec4 uv = vUv; uv.xy += dn * k * uv.w;
        vec3 refl = texture2DProj(tDiffuse, uv).rgb * color;
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = 0.3 + 0.7 * pow(1.0 - max(V.y, 0.0), 4.0);
        vec3 col = mix(uDeep, refl, clamp(fres, 0.0, 0.95));
        col += vec3(1.0, 0.97, 0.92) * pow(max(dn.y, 0.0), 6.0) * 0.08;
        vec3 N = normalize(vec3(dn.x * 0.35, 1.0, dn.y * 0.35));
        float spec = pow(max(dot(reflect(-V, N), uSunDir), 0.0), 260.0);
        col += vec3(1.0, 0.95, 0.85) * spec * 2.5 * uSpec;
        float f = 1.0 - exp(-pow(0.003 * dist, 2.0));
        col = mix(col, uFog, f);
        gl_FragColor = vec4(col, 1.0);
      }`,
  };
  const reflScale = isTouch ? 0.3 : 0.42;
  const water = new Reflector(new THREE.PlaneGeometry(1400, 1400), {
    shader: WaterShader, color: 0xd6dcdf, clipBias: 0.002,
    textureWidth: Math.round(innerWidth * DPR * reflScale), textureHeight: Math.round(innerHeight * DPR * reflScale),
    multisample: 0,
  });
  water.material.uniforms.tNormal.value = waterNormalTexture();
  water.rotation.x = -Math.PI / 2;
  scene.add(water); aoHide.push(water);
  // The mirror camera uses an oblique near plane (the water), so geometry behind it is not culled.
  // Large instanced meshes that wrap around the lake (tree canopies) then smear into horizontal streaks.
  // Clip everything behind the mirrored camera while the reflection is rendered.
  {
    const behind = new THREE.Plane(), mPos = new THREE.Vector3(), mDir = new THREE.Vector3();
    const base = water.onBeforeRender;
    water.onBeforeRender = function (rend, scn, cam) {
      cam.getWorldDirection(mDir); mDir.y *= -1; mDir.normalize();
      mPos.copy(cam.position); mPos.y *= -1;
      behind.setFromNormalAndCoplanarPoint(mDir, mPos.addScaledVector(mDir, 0.5));
      const prev = rend.clippingPlanes;
      rend.clippingPlanes = [behind];
      base.call(this, rend, scn, cam);
      rend.clippingPlanes = prev;
    };
  }

  // ======================================================================
  // Falling sakura petals — tumbling, fluttering, drifting on the breeze (all on the GPU)
  // ======================================================================
  const petalLayers = [];
  function petals({ count, radius, height, size, speed, opacity, floating = false }) {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, r = (floating ? 0.12 + 0.88 * Math.sqrt(Math.random()) : Math.sqrt(Math.random())) * radius;
      pos.set([Math.cos(a) * r, floating ? 0.04 : Math.random() * height, Math.sin(a) * r], i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uH: { value: height }, uR: { value: radius }, uSpeed: { value: speed }, uSize: { value: size }, uPR: { value: DPR }, uOp: { value: opacity }, uFloat: { value: floating ? 1 : 0 }, uLight: { value: 1 } },
      vertexShader: `
        uniform float uTime, uH, uR, uSpeed, uSize, uPR, uFloat; attribute float aSeed;
        varying float vA, vRot, vFlip, vTint;
        void main(){
          vec3 p = position;
          float t = uTime * (0.6 + aSeed * 0.8);
          if (uFloat < 0.5) {
            p.y = mod(p.y - uTime * uSpeed * (0.6 + aSeed * 0.8), uH) - 0.5;
            p.x += sin(t * 0.7 + aSeed * 40.0) * 1.8 + uTime * 0.9;
            p.z += cos(t * 0.55 + aSeed * 23.0) * 1.4 + uTime * 0.35;
            p.xz = mod(p.xz + uR, 2.0 * uR) - uR;
          } else {
            p.x += sin(uTime * 0.05 + aSeed * 30.0) * 1.5; p.z += cos(uTime * 0.04 + aSeed * 17.0) * 1.5;
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(uSize * (0.6 + aSeed * 0.8) * uPR * (60.0 / -mv.z), 44.0);
          vA = uFloat > 0.5 ? 1.0 : smoothstep(-0.5, 1.0, p.y) * (1.0 - smoothstep(uH - 5.0, uH - 1.0, p.y));
          vRot = aSeed * 6.283 + (uFloat > 0.5 ? 0.0 : uTime * (0.6 + aSeed * 1.6) * (aSeed > 0.5 ? 1.0 : -1.0));
          vFlip = uFloat > 0.5 ? 1.0 : sin(uTime * (1.2 + aSeed * 2.2) + aSeed * 20.0);
          vTint = fract(aSeed * 7.31);
        }`,
      fragmentShader: `
        uniform float uOp, uLight; varying float vA, vRot, vFlip, vTint;
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          float c = cos(vRot), s = sin(vRot);
          p = mat2(c, -s, s, c) * p;
          p.x /= max(0.22, abs(vFlip));
          vec2 q = p * vec2(2.5, 1.75);
          float d = length(q + vec2(0.0, 0.18 * q.x * q.x));
          float notch = smoothstep(0.07, 0.0, abs(p.x)) * smoothstep(0.16, 0.26, p.y);
          float a = smoothstep(0.5, 0.4, d) * (1.0 - notch);
          if (a < 0.01) discard;
          vec3 col = mix(vec3(0.98, 0.76, 0.83), vec3(0.9, 0.5, 0.64), vTint);
          col *= (0.9 + 0.25 * (0.3 - p.y) + 0.1 * abs(vFlip)) * uLight;
          gl_FragColor = vec4(col, a * uOp * vA);
        }`,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts); petalLayers.push(m);
  }
  const PK = LOWQ ? 0.45 : 1;
  petals({ count: Math.round(600 * PK), radius: 34, height: 30, size: 4.6, speed: 0.85, opacity: 0.9 });
  petals({ count: Math.round(1900 * PK), radius: 70, height: 40, size: 3.4, speed: 0.72, opacity: 0.92 });
  petals({ count: Math.round(2000 * PK), radius: 150, height: 55, size: 2.2, speed: 0.6, opacity: 0.75 });
  petals({ count: Math.round(1400 * PK), radius: 70, height: 1, size: 1.9, speed: 0, opacity: 0.88, floating: true });

  // ---- a couple of sampans drifting on the lake (ink-dark silhouettes, they reflect in the water)
  const boats = [];
  {
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2725, roughness: 0.8 });
    const roofM = new THREE.MeshStandardMaterial({ color: 0x3b332c, roughness: 0.9, side: THREE.DoubleSide });
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.6, 0.35); hullShape.quadraticCurveTo(-1.2, -0.05, 0, -0.12); hullShape.quadraticCurveTo(1.2, -0.05, 1.8, 0.45); hullShape.lineTo(-1.6, 0.35);
    const hullG = new THREE.ExtrudeGeometry(hullShape, { depth: 0.7, bevelEnabled: false }); hullG.translate(0, 0, -0.35);
    for (const [a, r, rot, k] of [[3.3, 70, 0.4, 1], [3.0, 105, -0.6, 0.9]]) {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(hullG, dark));
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 12, 1, true, 0, Math.PI), roofM);
      roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2; roof.rotation.x = 0; roof.position.set(-0.1, 0.38, 0);
      roof.rotation.set(0, 0, Math.PI / 2); roof.rotateX(Math.PI / 2);
      b.add(roof);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), dark); mast.position.set(0.9, 1.1, 0); b.add(mast);
      b.scale.setScalar(k); b.position.set(Math.cos(a) * r, 0.05, Math.sin(a) * r); b.rotation.y = rot;
      b.userData = { a, r, rot }; scene.add(b); boats.push(b);
    }
  }

  // ======================================================================
  // Lights — soft spring sun, cool sky fill, neutral rim, a little warmth from the lanterns
  // ======================================================================
  const hemi = new THREE.HemisphereLight(0xcfe0f0, 0x5a5848, 0.85); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.3); sun.position.copy(SUN_DIR).multiplyScalar(80); scene.add(sun);
  sun.castShadow = true;
  sun.shadow.mapSize.set(LOWQ ? 1024 : 2048, LOWQ ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 22, bottom: -14, near: 40, far: 130 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3;
  const fill = new THREE.DirectionalLight(0xe8eef4, 0.45); fill.position.set(30, 22, 30); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xdfe8f0, 0.45); rim.position.set(40, 10, -25); scene.add(rim);
  const warmLights = [];
  for (const [x, y, z, k] of [[0, 1.6, 0, 1], [2.4, 5.6, -2.4, 0.6]]) {
    const l = new THREE.PointLight(0xffb070, 8 * k, 9, 2);
    l.position.set(x, y, z); warmLights.push(l);
  }

  // ======================================================================
  // Model — our own procedural pagoda (js/pagoda.js)
  // ======================================================================
  ld.text.textContent = 'Raising the structure';
  setProgress(0.4);
  await new Promise((r) => setTimeout(r, 30)); // let the loader paint before the heavy build
  const P = window.buildPagoda(THREE, mergeGeometries, { lines: false, linesLayer: LINES, maxAniso: renderer.capabilities.getMaxAnisotropy(), drums: 6 });
  setProgress(0.9);
  ld.text.textContent = 'Lighting the scene';

  const MODEL_H = 16;
  const PG_SCALE = MODEL_H / P.height;
  const modelGroup = new THREE.Group();
  scene.add(modelGroup);
  const pg = P.group;
  pg.scale.setScalar(PG_SCALE);
  modelGroup.add(pg);
  warmLights.forEach((l) => modelGroup.add(l));
  const lanternLights = [];
  // Night floodlights: warm uplights from the lake that wash the whole height of the tower evenly
  const floods = [];
  for (const [a, r, y, aimY, base] of [[0.78, 22, 0.6, 9, 330], [-0.4, 22, 0.6, 9, 260], [2.2, 20, 0.6, 8, 160]]) {
    const f = new THREE.SpotLight(0xffd9ad, 0, 60, 0.42, 0.85, 1.4);
    f.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    f.target.position.set(0, aimY, 0);
    f.userData.base = base;
    scene.add(f, f.target); floods.push(f);
  }
  for (const v of P.lanterns.slice(0, 2)) {
    const l = new THREE.PointLight(0xff6a2a, 6, 6, 2); l.position.copy(v).multiplyScalar(PG_SCALE); modelGroup.add(l); lanternLights.push(l);
  }
  const warmU = P.warm;
  // x-ray shows hidden structure too: drop the depth pre-pass meshes from the lines layer
  pg.traverse((o) => { if (o.isMesh && o.material && o.material.colorWrite === false) o.visible = false; });
  const pickables = P.pickables;

  // Smaller towers in the same style, standing on their own plinths further across the lake
  {
    const variants = [
      window.buildPagoda(THREE, mergeGeometries, { lite: true, drums: 3, maxAniso: 4 }),
      window.buildPagoda(THREE, mergeGeometries, { lite: true, drums: 4, maxAniso: 4 }),
    ];
    const spots = [
      // [angle around the lake, distance, height, variant, rotation]
      [3.1, 64, 7.5, 0, 0.3],
      [3.78, 84, 10, 1, 0.9],
      [3.45, 112, 6.5, 0, 0.6],
      [2.45, 92, 8, 1, 0.2],
    ];
    for (const [a, r, h, vi, rot] of spots) {
      const v = variants[vi], g = v.group.clone();
      g.scale.setScalar(h / v.height);
      g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      g.rotation.y = rot;
      scene.add(g);
    }
  }


  // ======================================================================
  // Post-processing
  // ======================================================================
  const size = { w: innerWidth, h: innerHeight };
  const rt = new THREE.WebGLRenderTarget(size.w * DPR, size.h * DPR, { type: THREE.HalfFloatType, samples: LOWQ ? 0 : 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  let gtao = null;
  if (!LOWQ) {
    // ambient occlusion: contact darkness under eaves, between brackets and where things meet
    gtao = new GTAOPass(scene, camera, size.w, size.h);
    gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 2, scale: 1.2, samples: 10 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 8 });
    gtao.blendIntensity = 1.0;
    const ov = gtao.overrideVisibility.bind(gtao);
    gtao.overrideVisibility = () => { ov(); aoHide.forEach((o) => (o.visible = false)); };
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.w, size.h), 0.32, 0.6, 0.93);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ======================================================================
  // Day / night
  // ======================================================================
  // Paper lanterns that drift on the lake — only lit at night
  const lakeLanterns = (() => {
    const N = 70, pts = new Float32Array(N * 3), seed = new Float32Array(N), r = rng(99);
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, rr = 14 + Math.pow(r(), 0.7) * 70;
      pts.set([Math.cos(a) * rr, 0.22, Math.sin(a) * rr], i * 3); seed[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 }, uPR: { value: DPR }, uOp: { value: 0 } },
      vertexShader: `
        uniform float uTime, uPR; attribute float aSeed; varying float vF;
        void main(){
          vec3 p = position;
          float a = uTime * 0.012 * (0.5 + aSeed);
          p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
          p.y += sin(uTime * 1.2 + aSeed * 20.0) * 0.04;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(1.4 * uPR * (60.0 / -mv.z), 2.0, 20.0);
          vF = 0.8 + 0.2 * sin(uTime * 3.0 + aSeed * 40.0);
        }`,
      fragmentShader: `
        uniform float uOp; varying float vF;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vec3(1.0, 0.62, 0.32) * (a * a * 2.4 + smoothstep(0.16, 0.05, d) * 2.0) * vF * uOp, a * uOp); }`,
    });
    bgTime.push(m.uniforms.uTime);
    const p = new THREE.Points(g, m);
    p.frustumCulled = false; p.layers.set(2);
    scene.add(p);
    return m;
  })();

  const DAY = {
    top: 0xa3b1ba, mid: 0xd8dcdb, hor: 0xf2f0ea, sun: 0xfff3e0, dir: new THREE.Vector3(0.8, 0.57, -0.18).normalize(),
    fog: 0xeeece6, fogD: 0.0024, hemiS: 0xcfe0f0, hemiG: 0x5a5848, hemiI: 0.85,
    sunC: 0xfff0dc, sunI: 3.3, fillC: 0xe8eef4, fillI: 0.45, rimC: 0xdfe8f0, rimI: 0.45,
    deep: 0x5b6b70, tint: 0xd9dcdb, mist: 0xf1eee7, dim: 1, petal: 1, lanterns: 0,
    warm: 1, warmL: 1, flood: 0, exposure: 0.9, bloomS: 0.32, bloomT: 0.93,
  };
  const NIGHT = {
    top: 0x050a17, mid: 0x0e1830, hor: 0x27334f, sun: 0xd6e0ff, dir: new THREE.Vector3(0.3, 0.55, 0.78).normalize(),
    fog: 0x1a2338, fogD: 0.0042, hemiS: 0x4b5d8a, hemiG: 0x10131a, hemiI: 0.7,
    sunC: 0xb4c6ee, sunI: 1.1, fillC: 0x6a7cab, fillI: 0.2, rimC: 0x8ea7de, rimI: 0.4,
    deep: 0x070d18, tint: 0x8d9ab4, mist: 0x354262, dim: 0.42, petal: 0.45, lanterns: 1,
    warm: 1.7, warmL: 0.9, flood: 1, exposure: 1.05, bloomS: 0.42, bloomT: 0.85,
  };
  const cA = new THREE.Color(), cB = new THREE.Color();
  const lc = (target, key, k) => target.lerpColors(cA.set(DAY[key]), cB.set(NIGHT[key]), k);
  const lv = (key, k) => lerp(DAY[key], NIGHT[key], k);
  let warmBase = 1;
  const themeLook = { exposure: 0.9, bloom: 0.32 };
  function applyTheme(k) {
    lc(SKY.top, 'top', k); lc(SKY.mid, 'mid', k); lc(SKY.hor, 'hor', k); lc(SKY.sun, 'sun', k);
    SUN_DIR.copy(DAY.dir).lerp(NIGHT.dir, k).normalize();
    sun.position.copy(SUN_DIR).multiplyScalar(80);
    skyMat.uniforms.uNight.value = k;
    lc(scene.fog.color, 'fog', k); scene.fog.density = lv('fogD', k);
    lc(hemi.color, 'hemiS', k); lc(hemi.groundColor, 'hemiG', k); hemi.intensity = lv('hemiI', k);
    lc(sun.color, 'sunC', k); sun.intensity = lv('sunI', k);
    lc(fill.color, 'fillC', k); fill.intensity = lv('fillI', k);
    lc(rim.color, 'rimC', k); rim.intensity = lv('rimI', k);
    water.material.uniforms.uSpec.value = 1 - 0.85 * k;
    lc(water.material.uniforms.uFog.value, 'hor', k); water.material.uniforms.uSunDir.value.copy(SUN_DIR);
    lc(water.material.uniforms.uDeep.value, 'deep', k); lc(water.material.uniforms.color.value, 'tint', k);
    mistMats.forEach((m) => lc(m.uniforms.uCol.value, 'mist', k));
    hillMats.forEach((m) => { m.uniforms.uDim.value = lv('dim', k); m.uniforms.uNight.value = k; });
    petalLayers.forEach((m) => (m.uniforms.uLight.value = lv('petal', k)));
    lakeLanterns.uniforms.uOp.value = THREE.MathUtils.smoothstep(k, 0.45, 1);
    warmBase = lv('warm', k);
    const wl = lv('warmL', k);
    warmLights.forEach((l, i) => (l.userData.base = 8 * [1.2, 0.8][i] * wl));
    lanternLights.forEach((l) => (l.userData.base = 6 * wl));
    const fl = lv('flood', k);
    floods.forEach((f) => (f.userData.cur = f.userData.base * fl));
    themeLook.exposure = lv('exposure', k);
    themeLook.bloom = lv('bloomS', k); bloom.threshold = lv('bloomT', k);
  }
  // Bake a reflection environment for each mode once (tower hidden so the probe isn't inside it)
  const envMaps = {};
  {
    const pmrem = new THREE.PMREMGenerator(renderer);
    modelGroup.visible = false;
    applyTheme(1); envMaps.night = pmrem.fromScene(scene, 0.04, 0.1, 1500).texture;
    applyTheme(0); envMaps.day = pmrem.fromScene(scene, 0.04, 0.1, 1500).texture;
    modelGroup.visible = true;
    pmrem.dispose();
  }
  const modeBtn = $('#modeToggle');
  let themeTarget = 0;
  try {
    const saved = localStorage.getItem('eshaan-theme');
    themeTarget = saved ? (saved === 'night' ? 1 : 0) : (matchMedia('(prefers-color-scheme: dark)').matches ? 1 : 0);
  } catch (e) { /* storage unavailable */ }
  let themeK = themeTarget;
  function setThemeTarget(v) {
    themeTarget = v;
    document.documentElement.dataset.theme = v ? 'night' : 'day';
    if (modeBtn) {
      modeBtn.setAttribute('aria-pressed', String(!!v));
      modeBtn.setAttribute('aria-label', v ? 'Switch to day' : 'Switch to night');
      modeBtn.querySelector('.mode-txt').textContent = v ? 'Day' : 'Night';
    }
    try { localStorage.setItem('eshaan-theme', v ? 'night' : 'day'); } catch (e) { /* ignore */ }
  }
  setThemeTarget(themeTarget);
  applyTheme(themeK);
  scene.environment = themeK > 0.5 ? envMaps.night : envMaps.day;
  if (modeBtn) modeBtn.addEventListener('click', () => setThemeTarget(themeTarget ? 0 : 1));

  // final grade: subtle lens fringe, vignette and film grain
  const finalPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 cc = vUv - 0.5; float e = dot(cc, cc);
        vec3 col;
        col.r = texture2D(tDiffuse, vUv - cc * e * 0.004).r;
        col.g = texture2D(tDiffuse, vUv).g;
        col.b = texture2D(tDiffuse, vUv + cc * e * 0.004).b;
        col *= 1.0 - e * 0.7;
        col += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.018;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  composer.addPass(finalPass);

  // ======================================================================
  // Floors + free, smooth scroll timeline
  // ======================================================================
  // Scroll progress P runs 0..N (one unit per floor). Within each floor u = P - i:
  //   0.00–0.30 approach the floor        0.30–0.40 push into the window, page irises open
  //   0.43–0.77 the floor's room plays on the left of its page
  //   0.80–0.88 page closes, pull back out  0.88–1.00 drift out (the last floor rises to the roof)
  const NAMES = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth & sixth floors'];
  const SECTIONS = ['About', 'Education', 'Skills', 'Experience', 'Projects', 'Vision & Contact'];
  const FLOORS = (() => {
    const L = P.floors, f = (o) => ({ y: o.y * PG_SCALE, R: o.R * PG_SCALE });
    const out = [0, 1, 2, 3, 4].map((i) => f(L[i]));
    const a = f(L[5]), b = f(L[6]);
    out.push({ y: (a.y + b.y) / 2, R: (a.R + b.R) / 2 });   // 5th & 6th floors share one stop
    return out.map((o, i) => ({ ...o, name: NAMES[i], face: [1, 0, 2, 1, 0, 2][i] }));
  })();
  const N = FLOORS.length;
  const orbit = { a: 0, speed: 0 };
  const HERO = () => isMobile()
    ? { r: 84, th: 0.78 + orbit.a, y: 12, tr: 0, ty: 7, shift: 0, lift: -0.17 }
    : { r: 35, th: 0.78 + orbit.a, y: 8, tr: 0, ty: 7.6, shift: -0.2, lift: 0 };
  // the landing view slowly circles the tower (pauses while you peek into a floor or drag)
  // above the cloud deck, where the intro starts
  const CLOUD = () => ({ r: 165, th: 1.3, y: 108, tr: 0, ty: 66, shift: HERO().shift, lift: HERO().lift });
  const faceTh = (fl) => Math.PI / 2 - fl.face * Math.PI / 4 - modelGroup.rotation.y;
  const mob = () => (isMobile() ? 1.6 : 1);
  const outside = (fl) => ({ r: 30 * mob(), th: faceTh(fl), y: fl.y + 1.6, tr: 0, ty: fl.y, shift: 0, lift: 0 });
  const near = (fl) => ({ r: fl.R + 9 * mob(), th: faceTh(fl), y: fl.y + 0.35, tr: fl.R * 0.6, ty: fl.y, shift: 0, lift: 0 });
  const door = (fl) => ({ r: fl.R + 1.1, th: faceTh(fl), y: fl.y, tr: fl.R - 1, ty: fl.y, shift: 0, lift: 0 });
  // the summit: an aerial view down onto the roofs, tower framed to the left of the closing panel
  const ROOF = () => ({ r: 33 * mob(), th: faceTh(FLOORS[N - 1]) + 0.4, y: MODEL_H + 7 * mob(), tr: 0, ty: MODEL_H * 0.72, shift: isMobile() ? 0 : -0.17, lift: isMobile() ? -0.18 : 0 });
  const KEYS = ['r', 'th', 'y', 'tr', 'ty', 'shift', 'lift'];
  function mixPose(A, B, e) {
    const o = {};
    for (const k of KEYS) o[k] = lerp(A[k], B[k], e);
    let d = B.th - A.th; d = Math.atan2(Math.sin(d), Math.cos(d)); o.th = A.th + d * e;
    return o;
  }
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const ease5 = (t) => t * t * t * (t * (t * 6 - 15) + 10); // smootherstep: gentle start and landing
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function timeline(Pv) {
    if (Pv <= 0) return { pose: HERO(), page: 0, room: 0, floor: 0, summit: 0 };
    const i = Math.min(N - 1, Math.floor(Pv)), u = Pv >= N ? 1 : Pv - i, fl = FLOORS[i], last = i === N - 1;
    const A = i === 0 ? HERO() : outside(FLOORS[i - 1]);
    let pose;
    if (u < 0.3) pose = mixPose(A, near(fl), ease(u / 0.3));
    else if (u < 0.4) pose = mixPose(near(fl), door(fl), ease((u - 0.3) / 0.1));
    else if (u < 0.8) pose = door(fl);
    else if (u < 0.88) pose = mixPose(door(fl), near(fl), ease((u - 0.8) / 0.08));
    else pose = mixPose(near(fl), last ? ROOF() : outside(fl), ease((u - 0.88) / 0.12));
    const page = sstep(0.32, 0.41, u) * (1 - sstep(0.79, 0.88, u));
    const room = sstep(0.43, 0.5, u) * (1 - sstep(0.7, 0.77, u));
    return { pose, page, room, floor: i, summit: last ? sstep(0.93, 0.995, u) : 0 };
  }

  // ---- scroll input: wheel / touch / keys move a target; a critically damped spring follows it
  const scroll = { target: 0, cur: 0, vel: 0 };
  const PX_PER_FLOOR = 1400;
  let flight = null;          // direct camera flights (floor index, rail, "back to the start")
  let inputLocked = true;     // until the intro has landed
  const nudge = (d) => { if (inputLocked || flight) return; scroll.target = clamp(scroll.target + clamp(d, -0.2, 0.2), 0, N); };
  // a floor page with more content than fits scrolls its own content first; at either end the wheel
  // carries on moving through the tower
  const fpScroll = $('#fpScroll');
  const pageCanScroll = (dir) => {
    if (!fpScroll || !page.el.classList.contains('open')) return false;
    const max = fpScroll.scrollHeight - fpScroll.clientHeight;
    if (max < 2) return false;
    return dir > 0 ? fpScroll.scrollTop < max - 1 : fpScroll.scrollTop > 1;
  };
  let edgeHold = 0;
  addEventListener('wheel', (e) => {
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    if (pageCanScroll(Math.sign(d))) { fpScroll.scrollTop += d; edgeHold = performance.now(); return; }
    if (performance.now() - edgeHold < 350) return;   // a short pause at the end of the content before moving on
    nudge(d / PX_PER_FLOOR);
  }, { passive: false });
  let touchY = null;
  addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (touchY === null) return;
    const y = e.touches[0].clientY, dy = touchY - y; touchY = y;
    if (pageCanScroll(Math.sign(dy))) { fpScroll.scrollTop += dy; edgeHold = performance.now(); return; }
    if (performance.now() - edgeHold < 350) return;
    nudge((dy * 2.2) / PX_PER_FLOOR);
  }, { passive: true });
  addEventListener('touchend', () => { touchY = null; });
  const pageAt = (i) => i + 0.6;
  addEventListener('keydown', (e) => {
    if (inputLocked || flight) return;
    const cur = scroll.target;
    if (['ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); scroll.target = Math.min(N, Math.floor(cur - 0.6 + 1e-3) + 1 + 0.6); }
    else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); const k = Math.ceil(cur - 0.6 - 1e-3) - 1; scroll.target = k < 0 ? 0 : pageAt(k); }
    else if (e.key === 'Home') go('start');
    else if (e.key === 'End') scroll.target = N;
  });
  function stepScroll(dt) {
    const w = reduced ? 30 : 6.5;
    let left = dt;
    while (left > 0) { // sub-steps keep the spring stable on slow frames
      const h = Math.min(left, 1 / 120); left -= h;
      const a = -w * w * (scroll.cur - scroll.target) - 2 * w * scroll.vel;
      scroll.vel += a * h; scroll.cur += scroll.vel * h;
    }
    if (Math.abs(scroll.cur - scroll.target) < 2e-4 && Math.abs(scroll.vel) < 2e-3) { scroll.cur = scroll.target; scroll.vel = 0; }
    scroll.cur = clamp(scroll.cur, 0, N);
  }

  // ---- write DOM only when a value really changes
  const domCache = new WeakMap();
  function css(el, prop, val) {
    let c = domCache.get(el); if (!c) domCache.set(el, (c = {}));
    if (c[prop] === val) return; c[prop] = val;
    if (prop.startsWith('--')) el.style.setProperty(prop, val); else el.style[prop] = val;
  }
  function cls(el, name, on) {
    let c = domCache.get(el); if (!c) domCache.set(el, (c = {}));
    const k = 'c:' + name; if (c[k] === on) return; c[k] = on; el.classList.toggle(name, on);
  }

  // ---- floor page overlay
  const page = { el: $('#floorPage'), num: $('#fpNum'), name: $('#fpName'), title: $('#fpTitle'), shown: -1 };
  const contents = Array.from(document.querySelectorAll('.fp-content'));
  const fpPrev = $('#fpPrev'), fpNext = $('#fpNext');
  const veilEl = $('#veil'), fpMoreEl = $('#fpMore'), homeBtn = $('#homeBtn'), hintBox = $('#floorHint');
  const hint = { shown: 0, done: false, floor: -1 };
  const copyEl = $('#copy'), hintEl = $('#scrollHint'), railEl = $('#rail'), summitEl = $('#summit');
  const railBtns = Array.from(railEl.querySelectorAll('button[data-go]'));
  const indexBtns = Array.from(document.querySelectorAll('#floorIndex button'));
  function setPage(i, amt, room) {
    if (page.shown !== i) {
      page.shown = i;
      page.num.textContent = String(i).padStart(2, '0');
      page.name.textContent = FLOORS[i].name;
      page.title.textContent = SECTIONS[i];
      $('#fpNumeral').textContent = '一二三四五六'[i];
      contents.forEach((c) => c.classList.toggle('on', +c.dataset.floor === i));
      if (fpScroll) fpScroll.scrollTop = 0;
      fpPrev.querySelector('span').textContent = i === 0 ? 'Back outside' : `${String(i - 1).padStart(2, '0')} ${SECTIONS[i - 1]}`;
      fpNext.querySelector('span').textContent = i === N - 1 ? 'Up to the roof' : `${String(i + 1).padStart(2, '0')} ${SECTIONS[i + 1]}`;
      $('#srStage').textContent = `${FLOORS[i].name}: ${SECTIONS[i]}`;
    }
    if (fpScroll) {
      const more = fpScroll.scrollHeight - fpScroll.clientHeight - fpScroll.scrollTop > 4;
      cls(fpScroll, 'has-more', more); cls(fpMoreEl, 'on', more && amt > 0.98);
    }
    css(page.el, '--iris', amt.toFixed(3));
    css(page.el, '--room', room.toFixed(3));
    cls(page.el, 'vis', amt > 0.001);
    cls(page.el, 'open', amt > 0.98);
    if (amt > 0.9) cls(page.el, 'reveal', true); else if (amt < 0.05) cls(page.el, 'reveal', false);
    page.el.setAttribute('aria-hidden', amt > 0.5 ? 'false' : 'true');
  }
  fpNext.addEventListener('click', () => { const i = page.shown; scroll.target = i === N - 1 ? N : pageAt(i + 1); });
  fpPrev.addEventListener('click', () => { const i = page.shown; scroll.target = i === 0 ? 0 : pageAt(i - 1); });

  // ======================================================================
  // Dollhouse peek: hover a floor on the landing view and the front of that floor slides away
  // (camera stays put), so you look straight into its room like an open dollhouse.
  // ======================================================================
  renderer.localClippingEnabled = true;
  // A fragment is cut only if it is on the cut side of ALL three planes (clipIntersection):
  // above the floor, below its ceiling, and in front of the moving vertical plane.
  const cutAbove = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const cutBelow = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const cutFront = new THREE.Plane(new THREE.Vector3(1, 0, 0), 1000);
  const CUTS = [cutAbove, cutBelow, cutFront];
  {
    const cache = new Map();
    pg.traverse((o) => {
      if (!o.isMesh || o.material.colorWrite === false) return;
      let m = cache.get(o.material);
      if (!m) {
        m = o.material.clone();
        m.onBeforeCompile = o.material.onBeforeCompile;
        m.clippingPlanes = CUTS; m.clipIntersection = true; m.clipShadows = true;
        cache.set(o.material, m);
      }
      o.material = m;
    });
  }
  const LF = P.floors;
  const STOPS = [0, 1, 2, 3, 4, 5].map((i) => LF[i]); // the 5th & 6th floors share one stop: its room is on the 5th

  // ---- animated rooms (js/rooms.js) with a shared rigged avatar
  const rooms = window.buildRooms(THREE, STOPS, { RoundedBoxGeometry });
  rooms.forEach((r) => pg.add(r.group));
  const avatarReady = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'js/avatar.js?v=18';
    s.onload = () => {
      try {
        const bin = atob(window.AVATAR_GLB), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        window.AVATAR_GLB = null;
        const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
        loader.parse(u8.buffer, '', (gltf) => { rooms.attachAvatar(gltf); resolve(true); }, (e) => { console.warn('avatar', e); resolve(false); });
      } catch (e) { console.warn('avatar', e); resolve(false); }
    };
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });

  // ---- floor picking against a steady "landing" camera, so the view can move while you peek
  const heroCam = new THREE.PerspectiveCamera(30, 1, 0.1, 1200);
  const hv = new THREE.Vector3();
  function placeCam(c, pose) {
    c.position.set(Math.cos(pose.th) * pose.r, pose.y, Math.sin(pose.th) * pose.r);
    const tg = new THREE.Vector3(Math.cos(pose.th) * pose.tr, pose.ty, Math.sin(pose.th) * pose.tr);
    c.lookAt(tg); c.updateMatrix();
    const dist = c.position.distanceTo(tg), visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)), visW = visH * c.aspect;
    const rgt = new THREE.Vector3().setFromMatrixColumn(c.matrix, 0), upv = new THREE.Vector3().setFromMatrixColumn(c.matrix, 1);
    c.position.addScaledVector(rgt, -pose.shift * visW).addScaledVector(upv, pose.lift * visH);
    c.updateMatrixWorld();
  }
  const toScreen = (c, x, y, z) => { hv.set(x, y, z).project(c); return [(hv.x * 0.5 + 0.5) * innerWidth, (-hv.y * 0.5 + 0.5) * innerHeight]; };
  function floorUnderPointer(px, py) {
    heroCam.aspect = camera.aspect; heroCam.updateProjectionMatrix();
    placeCam(heroCam, HERO());
    const S = PG_SCALE, [cx] = toScreen(heroCam, 0, STOPS[0].base * S, 0);
    const side = new THREE.Vector3().setFromMatrixColumn(heroCam.matrixWorld, 0).multiplyScalar(6.2 * S * 1.45);
    const [sx] = toScreen(heroCam, side.x, STOPS[0].base * S + 3, side.z);
    const halfW = Math.abs(sx - cx) * 1.05;
    if (Math.abs(px - cx) > halfW) return -1;
    for (let i = STOPS.length - 1; i >= 0; i--) {
      const [, sy] = toScreen(heroCam, 0, (i === 0 ? 0 : STOPS[i].base - 0.7) * S, 0);
      const [, top] = toScreen(heroCam, 0, (i === STOPS.length - 1 ? P.height : STOPS[i + 1].base - 0.7) * S, 0);
      if (py <= sy && py >= top) return i;
    }
    return -1;
  }
  const roomLight = new THREE.PointLight(0xffe3c0, 0, 9, 1.6); pg.add(roomLight);
  // each floor's signature light (lamp glow, screen glow, forge, gallery spot, moonlight)
  const roomAccent = new THREE.PointLight(0xffffff, 0, 6, 1.6); scene.add(roomAccent);
  function signatureLight(i, k) {
    const L = rooms[i].light, st = STOPS[i];
    if (!L) return;
    roomLight.color.set(L.main);
    roomLight.intensity *= L.mainK;
    L.accent.getWorldPosition(roomAccent.position);
    roomAccent.color.set(L.color);
    roomAccent.intensity = L.k * k * (st.R / 4.4);
    roomAccent.distance = st.R * PG_SCALE * 1.7;
  }
  const peek = { floor: -1, cand: -1, candT: 0, amt: 0, shown: -1, force: -1 };

  // ======================================================================
  // Clouds for the intro: soft billboards around the descent path that part as the camera passes
  // ======================================================================
  const clouds = (() => {
    // painted cumulus puffs: bright sunlit tops, soft grey undersides, feathered edges (a few variants)
    const variants = [0, 1, 2, 3].map((v) => {
      const S = 512, c = document.createElement('canvas'); c.width = S; c.height = S / 2;
      const g = c.getContext('2d'), r = rng(31 + v * 17);
      const blobs = [];
      for (let i = 0; i < 34; i++) {
        const x = S * (0.18 + r() * 0.64), base = S * 0.36, rad = S * (0.05 + r() * 0.1) * (1 - Math.abs(x / S - 0.5) * 1.1);
        blobs.push([x, base - r() * rad * 1.6, rad]);
      }
      // shadow pass (grey, slightly lower), then the lit pass on top
      for (const [pass, col, dy] of [[0, '150,158,170', 0.18], [1, '255,255,255', 0]]) {
        for (const [x, y, rad] of blobs) {
          const yy = y + rad * dy;
          const gr = g.createRadialGradient(x - rad * 0.25, yy - rad * 0.3, rad * 0.1, x, yy, rad);
          gr.addColorStop(0, `rgba(${col},${pass ? 0.95 : 0.8})`); gr.addColorStop(0.7, `rgba(${col},${pass ? 0.6 : 0.5})`); gr.addColorStop(1, `rgba(${col},0)`);
          g.fillStyle = gr; g.beginPath(); g.arc(x, yy, rad, 0, Math.PI * 2); g.fill();
        }
      }
      // flat-ish base fading out
      const fb = g.createLinearGradient(0, S * 0.3, 0, S * 0.5);
      fb.addColorStop(0, 'rgba(0,0,0,0)'); fb.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = fb; g.fillRect(0, S * 0.3, S, S * 0.2);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    });
    const group = new THREE.Group(); scene.add(group); aoHide.push(group);
    const items = [], rr = rng(77);
    const start = CLOUD();
    const count = LOWQ ? 40 : 70;
    for (let i = 0; i < count; i++) {
      // a broad cloud deck below the starting camera, densest around the line of descent
      const a = start.th + (rr() - 0.5) * 1.5, rad = 25 + Math.pow(rr(), 0.7) * 190;
      const y = 44 + rr() * 16;
      const m = new THREE.SpriteMaterial({ map: variants[i % 4], transparent: true, depthWrite: false, fog: false, opacity: 0 });
      const sp = new THREE.Sprite(m);
      const size = 22 + rr() * 34;
      sp.scale.set(size * 2, size, 1);
      sp.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      sp.renderOrder = 20;
      group.add(sp);
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), rr() < 0.5 ? 1.2 : -1.2); // part sideways, away from the path
      items.push({ sp, base: sp.position.clone(), dir, op: 0.75 + rr() * 0.25, delay: rr() * 0.15 });
    }
    const tint = new THREE.Color();
    return {
      group,
      update(k, night) {
        group.visible = k < 1;
        if (!group.visible) return;
        tint.setRGB(1, 1, 1).lerp(cA.set(0x5a6684), night);
        for (const it of items) {
          const part = sstep(0.3 + it.delay, 0.72 + it.delay, k);   // the deck opens as the camera dives through
          it.sp.position.copy(it.base).addScaledVector(it.dir, part * 45);
          it.sp.position.y = it.base.y - part * 6;
          const near = sstep(3, 14, it.sp.position.distanceTo(camera.position));
          it.sp.material.opacity = it.op * (1 - sstep(0.6, 0.9, k)) * near;
          it.sp.material.color.copy(tint);
        }
      },
    };
  })();

  // ======================================================================
  // Pointer: parallax, drag-to-rotate, hover peek, custom cursor
  // ======================================================================
  const pointer = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, in: false };
  const par = { x: 0, y: 0 };
  let drag = null, spinVel = 0, touchStart = null, tapPeek = false, lastDragMoved = false;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType !== 'mouse') touchStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.in = true;
    pointer.nx = (e.clientX / innerWidth) * 2 - 1; pointer.ny = (e.clientY / innerHeight) * 2 - 1;
    if (drag) {
      const dx = e.clientX - drag.x, tdx = e.clientX - drag.sx, tdy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(tdx, tdy) > 6 && (e.pointerType === 'mouse' || Math.abs(tdx) > Math.abs(tdy))) drag.moved = true;
      if (drag.moved && scroll.cur < 0.03 && !flight) { modelGroup.rotation.y += dx * 0.0065; spinVel = dx * 0.0065; }
      drag.x = e.clientX;
    }
  });
  addEventListener('pointerup', (e) => {
    if (touchStart && drag && !drag.moved && Math.abs(e.clientY - touchStart.y) < 12) {
      tapPeek = floorUnderPointer(e.clientX, e.clientY) >= 0; pointer.x = e.clientX; pointer.y = e.clientY;
    }
    lastDragMoved = !!(drag && drag.moved);
    drag = null; touchStart = null;
  });
  document.addEventListener('pointerleave', () => { pointer.in = false; });
  addEventListener('blur', () => { pointer.in = false; });

  // Custom cursor
  const cursorEl = $('#cursor'), cRing = cursorEl.querySelector('.c-ring'), cDot = cursorEl.querySelector('.c-dot'), cLabel = cursorEl.querySelector('.c-label');
  const cur = { x: innerWidth / 2, y: innerHeight / 2 };
  if (!isTouch) document.documentElement.classList.add('has-cursor');
  let hoverLink = false;
  document.addEventListener('pointerover', (e) => { hoverLink = !!(e.target.closest && e.target.closest('[data-cursor="link"], a, button')); });

  // Headline scan on hover (one run at a time)
  document.querySelectorAll('[data-scan]').forEach((h) => {
    const html = h.innerHTML;
    const a = document.createElement('span'); a.className = 'scan'; a.setAttribute('aria-hidden', 'true'); a.innerHTML = html;
    const b = document.createElement('span'); b.className = 'scan-glow'; b.setAttribute('aria-hidden', 'true'); b.innerHTML = html;
    h.append(a, b);
    h.addEventListener('pointerenter', () => {
      if (h.classList.contains('scanning') || reduced) return;
      h.classList.add('scanning');
      setTimeout(() => h.classList.remove('scanning'), 1500);
    });
  });

  // ---- navigation: floor index, header, rail, summit all share go()
  function go(dest) {
    if (inputLocked) return;
    const toStart = dest === 'start';
    const i = toStart ? -1 : clamp(+dest, 0, N - 1);
    if (!toStart && scroll.cur > i + 0.3 && scroll.cur < i + 0.86) { scroll.target = pageAt(i); return; }
    if (toStart && scroll.cur < 0.02) { scroll.target = 0; return; }
    peek.force = -1;
    // close an open page first, then fly straight to the destination
    flight = { dest: i, phase: tl.page > 0.01 || tl.room > 0.0005 ? 'exit' : 'fly', t0: 0, from: null, dur: 1 };
    if (flight.phase === 'exit') scroll.target = Math.min(N, Math.floor(scroll.cur) + 0.885);
  }
  document.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', (e) => {
    e.preventDefault();
    const v = el.dataset.go; go(v === 'start' ? 'start' : +v);
  }));
  indexBtns.forEach((b) => {
    b.addEventListener('pointerenter', () => { peek.force = +b.dataset.peek; });
    b.addEventListener('pointerleave', () => { peek.force = -1; });
    b.addEventListener('focus', () => { peek.force = +b.dataset.peek; });
    b.addEventListener('blur', () => { peek.force = -1; });
  });

  // ======================================================================
  // Inspection guides (SVG)
  // ======================================================================
  const G = {
    wrap: $('#gWrap'), br: $('#gBrackets'), anchors: $('#gAnchors'), dim: $('#gDim'), leader: $('#gLeader'),
    hit: $('#gHit'), dimText: $('#gDimText'), title: $('#gTitle'), sub: $('#gSub'), chip: $('#gChip'),
  };
  const anchorEls = Array.from({ length: 4 }, () => {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('r', '2.6'); G.anchors.appendChild(c); return c;
  });
  const gRect = { x0: 0, y0: 0, x1: 0, y1: 0, init: false };
  const v3 = new THREE.Vector3();
  function project(x, y, z) {
    v3.set(x, y, z).applyMatrix4(pg.matrixWorld).project(camera);
    return [(v3.x * 0.5 + 0.5) * innerWidth, (-v3.y * 0.5 + 0.5) * innerHeight];
  }
  function updateGuides(fi, amt, dt) {
    css(G.wrap, 'opacity', (amt * 0.95).toFixed(3));
    if (fi < 0 || amt < 0.01) { gRect.init = false; return; }
    const st = STOPS[fi], R = st.R * 1.05;
    let x0 = Infinity, x1 = -Infinity, yy0 = Infinity, yy1 = -Infinity;
    const ring = [];
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4 + Math.PI / 8, X = Math.sin(a) * R, Z = Math.cos(a) * R;
      for (const Y of [st.base, st.base + st.h]) {
        const [sx, sy] = project(X, Y, Z);
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); yy0 = Math.min(yy0, sy); yy1 = Math.max(yy1, sy);
        if (Y === st.base && j % 2 === 0) ring.push([sx, sy]);
      }
    }
    if (!gRect.init) Object.assign(gRect, { x0, x1, y0: yy0, y1: yy1, init: true });
    const k = 1 - Math.exp(-dt * 14);
    gRect.x0 = lerp(gRect.x0, x0 - 14, k); gRect.x1 = lerp(gRect.x1, x1 + 14, k);
    gRect.y0 = lerp(gRect.y0, yy0 - 14, k); gRect.y1 = lerp(gRect.y1, yy1 + 14, k);
    const { x0: a, x1: c, y0: bt, y1: d } = gRect, L = 14;
    G.br.setAttribute('d', `M${a.toFixed(1)} ${(bt + L).toFixed(1)}V${bt.toFixed(1)}H${(a + L).toFixed(1)} M${(c - L).toFixed(1)} ${bt.toFixed(1)}H${c.toFixed(1)}V${(bt + L).toFixed(1)} M${c.toFixed(1)} ${(d - L).toFixed(1)}V${d.toFixed(1)}H${(c - L).toFixed(1)} M${(a + L).toFixed(1)} ${d.toFixed(1)}H${a.toFixed(1)}V${(d - L).toFixed(1)}`);
    ring.forEach(([sx, sy], i) => { anchorEls[i].setAttribute('cx', sx.toFixed(1)); anchorEls[i].setAttribute('cy', sy.toFixed(1)); });
    const hx = (a + c) / 2, hy = bt;
    G.hit.setAttribute('cx', hx.toFixed(1)); G.hit.setAttribute('cy', hy.toFixed(1));
    const flip = !isMobile() && c + 260 > innerWidth * 0.56;
    const lx = flip ? Math.max(24, a - 230) : c + 30, ly = Math.max(70, bt - 30);
    G.leader.setAttribute('d', flip ? `M${hx} ${hy}L${lx + 204} ${ly + 8}H${lx}` : `M${hx} ${hy}L${lx - 14} ${ly + 8}H${lx + 190}`);
    G.title.setAttribute('x', lx); G.title.setAttribute('y', ly);
    G.sub.setAttribute('x', lx); G.sub.setAttribute('y', ly + 22);
    // a dark chip behind the label so it reads on any background
    {
      const w = Math.max(G.title.getComputedTextLength(), G.sub.getComputedTextLength(), 120) + 28;
      G.chip.setAttribute('x', lx - 14); G.chip.setAttribute('y', ly - 22); G.chip.setAttribute('width', w); G.chip.setAttribute('height', 54);
    }
    if (G.title.textContent !== `${String(fi).padStart(2, '0')} — ${SECTIONS[fi]}`) {
      G.title.textContent = `${String(fi).padStart(2, '0')} — ${SECTIONS[fi]}`;
      G.dirty = true;
      G.sub.textContent = `${FLOORS[fi].name} · click to enter`;
    }
  }
  // clicking the tower while a floor is open in the peek takes you into that floor
  canvas.addEventListener('click', () => { if (peek.shown >= 0 && peek.amt > 0.5 && !lastDragMoved && !isTouch) go(peek.shown); });

  // ======================================================================
  // Resize + adaptive quality
  // ======================================================================
  function resize() {
    size.w = innerWidth; size.h = innerHeight;
    renderer.setPixelRatio(DPR);
    renderer.setSize(size.w, size.h, false);
    composer.setPixelRatio(DPR);
    composer.setSize(size.w, size.h);
    water.getRenderTarget().setSize(Math.round(size.w * DPR * reflScale), Math.round(size.h * DPR * reflScale));
    finalPass.uniforms.uRes.value.set(size.w * DPR, size.h * DPR);
    petalLayers.forEach((m) => (m.uniforms.uPR.value = DPR));
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  // Watch the frame time once the intro is over and step quality down (never up) if frames are dropping.
  const perf = { ema: 1 / 60, slow: 0, level: 0, warm: 0 };
  function adaptQuality(dt) {
    if (intro.on || !started) return;
    perf.warm += dt; if (perf.warm < 1.5) return;
    perf.ema = lerp(perf.ema, dt, 0.05);
    perf.slow = perf.ema > 1 / 45 ? perf.slow + dt : 0;
    if (perf.slow < 2 || perf.level >= 4) return;
    perf.slow = 0; perf.level++; perf.ema = 1 / 60; perf.warm = 0;
    if (perf.level === 1) { DPR = Math.max(1, DPR * 0.8); resize(); }
    else if (perf.level === 2 && gtao) gtao.enabled = false;
    else if (perf.level === 3) { bloom.enabled = false; DPR = 1; resize(); }
    else if (perf.level === 4) { DPR = 0.8; resize(); }
  }

  // ======================================================================
  // Main loop
  // ======================================================================
  const clock = new THREE.Clock();
  const target = new THREE.Vector3();
  let started = false;
  const intro = { on: false, t0: 0, dur: reduced ? 0.01 : 4.8, k: 0, revealed: false };

  const camRight = new THREE.Vector3(), camUp = new THREE.Vector3();
  let tl = { pose: HERO(), page: 0, room: 0, floor: 0, summit: 0 };
  const roomCam = { floor: -1, t0: 0 };
  const hotRay = new THREE.Raycaster(), ndc2 = new THREE.Vector2(), hotState = { key: '', item: null };
  // clicking a highlighted object scrolls its part of the page into view
  addEventListener('click', (e) => {
    if (!hotState.item || (e.target.closest && e.target.closest('.fp-inner, a, button'))) return;
    const el = document.querySelector(`.fp-content.on [data-hot="${hotState.item.key}"]`);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  });
  // copy the email address
  document.querySelectorAll('.copy-mail').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.mail); } catch (err) { /* clipboard blocked: fall back to selecting */ }
    b.classList.add('done'); b.querySelector('.cm-act').textContent = 'Copied';
    setTimeout(() => { b.classList.remove('done'); b.querySelector('.cm-act').textContent = 'Copy'; }, 1800);
  }));
  const smoothK = (rate, dt) => 1 - Math.exp(-dt * rate);
  function applyCamera(t, dt) {
    stepScroll(dt);
    tl = timeline(scroll.cur);
    let cam = tl.pose;

    // ---- intro: from above the clouds, down through them, to the landing view
    if (!started) cam = CLOUD();
    else if (intro.on) {
      intro.k = intro.freeze !== undefined ? intro.freeze : clamp((performance.now() - intro.t0) / (intro.dur * 1000), 0, 1);
      cam = mixPose(CLOUD(), cam, ease5(intro.k));
      if (intro.k > 0.6 && !intro.revealed) { intro.revealed = true; document.body.classList.remove('pre'); }
      if (intro.k >= 1) { intro.on = false; inputLocked = false; }
    }

    // ---- direct flights between floors / back to the start
    if (flight) {
      if (flight.phase === 'exit') {
        if (tl.page < 0.01 && tl.room < 0.0005) { flight.phase = 'fly'; }
      }
      if (flight.phase === 'fly' && !flight.from) {
        flight.from = { ...tl.pose }; flight.t0 = performance.now();
        const fromF = scroll.cur, toF = flight.dest < 0 ? 0 : flight.dest + 0.3;
        flight.dur = reduced ? 0.05 : clamp(1.3 + Math.abs(toF - fromF) * 0.22, 1.3, 2.6);
      }
      if (flight.phase === 'fly') {
        const k = clamp((performance.now() - flight.t0) / (flight.dur * 1000), 0, 1), e = ease5(k);
        const to = flight.dest < 0 ? HERO() : near(FLOORS[flight.dest]);
        cam = mixPose(flight.from, to, e);
        cam.r += Math.sin(Math.PI * e) * 7; cam.y += Math.sin(Math.PI * e) * 2.5; // swing out a little on the way
        tl = { pose: cam, page: 0, room: 0, floor: flight.dest < 0 ? 0 : flight.dest, summit: 0 };
        if (k >= 1) {
          const end = flight.dest < 0 ? 0 : flight.dest + 0.3;
          scroll.cur = end; scroll.vel = 0; scroll.target = flight.dest < 0 ? 0 : pageAt(flight.dest);
          flight = null;
        }
      }
    }

    // inside a floor: the camera stands in the room by the window it came through
    const inRoom = tl.room > 0.0005;
    const wantFov = inRoom ? 50 : 30;
    if (camera.fov !== wantFov) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
    const pk0 = smoothK(3, dt);
    par.x = lerp(par.x, pointer.in ? pointer.nx : 0, pk0); par.y = lerp(par.y, pointer.in ? pointer.ny : 0, pk0);
    if (inRoom) {
      const st = STOPS[tl.floor], a = FLOORS[tl.floor].face * Math.PI / 4, dx = Math.sin(a), dz = Math.cos(a);
      const sway = reduced ? 0 : 1;
      if (roomCam.floor !== tl.floor) { roomCam.floor = tl.floor; roomCam.t0 = t; }
      // a slow push-in and drift while you read
      const since = t - roomCam.t0, push = reduced ? 0 : ease(Math.min(1, since / 16));
      const dRad = lerp(0.86, 0.7, push), drift = reduced ? 0 : Math.sin(since * 0.12) * 0.12;
      camera.position.copy(pg.localToWorld(hv.set(dx * st.R * dRad + dz * (par.x * 0.25 * sway + drift) + dz * par.x * 0.25 * sway, st.base + st.h * lerp(0.66, 0.6, push) - par.y * 0.12 * sway, dz * st.R * dRad - dx * (par.x * 0.25 * sway + drift))));
      target.copy(pg.localToWorld(hv.set(0, st.base + st.h * 0.3, 0)));
      camera.lookAt(target);
      camera.updateMatrix();
      if (!isMobile()) { // keep the room in the left part of the page, the text sits on the right
        camRight.setFromMatrixColumn(camera.matrix, 0);
        target.addScaledVector(camRight, st.R * PG_SCALE * 0.42);
        camera.lookAt(target);
      } else { camUp.set(0, 1, 0); target.addScaledVector(camUp, -st.h * PG_SCALE * 0.35); camera.lookAt(target); }
    } else {
      roomCam.floor = -1;
      // eased cursor parallax, calmer while inside the tower
      const pk = (reduced ? 0 : 1) * (1 - sstep(0.02, 0.3, scroll.cur) * 0.7) * (intro.on ? intro.k : 1);
      const th = cam.th + par.x * 0.075 * pk;
      const y = cam.y - par.y * 0.9 * pk;
      camera.position.set(Math.cos(th) * cam.r, Math.max(0.6, y), Math.sin(th) * cam.r);
      target.set(Math.cos(cam.th) * cam.tr + par.x * 0.25 * pk, cam.ty - par.y * 0.25 * pk, Math.sin(cam.th) * cam.tr);
      camera.lookAt(target);
      if (!reduced) camera.position.y += Math.sin(t * 0.35) * 0.08 * pk;
      // Off-centre framing by sliding the camera sideways (an asymmetric frustum breaks the water reflection)
      camera.updateMatrix();
      const dist = camera.position.distanceTo(target);
      const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), visW = visH * camera.aspect;
      camRight.setFromMatrixColumn(camera.matrix, 0); camUp.setFromMatrixColumn(camera.matrix, 1);
      camera.position.addScaledVector(camRight, -cam.shift * visW).addScaledVector(camUp, cam.lift * visH);
    }

    // ---- UI tied to the timeline
    const heroK = flight ? 0 : 1 - sstep(0.0, 0.12, scroll.cur);
    const peekDim = peek.force >= 0 ? 0 : 0.65 * peek.amt;
    css(copyEl, 'opacity', (heroK * (1 - peekDim)).toFixed(3));
    css(copyEl, 'visibility', heroK < 0.01 ? 'hidden' : 'visible');
    cls(hintEl, 'hide', scroll.cur > 0.05 || !!flight || !intro.revealed);
    cls(railEl, 'show', !intro.on && started && (scroll.cur > 0.12 || (flight && flight.dest >= 0)) && tl.summit < 0.5);
    const activeRail = flight ? (flight.dest < 0 ? -1 : flight.dest) : scroll.cur > 0.12 ? tl.floor : -1;
    railBtns.forEach((b) => cls(b, 'on', b.dataset.go !== 'start' && +b.dataset.go === activeRail));
    const sm = !flight && tl.summit > 0.5;
    cls(homeBtn, 'show', !intro.on && started && (scroll.cur > 0.12 || !!flight) && !sm);
    // first visit to a floor page: tell people the wheel moves between floors (until they've done it)
    const pageOpen = tl.page > 0.95 && !flight;
    if (pageOpen) {
      if (hint.floor >= 0 && hint.floor !== tl.floor) hint.done = true;  // they've already moved between floors
      hint.floor = tl.floor; hint.shown += dt;
      if (hint.shown > 7) hint.done = true;
    }
    cls(hintBox, 'show', pageOpen && !hint.done);
    css(veilEl, 'opacity', Math.max(heroK, tl.summit).toFixed(3));
    cls(summitEl, 'show', sm); summitEl.setAttribute('aria-hidden', sm ? 'false' : 'true');
    setPage(tl.floor, tl.page, tl.room);
  }

  let shadowKey = '', roomDim = 0;
  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    adaptQuality(dt);

    // slow orbit on the landing view: eases in and out so pausing never jolts
    {
      const want = (!reduced && started && !intro.on && scroll.cur < 0.02 && !flight && peek.amt === 0 && peek.force < 0 && !(drag && drag.moved)) ? 0.028 : 0;
      orbit.speed = lerp(orbit.speed, want, smoothK(1.5, dt));
      orbit.a += orbit.speed * dt;
    }
    // spin inertia (frame-rate independent)
    if (!drag) { modelGroup.rotation.y += spinVel * dt * 60; spinVel *= Math.pow(0.94, dt * 60); if (Math.abs(spinVel) < 1e-5) spinVel = 0; }
    const inTower = scroll.cur > 0.03 || !!flight;

    applyCamera(t, dt);
    camera.updateMatrixWorld();
    clouds.update(started ? (intro.on ? intro.k : 1) : 0, themeK);

    // ---- dollhouse peek (landing view only; the full floor opens by scrolling or clicking)
    let want = -1;
    const canPeek = !inTower && !intro.on && started && !(drag && drag.moved);
    if (canPeek) {
      if (peek.force >= 0) want = peek.force;
      else if (isTouch) want = tapPeek ? floorUnderPointer(pointer.x, pointer.y) : -1;
      else if (pointer.in && !hoverLink) want = floorUnderPointer(pointer.x, pointer.y);
    }
    // a new floor must be held briefly before we switch (keeps it calm while the pointer moves)
    if (want !== peek.cand) { peek.cand = want; peek.candT = t; }
    const hold = peek.force >= 0 ? 0.02 : peek.floor < 0 ? 0.1 : 0.22;
    if (peek.cand !== peek.floor && t - peek.candT > hold) peek.floor = peek.cand;
    const goingOut = peek.shown !== peek.floor;
    peek.amt = clamp(peek.amt + (goingOut || peek.floor < 0 ? -1 : 1) * dt / (reduced ? 0.05 : 0.5), 0, 1);
    if (peek.amt === 0) peek.shown = peek.floor;
    indexBtns.forEach((b, i) => cls(b, 'on', i === peek.shown && peek.amt > 0.4));

    // which room is on show: the peeked one, or the floor whose page is open
    const roomIdx = tl.room > 0.0005 ? tl.floor : (peek.shown >= 0 && peek.amt > 0 ? peek.shown : -1);
    rooms.forEach((r, i) => {
      const on = i === roomIdx;
      r.group.visible = on;
      if (!on) return;
      r.group.userData.ceiling.visible = tl.room > 0.0005;
      // turn the room to face whoever is looking: the window we flew through, or the landing camera
      if (tl.room > 0.0005) r.group.rotation.y = FLOORS[i].face * Math.PI / 4;
      else { pg.worldToLocal(hv.copy(camera.position)); r.group.rotation.y = Math.atan2(hv.x, hv.z); }
      r.update(t, dt);
    });
    if (tl.room > 0.0005) {
      const st = STOPS[tl.floor];
      roomLight.position.set(0, st.base + st.h * 0.8, 0);
      roomLight.intensity = 1.6 * (st.R / 4.4); roomLight.distance = st.R * PG_SCALE * 2.6;
      signatureLight(tl.floor, Math.min(1, tl.room * 1.5));
    }
    if (peek.shown >= 0 && peek.amt > 0) {
      const st = STOPS[peek.shown], S = PG_SCALE;
      // cut between this floor's slab and its ceiling: only the floor's own walls open
      cutAbove.constant = (st.base + 0.04) * S;
      cutBelow.constant = -(st.base + st.h + 0.02) * S;
      const ux = camera.position.x, uz = camera.position.z, ul = Math.hypot(ux, uz) || 1;
      cutFront.normal.set(-ux / ul, 0, -uz / ul);
      cutFront.constant = lerp((st.R + 2.5) * S, -0.15 * st.R * S, ease(peek.amt));
      roomLight.position.set(0, st.base + st.h * 0.75, 0);
      roomLight.intensity = 4 * ease(peek.amt) * (st.R / 4.4);
      roomLight.distance = st.R * S * 2.4;
      if (tl.room <= 0.0005) signatureLight(peek.shown, ease(peek.amt));
    } else {
      cutFront.constant = 1000; if (tl.room <= 0.0005) { roomLight.intensity = 0; roomAccent.intensity = 0; }
    }
    updateGuides(peek.shown, peek.amt, dt);

    // ---- objects in the room you can hover: they light up the matching part of the page
    let hotNow = null;
    if (tl.room > 0.5 && !isTouch && pointer.in && !flight && (isMobile() || pointer.x < innerWidth * 0.5)) {
      ndc2.set((pointer.x / innerWidth) * 2 - 1, -(pointer.y / innerHeight) * 2 + 1);
      hotRay.setFromCamera(ndc2, camera);
      const list = rooms[tl.floor].hot;
      let best = Infinity;
      for (const h of list) {
        const hit = hotRay.intersectObject(h.obj, true)[0];
        if (hit && hit.distance < best) { best = hit.distance; hotNow = h; }
      }
    }
    const hk = hotNow ? `${tl.floor}:${hotNow.key}` : '';
    if (hk !== hotState.key) {
      hotState.key = hk; hotState.item = hotNow;
      document.querySelectorAll('[data-hot].hl').forEach((el) => el.classList.remove('hl'));
      if (hotNow) document.querySelectorAll(`.fp-content.on [data-hot="${hotNow.key}"]`).forEach((el) => el.classList.add('hl'));
    }

    // ---- shadows only re-render when the tower turns, a floor opens or the light moves
    const key = `${modelGroup.rotation.y.toFixed(4)}|${cutFront.constant.toFixed(3)}|${cutAbove.constant.toFixed(3)}|${themeK.toFixed(3)}`;
    if (key !== shadowKey) { shadowKey = key; renderer.shadowMap.needsUpdate = true; }

    // ---- cursor
    if (!isTouch) {
      const ck = smoothK(22, dt);
      cur.x = lerp(cur.x, pointer.x, ck); cur.y = lerp(cur.y, pointer.y, ck);
      css(cRing, 'transform', `translate3d(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px, 0)`);
      css(cDot, 'transform', `translate3d(${pointer.x}px, ${pointer.y}px, 0)`);
      css(cLabel, 'transform', `translate3d(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px, 0)`);
      const dragging = !!(drag && drag.moved);
      const inspecting = !hoverLink && !dragging && want >= 0 && peek.force < 0;
      cls(document.body, 'cur-link', hoverLink);
      cls(document.body, 'cur-inspect', inspecting);
      cls(document.body, 'cur-drag', dragging);
      const lbl = dragging ? 'Rotate' : inspecting ? 'Click to enter' : hotState.item ? hotState.item.label : '';
      cls(document.body, 'cur-hot', !!hotState.item && !hoverLink);
      if (cLabel.textContent !== lbl) cLabel.textContent = lbl;
    }

    // ---- animate water, petals, theme, lantern flicker
    water.material.uniforms.uTime.value = t;
    boats.forEach((b, i) => { const u = b.userData, a = u.a + Math.sin(t * 0.02 + i) * 0.03; b.position.set(Math.cos(a) * u.r, 0.05 + Math.sin(t * 1.1 + i) * 0.04, Math.sin(a) * u.r); b.rotation.z = Math.sin(t * 0.9 + i * 2) * 0.03; });
    bgTime.forEach((u) => (u.value = t));
    petalLayers.forEach((m) => (m.uniforms.uTime.value = t));
    finalPass.uniforms.uTime.value = t;
    if (themeK !== themeTarget) {
      themeK = clamp(themeK + Math.sign(themeTarget - themeK) * dt / (reduced ? 0.05 : 1.6), 0, 1);
      const e = themeK * themeK * (3 - 2 * themeK);
      applyTheme(e);
      scene.environment = e > 0.5 ? envMaps.night : envMaps.day;
    }
    {
      const rk = clamp(tl.room * 1.2, 0, 1);
      roomDim = lerp(roomDim, rk, smoothK(6, dt));
      warmLights.forEach((l) => (l.intensity = (l.userData.base || 0) * (1 - 0.92 * roomDim)));
      lanternLights.forEach((l) => (l.intensity = (l.userData.base || 0) * (1 - 0.8 * roomDim)));
      floods.forEach((f) => (f.intensity = (f.userData.cur || 0) * (1 - 0.9 * roomDim)));
      renderer.toneMappingExposure = themeLook.exposure * (1 - 0.18 * roomDim);
      bloom.strength = themeLook.bloom * (1 - 0.6 * roomDim);
    }
    warmU.value = warmBase * (1 + Math.sin(t * 2.1) * 0.03 + Math.sin(t * 5.3) * 0.02);

    if (gtao) gtao.enabled = !intro.on && perf.level < 2; // no AO while flying through the clouds
    composer.render(dt);

    if (!started) { started = true; begin(); }
    requestAnimationFrame(tick);
  }

  // Hand-over from the loader: wait for the greeting and the avatar, compile every shader while the
  // loader still covers the screen (so nothing stutters later), then fade the loader and fly in.
  async function begin() {
    setProgress(0.95);
    ld.text.textContent = 'Almost there';
    await Promise.all([window.__hello || Promise.resolve(), Promise.race([avatarReady, new Promise((r) => setTimeout(r, 4000))])]);
    try {
      rooms.forEach((r) => { r.group.visible = true; r.update(0, 0.016); });
      clouds.group.visible = true;
      renderer.compile(scene, camera);
      rooms.forEach((r) => (r.group.visible = false));
    } catch (e) { console.warn(e); }
    setProgress(1);
    await new Promise((r) => setTimeout(r, 120));
    ld.el.classList.add('done');
    intro.t0 = performance.now(); intro.on = true;
    clock.getDelta();
  }
  tick();

  // Hooks for automated checks
  window.__hero = {
    theme: (v, instant) => { setThemeTarget(v); if (instant) { themeK = v; applyTheme(v); scene.environment = v ? envMaps.night : envMaps.day; } },
    scrollTo: (p, instant) => { scroll.target = p; if (instant) { scroll.cur = p; scroll.vel = 0; } },
    go: (d) => go(d),
    skipIntro: () => { intro.t0 = -1e9; },
    introAt: (k) => { intro.on = true; inputLocked = true; intro.t0 = performance.now() - k * intro.dur * 1000; intro.freeze = k < 1 ? k : undefined; },
    peek: (i) => { peek.force = i; },
    ink: () => hillMats.map((m) => m.uniforms.map.value.image.toDataURL('image/png')),
    inspect: (x, y) => { pointer.x = x; pointer.y = y; pointer.in = true; pointer.nx = 0; pointer.ny = 0; },
    state: () => ({ cur: scroll.cur, target: scroll.target, flight: !!flight, intro: intro.on, perf: perf.level, avatar: !!rooms.attachAvatar }),
  };
})().catch((err) => {
  console.error(err);
  const t = document.getElementById('ldText');
  if (t) t.textContent = 'Could not start 3D — try a modern browser';
});
