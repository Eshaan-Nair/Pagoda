/*
  Procedural octagonal pavilion-tower (our own model — no external assets).
  Inspired by Qing-style octagonal towers: stone plinth with four stairs, tall red colonnade,
  painted (caihua) beams, dense bracket sets, four octagonal roofs and a ringed finial.

  Usage: const p = buildPagoda(THREE, mergeGeometries, { lineMat, linesLayer, maxAniso });
  Returns { group, pickables, height, feature(y), warm, lanterns }
*/
window.buildPagoda = function buildPagoda(THREE, mergeGeometries, opts) {
  const { lineMat, linesLayer = 1, maxAniso = 8, drums = 6, lite = false, lines = true } = opts;
  const lerp = THREE.MathUtils.lerp;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const HALF = Math.PI / 8;

  // ------------------------------------------------------------------
  // Texture helpers
  // ------------------------------------------------------------------
  function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  function valueNoise(w, h, cx, cy, seed) {
    const r = rng(seed), g = new Float32Array(cx * cy);
    for (let i = 0; i < g.length; i++) g[i] = r();
    const out = new Float32Array(w * h), sm = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cy, y0 = Math.floor(fy), ty = sm(fy - y0), y1 = (y0 + 1) % cy;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cx, x0 = Math.floor(fx), tx = sm(fx - x0), x1 = (x0 + 1) % cx;
        out[y * w + x] = lerp(lerp(g[y0 * cx + x0], g[y0 * cx + x1], tx), lerp(g[y1 * cx + x0], g[y1 * cx + x1], tx), ty);
      }
    }
    return out;
  }
  function fbm(w, h, cx, cy, oct, seed) {
    const out = new Float32Array(w * h); let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++) {
      const n = valueNoise(w, h, cx << o, cy << o, seed + o * 101);
      for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
      tot += amp; amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  }
  function finish(c, srgb) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    return t;
  }
  function tex(w, h, fill, srgb) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const [r, g, b] = fill(i);
      img.data[i * 4] = r * 255; img.data[i * 4 + 1] = g * 255; img.data[i * 4 + 2] = b * 255; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return finish(c, srgb);
  }
  function normalTex(H, w, h, k) {
    return tex(w, h, (i) => {
      const x = i % w, y = (i / w) | 0;
      const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)];
      const u = H[((y - 1 + h) % h) * w + x], d = H[((y + 1) % h) * w + x];
      const nx = (l - r) * k, ny = (d - u) * k, L = Math.hypot(nx, ny, 1);
      return [nx / L * 0.5 + 0.5, ny / L * 0.5 + 0.5, 1 / L * 0.5 + 0.5];
    }, false);
  }
  function canvas2d(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
  const gray = (v) => [v, v, v];

  // Glazed roof tiles — amber/brown with alternating barrel and pan tiles
  function tileMaps() {
    const W = 512, Hh = 512, cols = 8, rows = 4;
    const n1 = fbm(W, Hh, 8, 8, 4, 11), r = rng(7);
    const tint = Array.from({ length: cols * rows }, () => 0.85 + r() * 0.3);
    const H = new Float32Array(W * Hh), C = [], R = new Float32Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, col = Math.floor(x / (W / cols)), fx = (x % (W / cols)) / (W / cols);
      const row = Math.floor(y / (Hh / rows)), fy = (y % (Hh / rows)) / (Hh / rows);
      const cover = col % 2 === 0, s = Math.sin(Math.PI * fx);
      H[i] = (cover ? 0.45 + 0.55 * Math.sqrt(Math.max(0, s)) : 0.12 + 0.14 * (1 - s)) + 0.18 * fy + (n1[i] - 0.5) * 0.06;
      const t = tint[row * cols + col] * (cover ? 1 : 0.62) * (0.85 + 0.3 * n1[i]) * (1 - fy * 0.18);
      C.push([0.12 * t, 0.34 * t, 0.26 * t]);
      R[i] = clamp01((cover ? 0.26 : 0.46) + (n1[i] - 0.5) * 0.2);
    }
    return { map: tex(W, Hh, (i) => C[i], true), normalMap: normalTex(H, W, Hh, 9), roughnessMap: tex(W, Hh, (i) => gray(R[i]), false) };
  }
  // Lacquered timber
  function lacquerMaps(rgb, seed) {
    const W = 256, Hh = 512;
    const grain = fbm(W, Hh, 24, 2, 4, seed), wear = fbm(W, Hh, 6, 10, 4, seed + 16), sp = fbm(W, Hh, 32, 32, 2, seed + 22);
    const H = new Float32Array(W * Hh), C = [], R = new Float32Array(W * Hh);
    for (let i = 0; i < W * Hh; i++) {
      const g = grain[i], w = clamp01((wear[i] - 0.62) * 4), k = 0.84 + g * 0.28;
      H[i] = g * 0.6 + sp[i] * 0.15;
      C.push([lerp(rgb[0] * k, 0.18, w), lerp(rgb[1] * k, 0.1, w), lerp(rgb[2] * k, 0.07, w)]);
      R[i] = clamp01(0.32 + w * 0.35 + (sp[i] - 0.5) * 0.15);
    }
    return { map: tex(W, Hh, (i) => C[i], true), normalMap: normalTex(H, W, Hh, 2.5), roughnessMap: tex(W, Hh, (i) => gray(R[i]), false) };
  }
  // Pale marble blocks
  function stoneMaps(base, seed) {
    const W = 512, Hh = 256, n = fbm(W, Hh, 16, 8, 5, seed), stain = fbm(W, Hh, 20, 2, 3, seed + 6);
    const H = new Float32Array(W * Hh), C = [], R = new Float32Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, row = Math.floor(y / (Hh / 2)), off = row ? W / 4 : 0;
      const bx = (x + off) % (W / 2), by = y % (Hh / 2), edge = Math.min(bx, W / 2 - bx, by, Hh / 2 - by);
      const mortar = edge < 2.5 ? 1 : 0;
      H[i] = mortar ? 0 : 0.6 * clamp01(edge / 8) + n[i] * 0.4;
      const s = clamp01((stain[i] - 0.42) * 1.6) * (y / Hh);
      const v = (base + n[i] * 0.12) * (1 - s * 0.35) * (mortar ? 0.62 : 1);
      C.push([v, v * 0.97, v * 0.9]);
      R[i] = clamp01(0.5 + n[i] * 0.3 - s * 0.2 + mortar * 0.2);
    }
    return { map: tex(W, Hh, (i) => C[i], true), normalMap: normalTex(H, W, Hh, 5), roughnessMap: tex(W, Hh, (i) => gray(R[i]), false) };
  }
  // Painted beam band (hexi / xuanzi style caihua): teal + blue + gold with a central panel
  function paintedBeam() {
    const c = canvas2d(1024, 160, (g, W, H) => {
      g.fillStyle = '#1f5a46'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#2b2f6b'; g.fillRect(0, 14, W, 22); g.fillRect(0, H - 36, W, 22);
      g.fillStyle = '#d0a548'; g.fillRect(0, 0, W, 7); g.fillRect(0, H - 7, W, 7); g.fillRect(0, 36, W, 3); g.fillRect(0, H - 39, W, 3);
      // central panel (fangxin)
      const x0 = W * 0.3, x1 = W * 0.7, ym = H / 2, hh = H * 0.28;
      g.beginPath(); g.moveTo(x0, ym); g.lineTo(x0 + 34, ym - hh); g.lineTo(x1 - 34, ym - hh); g.lineTo(x1, ym); g.lineTo(x1 - 34, ym + hh); g.lineTo(x0 + 34, ym + hh); g.closePath();
      g.fillStyle = '#2b2f6b'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#d6ad52'; g.stroke();
      g.strokeStyle = '#e1bd66'; g.lineWidth = 3; g.beginPath();
      for (let x = x0 + 50; x < x1 - 50; x += 2) { const y = ym + Math.sin((x - x0) * 0.05) * hh * 0.45; x === x0 + 50 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke();
      // chevrons
      g.strokeStyle = '#d0a548'; g.lineWidth = 4;
      for (const [a, b] of [[W * 0.22, W * 0.3], [W * 0.7, W * 0.78]]) { g.beginPath(); g.moveTo(a, 40); g.lineTo(b, ym); g.lineTo(a, H - 40); g.stroke(); }
      // swirl rosettes
      for (const cx of [W * 0.1, W * 0.9]) {
        const rings = [['#f3e8dc', 42], ['#2f7a55', 34], ['#2b2f6b', 26], ['#f3e8dc', 18], ['#d4546f', 10]];
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2; g.fillStyle = k % 2 ? '#2f7a55' : '#e58aa0';
          g.beginPath(); g.ellipse(cx + Math.cos(a) * 46, ym + Math.sin(a) * 30, 16, 10, a, 0, Math.PI * 2); g.fill();
        }
        for (const [col, r] of rings) { g.fillStyle = col; g.beginPath(); g.arc(cx, ym, r, 0, Math.PI * 2); g.fill(); }
        g.strokeStyle = '#d0a548'; g.lineWidth = 2; g.beginPath(); g.arc(cx, ym, 42, 0, Math.PI * 2); g.stroke();
      }
    });
    return finish(c, true);
  }
  // Ornate door leaf: red frame, glowing lattice, carved lower panel
  function doorMaps() {
    const draw = (glow) => canvas2d(256, 512, (g, W, H) => {
      g.fillStyle = glow ? '#000' : '#7c1b14'; g.fillRect(0, 0, W, H);
      const lx = 26, ly = 30, lw = W - 52, lh = H * 0.5;
      if (glow) {
        g.fillStyle = '#ffb066'; g.fillRect(lx, ly, lw, lh);
        g.fillStyle = '#000';
      } else {
        g.fillStyle = '#e9d2a6'; g.fillRect(lx, ly, lw, lh);
        g.fillStyle = '#8a2117';
      }
      // lattice pattern (diagonal "flower" grid)
      for (let i = -lh; i < lw + lh; i += 22) {
        g.save(); g.beginPath(); g.rect(lx, ly, lw, lh); g.clip();
        g.fillRect(lx + i, ly - 4, 5, lh + 8);
        g.translate(lx + i, ly); g.rotate(0.55); g.fillRect(0, -lh, 4, lh * 3); g.restore();
        g.save(); g.beginPath(); g.rect(lx, ly, lw, lh); g.clip(); g.translate(lx + i, ly); g.rotate(-0.55); g.fillRect(0, -lh, 4, lh * 3); g.restore();
      }
      if (!glow) {
        g.strokeStyle = '#d0a548'; g.lineWidth = 4; g.strokeRect(lx - 6, ly - 6, lw + 12, lh + 12);
        g.fillStyle = '#d0a548'; g.fillRect(lx - 6, ly + lh + 18, lw + 12, 8);
        g.fillStyle = '#6a160f'; g.fillRect(lx, ly + lh + 44, lw, H * 0.3);
        g.strokeRect(lx + 10, ly + lh + 54, lw - 20, H * 0.3 - 20);
        g.beginPath(); g.ellipse(W / 2, ly + lh + 44 + H * 0.15, lw * 0.25, H * 0.07, 0, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#4a0f0a'; g.fillRect(W - 6, 0, 6, H);
      }
    });
    return { map: finish(draw(false), true), emissiveMap: finish(draw(true), true) };
  }
  // Framed window panel for upper drums: teal wall, gold frame, red border, glowing lattice
  function windowMaps() {
    const draw = (glow) => canvas2d(512, 256, (g, W, H) => {
      g.fillStyle = glow ? '#000' : '#1f5a46'; g.fillRect(0, 0, W, H);
      if (!glow) {
        g.fillStyle = '#2b2f6b'; g.fillRect(0, 0, W, 18); g.fillRect(0, H - 18, W, 18);
        g.fillStyle = '#d0a548'; g.fillRect(0, 18, W, 3); g.fillRect(0, H - 21, W, 3);
        for (const x of [40, W - 70]) { g.fillStyle = '#2f7a55'; g.fillRect(x, 40, 30, H - 80); g.strokeStyle = '#d0a548'; g.lineWidth = 2; g.strokeRect(x, 40, 30, H - 80); }
      }
      const fx = W * 0.3, fy = H * 0.2, fw = W * 0.4, fh = H * 0.6;
      if (!glow) {
        g.fillStyle = '#d0a548'; g.fillRect(fx - 12, fy - 12, fw + 24, fh + 24);
        g.fillStyle = '#8a2117'; g.fillRect(fx - 6, fy - 6, fw + 12, fh + 12);
        g.fillStyle = '#e9d2a6'; g.fillRect(fx, fy, fw, fh);
      } else { g.fillStyle = '#ffac5e'; g.fillRect(fx, fy, fw, fh); }
      g.fillStyle = glow ? '#000' : '#8a2117';
      for (let x = fx; x <= fx + fw; x += fw / 6) g.fillRect(x - 2, fy, 4, fh);
      for (let y = fy; y <= fy + fh; y += fh / 5) g.fillRect(fx, y - 2, fw, 4);
    });
    return { map: finish(draw(false), true), emissiveMap: finish(draw(true), true) };
  }

  // textures + materials are built once and shared by every tower
  if (!buildPagoda._shared) {
  const TILE = tileMaps();
  const RED = lacquerMaps([0.52, 0.07, 0.05], 31), REDD = lacquerMaps([0.26, 0.04, 0.035], 41);
  const STONE = stoneMaps(0.74, 61), STONE_D = stoneMaps(0.5, 63);
  const PAINT = paintedBeam(), DOOR = doorMaps(), WIN = windowMaps();

  // ------------------------------------------------------------------
  // Materials — fallen petals settle on upward-facing surfaces
  // ------------------------------------------------------------------
  const warm = { value: 1 };
  function withSnow(mat, lo, hi, amount = 1) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSnowLo = { value: lo }; sh.uniforms.uSnowHi = { value: hi }; sh.uniforms.uSnowAmt = { value: amount };
      sh.uniforms.uWarm = warm;
      sh.vertexShader = 'varying vec3 vSnowP;\nvarying vec3 vSnowN;\n' + sh.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vSnowP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vSnowN = normalize(mat3(modelMatrix) * objectNormal);`);
      sh.fragmentShader = `
        varying vec3 vSnowP; varying vec3 vSnowN;
        uniform float uSnowLo, uSnowHi, uSnowAmt, uWarm;
        float sHash(vec3 p){ return fract(sin(dot(p, vec3(17.1, 113.7, 61.3))) * 43758.5453); }
        float sNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(sHash(i), sHash(i+vec3(1,0,0)), f.x), mix(sHash(i+vec3(0,1,0)), sHash(i+vec3(1,1,0)), f.x), f.y),
                     mix(mix(sHash(i+vec3(0,0,1)), sHash(i+vec3(1,0,1)), f.x), mix(sHash(i+vec3(0,1,1)), sHash(i+vec3(1,1,1)), f.x), f.y), f.z); }
      ` + sh.fragmentShader
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          `)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= uWarm;');
    };
    return mat;
  }
  const S = (m, lo = 2, hi = 3, a = 0) => withSnow(m, lo, hi, a);
  const M = {
    red: S(new THREE.MeshPhysicalMaterial({ ...RED, clearcoat: 0.55, clearcoatRoughness: 0.28, envMapIntensity: 0.7 }), 0.85, 1.05, 0.5),
    redDark: S(new THREE.MeshPhysicalMaterial({ ...REDD, clearcoat: 0.4, clearcoatRoughness: 0.35, envMapIntensity: 0.6 }), 0.8, 1.0, 0.6),
    gold: S(new THREE.MeshStandardMaterial({ color: 0xcf9a45, metalness: 0.8, roughness: 0.34, envMapIntensity: 1.0 })),
    stone: S(new THREE.MeshStandardMaterial({ ...STONE, envMapIntensity: 0.6 }), 0.7, 1.0, 0.9),
    stoneDark: S(new THREE.MeshStandardMaterial({ ...STONE_D, envMapIntensity: 0.5 }), 0.8, 1.05, 0.6),
    paint: S(new THREE.MeshStandardMaterial({ map: PAINT, roughness: 0.55, envMapIntensity: 0.5 })),
    teal: S(new THREE.MeshStandardMaterial({ color: 0x2f7a55, roughness: 0.5, envMapIntensity: 0.6 }), 0.85, 1.05, 0.4),
    blue: S(new THREE.MeshStandardMaterial({ color: 0x2b2f6b, roughness: 0.5, envMapIntensity: 0.6 }), 0.85, 1.05, 0.4),
    door: S(new THREE.MeshStandardMaterial({ ...DOOR, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5, envMapIntensity: 0.5 })),
    win: S(new THREE.MeshStandardMaterial({ ...WIN, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.5, envMapIntensity: 0.5 })),
    tile: S(new THREE.MeshStandardMaterial({ ...TILE, envMapIntensity: 1.0 }), 0.35, 0.8, 0.4),
    under: new THREE.MeshStandardMaterial({ color: 0x1d4436, roughness: 0.7, side: THREE.BackSide }),
    ridge: S(new THREE.MeshStandardMaterial({ color: 0xc9962e, roughness: 0.3, metalness: 0.25, envMapIntensity: 1.0 }), 0.65, 1.0, 0.6),
    lantern: new THREE.MeshStandardMaterial({ color: 0x7a1a12, emissive: 0xff4a1a, emissiveIntensity: 2.6, roughness: 0.6 }),
  };
  buildPagoda._shared = { M, warm };
  }
  const { M, warm } = buildPagoda._shared;

  // ------------------------------------------------------------------
  // Geometry helpers
  // ------------------------------------------------------------------
  const group = new THREE.Group();
  const pickables = [];
  const bucket = {};
  const extraLines = [], extraLinesFaint = [];
  const put = (k, g) => (bucket[k] ||= []).push(g);
  const apo = (R) => R * Math.cos(HALF);
  const side = (R) => 2 * R * Math.sin(HALF);
  const vtx = (R, j) => { const a = j * Math.PI / 4 + HALF; return [Math.sin(a) * R, Math.cos(a) * R]; };
  const faceAng = (i) => i * Math.PI / 4;

  function boxG(w, h, d, x, y, z, cu = 1, cv = 1) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / cu, uv.getY(k) * dims[f][1] / cv); }
    g.translate(x, y + h / 2, z);
    return g;
  }
  function cylG(r, h, x, y, z, seg = 16, r2 = r) {
    const g = new THREE.CylinderGeometry(r, r2, h, seg), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.8, uv.getY(i) * h * 0.5);
    g.translate(x, y + h / 2, z);
    return g;
  }
  // Octagonal prism (vertices on the same angles as vtx())
  function octG(R, h, y, cu = 2, cv = 0.8, R2 = R, open = false) {
    const g = new THREE.CylinderGeometry(R2, R, h, 8, 1, open, HALF), uv = g.attributes.uv;
    const circ = side(R) * 8;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ / cu, uv.getY(i) * h / cv);
    g.translate(0, y + h / 2, 0);
    return g;
  }
  // One box per octagon face, sitting on the face plane at radius R (face-local: x along side, z outward)
  function perFace(fn, faces = [0, 1, 2, 3, 4, 5, 6, 7]) {
    for (const i of faces) {
      const a = faceAng(i);
      for (const [key, g] of fn(i)) { g.rotateY(a); put(key, g); }
    }
  }
  function band(R, h, y, depth, key, cu, cv, scaleW = 1) {
    perFace(() => [[key, boxG(side(R) * scaleW, h, depth, 0, y, apo(R), cu || side(R) * scaleW, cv || h)]]);
  }
  function railing(R, y, h, key, gapFaces = [], gap = 0) {
    perFace((i) => {
      const out = [], L = side(R), z = apo(R), n = Math.round(L / 0.36), hasGap = gapFaces.includes(i);
      for (let k = 0; k <= n; k++) {
        const x = -L / 2 + (k * L) / n;
        if (hasGap && Math.abs(x) < gap / 2) continue;
        out.push([key, boxG(k === 0 || k === n ? 0.11 : 0.06, h + (k === 0 || k === n ? 0.08 : 0), k === 0 || k === n ? 0.11 : 0.06, x, y, z)]);
      }
      const segs = hasGap ? [[-L / 2, -gap / 2], [gap / 2, L / 2]] : [[-L / 2, L / 2]];
      for (const [a, b] of segs) for (const [ry, th] of [[y + h - 0.06, 0.08], [y + 0.08, 0.05]]) out.push([key, boxG(b - a, th, 0.1, (a + b) / 2, ry, z)]);
      return out;
    });
  }
  function brackets(R, y, perSide, scale = 1) {
    perFace(() => {
      const out = [], L = side(R), z = apo(R), s = scale;
      for (let k = 0; k < perSide; k++) {
        const x = -L / 2 + ((k + 0.5) * L) / perSide;
        out.push(['teal', boxG(0.2 * s, 0.14 * s, 0.34 * s, x, y, z)]);
        out.push(['blue', boxG(0.24 * s, 0.13 * s, 0.56 * s, x, y + 0.14 * s, z + 0.08 * s)]);
        out.push(['teal', boxG(0.5 * s, 0.1 * s, 0.16 * s, x, y + 0.27 * s, z + 0.18 * s)]);
        out.push(['gold', boxG(0.14 * s, 0.07 * s, 0.14 * s, x, y + 0.37 * s, z + 0.26 * s)]);
      }
      out.push(['paint', boxG(L, 0.1 * s, 0.12, 0, y + 0.37 * s, z + 0.32 * s, L, 0.1)]);
      return out;
    });
  }
  function columnsRing(R, y, h, r, mid = false) {
    for (let j = 0; j < 8; j++) {
      const [x, z] = vtx(R, j);
      put('red', cylG(r, h, x, y, z));
      put('stoneDark', cylG(r * 1.45, 0.18, x, y, z, 16, r * 1.6));
      put('gold', cylG(r * 1.15, 0.08, x, y + h - 0.32, z));
      if (mid) {
        const a = faceAng(j);
        put('red', cylG(r, h, Math.sin(a) * apo(R), y, Math.cos(a) * apo(R)));
        put('stoneDark', cylG(r * 1.45, 0.18, Math.sin(a) * apo(R), y, Math.cos(a) * apo(R), 16, r * 1.6));
      }
    }
  }

  // Octagonal roof with curved eaves and upswept corners
  function roof({ R, Rtop, h, y, tEnd = 0.48, curl = 0.75 }) {
    const segS = lite ? 12 : 64, P = segS * 8, segT = 18, grid = [], pos = [], uvs = [], idx = [], cum = [0];
    const slope = (R - Rtop) / 1.3;
    const ring = (t) => {
      const r = lerp(R, Rtop, t), yy = h * Math.pow(t, 1.6), pts = [];
      for (let k = 0; k <= P; k++) {
        const s = Math.min(7, Math.floor(k / segS)), u = (k - s * segS) / segS;
        const A = vtx(r, s - 1), B = vtx(r, s);
        const px = lerp(A[0], B[0], u), pz = lerp(A[1], B[1], u);
        const c = Math.pow(Math.abs(2 * u - 1), 4), fall = Math.pow(1 - t, 2.4);
        const flare = 1 + 0.07 * c * fall;
        pts.push(new THREE.Vector3(px * flare, y + yy + curl * c * fall, pz * flare));
      }
      return pts;
    };
    for (let i = 0; i <= segT; i++) {
      const t = (tEnd * i) / segT, pts = ring(t);
      if (i === 0) for (let k = 1; k <= P; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
      grid.push(pts);
      pts.forEach((p, k) => {
        const u = cum[k] / 2.2;
        // real barrel-and-pan tile relief (matches the 8-column tile texture)
        const ph = (u * 4) % 1;
        const rel = lite ? 0 : (ph < 0.5 ? Math.sqrt(Math.sin(ph * 2 * Math.PI)) : -0.3 * Math.sin((ph - 0.5) * 2 * Math.PI)) * 0.05 * (1 - t * 0.4);
        pos.push(p.x, p.y + rel, p.z); uvs.push(u, t * slope);
      });
    }
    for (let i = 0; i < segT; i++) for (let k = 0; k < P; k++) {
      const a = i * (P + 1) + k, b = a + 1, c = a + P + 1, dd = c + 1;
      idx.push(a, b, c, b, dd, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx); g.computeVertexNormals();
    put('tile', g); put('under', g);

    // hip ridges, upturned ridge ends, beast ornaments
    const tubes = [];
    for (let s = 0; s < 8; s++) {
      const k = s * segS;
      tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(grid.map((r) => r[k].clone().add(new THREE.Vector3(0, 0.07, 0)))), 24, 0.1, 8, false));
      const tip = grid[0][k], dir = new THREE.Vector3(tip.x, 0, tip.z).normalize();
      const curve = new THREE.CatmullRomCurve3([
        tip.clone().add(new THREE.Vector3(0, 0.07, 0)),
        tip.clone().add(dir.clone().multiplyScalar(0.28)).add(new THREE.Vector3(0, 0.22, 0)),
        tip.clone().add(dir.clone().multiplyScalar(0.36)).add(new THREE.Vector3(0, 0.52, 0)),
        tip.clone().add(dir.clone().multiplyScalar(0.22)).add(new THREE.Vector3(0, 0.66, 0)),
      ]);
      tubes.push(new THREE.TubeGeometry(curve, 10, 0.075, 8, false));
      for (const ti of [3, 5, 7]) {
        const p = grid[Math.min(ti, segT)][k];
        const b = new THREE.ConeGeometry(0.075, 0.24, 6); b.translate(p.x, p.y + 0.24, p.z); put('gold', b);
      }
      const bell = new THREE.SphereGeometry(0.07, 8, 6); bell.translate(tip.x * 0.99, tip.y - 0.24, tip.z * 0.99); put('gold', bell);
    }
    put('ridge', mergeGeometries(tubes));
    put('redDark', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(grid[0], true), P, 0.075, 8, true));
    if (!lite) {
      for (let s8 = 0; s8 < 8; s8++) {
        const L = side(R), n = Math.max(6, Math.round(L / 0.3));
        for (let j = 1; j < n; j++) {
          const u = j / n;
          if (Math.abs(2 * u - 1) > 0.78) continue;
          const p = grid[0][s8 * segS + Math.round(u * segS)];
          const dir = new THREE.Vector3(p.x, 0, p.z).normalize();
          const raf = new THREE.CylinderGeometry(0.045, 0.045, 0.75, 6);
          raf.rotateX(Math.PI / 2); raf.rotateY(Math.atan2(dir.x, dir.z));
          raf.translate(p.x - dir.x * 0.42, p.y - 0.12, p.z - dir.z * 0.42);
          put('teal', raf);
        }
      }
    }

    // clean linework for the x-ray
    [0, Math.round(segT * 0.35), Math.round(segT * 0.7), segT].forEach((i, n) => {
      for (let k = 0; k < P; k++) (n === 0 || n === 3 ? extraLines : extraLinesFaint).push(grid[i][k], grid[i][k + 1]);
    });
    for (let k = 0; k < P; k += 2) for (let i = 0; i < segT; i++) (k % segS === 0 ? extraLines : extraLinesFaint).push(grid[i][k], grid[i + 1][k]);
    return { top: y + h * Math.pow(tEnd, 1.6), grid };
  }

  const lanterns = [];
  function lantern(x, y, z) {
    const body = new THREE.SphereGeometry(0.24, 16, 12); body.scale(1, 1.25, 1); body.translate(x, y, z); put('lantern', body);
    for (const dy of [0.31, -0.31]) put('gold', cylG(0.11, 0.06, x, y + dy - 0.03, z, 12));
    put('ridge', cylG(0.01, 0.5, x, y + 0.34, z, 4));
    lanterns.push(new THREE.Vector3(x, y, z));
  }

  // ------------------------------------------------------------------
  // Assemble
  // ------------------------------------------------------------------
  const STAIR_FACES = [0, 2, 4, 6];
  // Plinth: dark footing in the water, pale marble platform, four stairs
  put('stoneDark', octG(9.3, 1.45, -1.25));
  put('stone', octG(8.3, 0.85, 0.2));
  put('stone', octG(8.5, 0.12, 1.05, 2, 0.8));
  const PL = 1.17;
  perFace(() => {
    const out = [], steps = 6, sh = (PL - 0.2) / steps, z0 = apo(8.3);
    for (let k = 0; k < steps; k++) out.push(['stone', boxG(2.8, PL - k * sh, 0.42, 0, 0.2 - 0.01, z0 + 0.21 + k * 0.42, 2, 0.8)]);
    for (const sx of [-1, 1]) out.push(['stoneDark', boxG(0.4, PL + 0.25, steps * 0.42, sx * 1.6, 0.2, z0 + steps * 0.21, 2, 0.8)]);
    return out;
  }, lite ? [0] : STAIR_FACES);
  if (!lite) railing(8.3, PL, 0.5, 'stone', STAIR_FACES, 3.6);

  // Ground hall: tall colonnade + doors on every face
  const G0 = PL, GH = 3.1;
  put('stone', octG(6.5, 0.12, G0, 2, 0.8));
  columnsRing(6.0, G0 + 0.12, GH, 0.2, !lite);
  perFace(() => {
    const L = side(5.55), z = apo(5.55), out = [];
    out.push(['door', boxG(L, GH - 0.55, 0.14, 0, G0 + 0.12, z, L / 2, GH - 0.55)]);
    out.push(['red', boxG(L, 0.22, 0.2, 0, G0 + GH - 0.5, z, 2, 0.5)]);
    return out;
  });
  const floors = [{ y: G0 + 0.12 + (GH - 0.55) / 2, R: apo(5.55), base: G0 + 0.12, h: GH - 0.5 }];
  band(6.08, 0.62, G0 + GH - 0.5, 0.26, 'paint');
  put('gold', octG(6.12, 0.05, G0 + GH - 0.52, 2, 0.8, 6.12, true)); // open rings, so the dollhouse cut can see in
  put('gold', octG(6.12, 0.05, G0 + GH + 0.1, 2, 0.8, 6.12, true));
  const B1 = G0 + GH + 0.12;
  brackets(6.15, B1, lite ? 5 : 9, 1.1);
  put('redDark', octG(6.7, 0.1, B1 + 0.5));
  const r1 = roof({ R: 9.1, Rtop: 6.5, h: 3.4, y: B1 + 0.55, tEnd: 0.48, curl: 0.85 });
  for (const j of [0, 2, 4, 6]) { const [x, z] = vtx(8.2, j); lantern(x, B1 + 0.05, z); }

  // Upper drums: each one narrower, alternating balcony levels, last one is the crown pavilion
  const zones = [[PL, 'Marble plinth'], [B1, 'Ground colonnade'], [r1.top, 'First eave']];
  const N = Math.max(2, drums);
  let prevTop = r1.top, lastRoof = r1, hallNo = 2;
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1), crown = i === N - 1, balcony = i % 2 === 0 && !crown;
    const R = lerp(5.0, 2.75, f), H = lerp(1.9, 1.3, f);
    const base = prevTop - 0.1;
    if (balcony) {
      put('redDark', octG(R + 1.95, 0.3, base));
      band(R + 1.96, 0.28, base + 0.01, 0.06, 'paint');
      railing(R + 1.75, base + 0.3, 0.6, 'red');
    } else {
      put('redDark', octG(R + 0.45, 0.2, base));
      band(R + 0.46, 0.18, base + 0.01, 0.06, 'paint');
    }
    const D = base + (balcony ? 0.3 : 0.2);
    const Rw = R - 0.05;
    perFace(() => [['win', boxG(side(Rw), H - 0.42, 0.16, 0, D, apo(Rw), side(Rw), H - 0.42)]]);
    floors.push({ y: D + (H - 0.42) / 2, R: apo(Rw), base: D, h: H - 0.42 });
    columnsRing(R + 0.05, D, H, lerp(0.15, 0.11, f));
    band(R + 0.12, 0.44, D + H - 0.42, 0.22, 'paint');
    const B = D + H + 0.02;
    brackets(R + 0.15, B, lite ? Math.max(3, Math.round(R * 0.8)) : Math.round(R * 1.4), lerp(0.95, 0.75, f));
    if (!crown) put('redDark', octG(R + 0.6, 0.1, B + 0.4));
    zones.push([B + 0.3, crown ? 'Crown pavilion' : balcony ? `Balcony gallery ${hallNo}` : `Upper hall ${hallNo}`]);
    lastRoof = roof(crown
      ? { R: R * 1.68, Rtop: 0.32, h: 2.7, y: B + 0.32, tEnd: 1, curl: 0.6 }
      : { R: R * 1.52, Rtop: R * 1.06, h: lerp(2.9, 2.2, f), y: B + 0.44, tEnd: 0.46, curl: lerp(0.75, 0.6, f) });
    zones.push([lastRoof.top, crown ? 'Crown roof' : `Eave ${hallNo}`]);
    prevTop = lastRoof.top; hallNo++;
  }

  // Ringed finial
  let fy = lastRoof.top - 0.1;
  const fin = (key, g, h) => { put(key, g); fy += h; };
  fin('gold', cylG(0.5, 0.26, 0, fy, 0, 24, 0.42), 0.26);
  fin('redDark', cylG(0.3, 0.32, 0, fy, 0, 16), 0.32);
  for (let k = 0; k < 7; k++) {
    const r = lerp(0.46, 0.22, k / 6);
    put('gold', cylG(r, 0.07, 0, fy, 0, 24)); fy += 0.07;
    put('redDark', cylG(0.14, 0.11, 0, fy, 0, 12)); fy += 0.11;
  }
  const s1 = new THREE.SphereGeometry(0.26, 20, 14); s1.translate(0, fy + 0.22, 0); put('gold', s1); fy += 0.46;
  const s2 = new THREE.SphereGeometry(0.17, 16, 12); s2.translate(0, fy + 0.15, 0); put('gold', s2); fy += 0.3;
  const sp = new THREE.ConeGeometry(0.06, 0.65, 10); sp.translate(0, fy + 0.32, 0); put('gold', sp); fy += 0.65;
  const height = fy;

  // ------------------------------------------------------------------
  // Merge per material, add x-ray linework + depth pre-pass on the lines layer
  // ------------------------------------------------------------------
  const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const faintMat = (lineMat || new THREE.LineBasicMaterial()).clone(); faintMat.opacity = (lineMat ? lineMat.opacity : 1) * 0.35;
  for (const [k, geos] of Object.entries(bucket)) {
    const g = mergeGeometries(geos, false);
    const mesh = new THREE.Mesh(g, M[k]);
    mesh.castShadow = !lite && k !== 'under' && k !== 'lantern'; // distant towers sit outside the shadow map
    mesh.receiveShadow = !lite;
    group.add(mesh);
    if (k === 'under' || lite) continue;
    pickables.push(mesh);
    if (!lines) continue;
    const dm = new THREE.Mesh(g, depthMat); dm.layers.set(linesLayer); dm.renderOrder = 1; mesh.add(dm);
    if (k !== 'tile') {
      const faint = ['gold', 'stone', 'stoneDark', 'teal', 'blue', 'lantern'].includes(k);
      const L = new THREE.LineSegments(new THREE.EdgesGeometry(g, 35), faint ? faintMat : lineMat);
      L.layers.set(linesLayer); L.renderOrder = 2; mesh.add(L);
    }
  }
  if (!lite && lines) for (const [pts, mat] of [[extraLines, lineMat], [extraLinesFaint, faintMat]]) {
    const L = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat);
    L.layers.set(linesLayer); L.renderOrder = 2; group.add(L);
  }

  zones.push([99, 'Ringed finial']);
  const feature = (yy) => zones.find(([lim]) => yy < lim)[1];

  return { group, pickables, height, feature, warm, lanterns, floors };
};
