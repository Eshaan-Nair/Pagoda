/*
  Animated miniature rooms, one per floor stop of the tower (life stages, bottom to top):
    0 About · 1 Education · 2 Skills · 3 Experience · 4 Projects · 5 Vision & Contact
  Rooms are built facing +z (toward the viewer) in "room units" (radius ≈ 4.4, ceiling ≈ 2, a person ≈ 1.72)
  and scaled to fit their floor. One shared, rigged mannequin (the avatar) moves to whichever room is on show
  and is posed with two-bone IK on top of its idle / walk clips.
  Usage: const rooms = buildRooms(THREE, stops, { RoundedBoxGeometry })
         rooms[i].update(t, dt);  rooms.attachAvatar(gltf)
*/
window.buildRooms = function buildRooms(THREE, stops, opts = {}) {
  const PI = Math.PI;
  const RB = opts.RoundedBoxGeometry;
  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ======================================================================
  // Painted canvas textures
  // ======================================================================
  function tex(w, h, draw, { repeat = [1, 1], color = true } = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const woodTex = (base, dark, light) => tex(512, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const y = rnd() * h, a = 0.05 + rnd() * 0.14, amp = 2 + rnd() * 6, f = 0.004 + rnd() * 0.01, ph = rnd() * 9;
      g.strokeStyle = (rnd() > 0.35 ? dark : light); g.globalAlpha = a; g.lineWidth = 0.6 + rnd() * 2.2;
      g.beginPath();
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * f + ph) * amp);
      g.stroke();
    }
    g.globalAlpha = 1;
  });
  const planksTex = tex(512, 512, (g, w, h) => {
    const cols = ['#6e4b31', '#7a5538', '#5f412b', '#80593a', '#6a4830'];
    const pw = w / 8;
    for (let i = 0; i < 8; i++) {
      let y = -rnd() * 200;
      while (y < h) {
        const L = 140 + rnd() * 220;
        g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.fillRect(i * pw, y, pw, L);
        for (let k = 0; k < 14; k++) { g.strokeStyle = 'rgba(30,18,10,.18)'; g.lineWidth = 1; const x = i * pw + rnd() * pw; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + L); g.stroke(); }
        g.fillStyle = 'rgba(20,12,6,.55)'; g.fillRect(i * pw, y, pw, 2);
        y += L;
      }
      g.fillStyle = 'rgba(20,12,6,.6)'; g.fillRect(i * pw, 0, 2, h);
    }
  }, { repeat: [1.6, 1.6] });
  const fabricTex = (base, thread) => tex(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = thread; g.globalAlpha = 0.08 + rnd() * 0.06; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = '#000'; g.globalAlpha = 0.04 + rnd() * 0.04; g.fillRect(x, 0, 1, h); }
    g.globalAlpha = 1;
  }, { repeat: [3, 3] });
  const rugTex = (bg, band, accent) => tex(512, 512, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const ring = (r, lw, c) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(w / 2, h / 2, r, 0, PI * 2); g.stroke(); };
    ring(236, 20, band); ring(214, 4, accent); ring(196, 2, band); ring(120, 3, accent); ring(70, 14, band);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * PI * 2; g.save(); g.translate(w / 2 + Math.cos(a) * 158, h / 2 + Math.sin(a) * 158); g.rotate(a);
      g.fillStyle = accent; g.beginPath(); g.moveTo(-14, 0); g.lineTo(0, -8); g.lineTo(14, 0); g.lineTo(0, 8); g.fill(); g.restore();
    }
    const id = g.getImageData(0, 0, w, h); for (let i = 0; i < id.data.length; i += 4) { const n = (rnd() - 0.5) * 18; id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n; } g.putImageData(id, 0, 0);
  });
  const codeTex = () => tex(256, 512, (g, w, h) => {
    g.fillStyle = '#10151d'; g.fillRect(0, 0, w, h);
    const C = ['#7fb4ff', '#c792ea', '#9ece6a', '#e0af68', '#7dcfff', '#a9b1d6', '#f7768e'];
    let ind = 0;
    for (let y = 8; y < h; y += 11) {
      if (rnd() < 0.12) { ind = Math.max(0, ind + (rnd() < 0.5 ? -1 : 1)); continue; }
      let x = 10 + ind * 14; const n = 1 + Math.floor(rnd() * 5);
      for (let k = 0; k < n && x < w - 10; k++) { const L = 8 + rnd() * 40; g.fillStyle = C[Math.floor(rnd() * C.length)]; g.globalAlpha = 0.85; g.fillRect(x, y, L, 4); x += L + 5; }
    }
    g.globalAlpha = 1;
  });
  const boardTex = tex(512, 256, (g, w, h) => {
    g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2b5f8a'; g.lineWidth = 4; g.beginPath(); g.moveTo(30, 200);
    [[90, 170], [150, 182], [210, 120], [270, 132], [330, 80], [390, 60]].forEach(([x, y]) => g.lineTo(x, y)); g.stroke();
    g.strokeStyle = '#9aa2a8'; g.lineWidth = 2; g.beginPath(); g.moveTo(30, 30); g.lineTo(30, 210); g.lineTo(410, 210); g.stroke();
    ['#f6d365', '#9be3c4', '#f7a8b8', '#a8c8f7'].forEach((c, i) => { g.fillStyle = c; g.fillRect(430 + (i % 2) * 38, 30 + Math.floor(i / 2) * 44 + (i % 2) * 6, 32, 32); });
    g.fillStyle = '#c0392b'; g.font = 'bold 18px sans-serif'; g.fillText('Q3', 360, 50);
  });
  const starTex = tex(512, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 1.6); gr.addColorStop(0, '#1b2a52'); gr.addColorStop(1, '#0a1022');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const pts = []; for (let i = 0; i < 180; i++) { const x = rnd() * w, y = rnd() * h, r = rnd() * 1.6 + 0.3; g.fillStyle = `rgba(255,248,225,${0.4 + rnd() * 0.6})`; g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill(); if (r > 1.4) pts.push([x, y]); }
    g.strokeStyle = 'rgba(200,215,255,.45)'; g.lineWidth = 1; for (let i = 0; i + 1 < pts.length && i < 12; i++) { g.beginPath(); g.moveTo(...pts[i]); g.lineTo(...pts[i + 1]); g.stroke(); }
    g.strokeStyle = 'rgba(214,180,110,.6)'; g.lineWidth = 2; g.strokeRect(6, 6, w - 12, h - 12);
  });
  const artTex = (a, b, c) => tex(256, 192, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = c; g.globalAlpha = 0.85; g.beginPath(); g.arc(w * (0.3 + rnd() * 0.4), h * 0.42, 34 + rnd() * 20, 0, PI * 2); g.fill();
    g.globalAlpha = 0.5; g.fillStyle = '#1e2224'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.72 - Math.sin(x * 0.03 + rnd()) * 18 - rnd() * 8); g.lineTo(w, h); g.fill();
    g.globalAlpha = 1;
  });

  // ======================================================================
  // Materials
  // ======================================================================
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o });
  const M = {
    walnut: std({ map: woodTex('#5a3b26', '#2b1a10', '#7a5236'), roughness: 0.55 }),
    oak: std({ map: woodTex('#b48a5e', '#7a5636', '#d2ab7d'), roughness: 0.6 }),
    ebony: std({ map: woodTex('#2a2420', '#120e0b', '#3c342e'), roughness: 0.5 }),
    floor: std({ map: planksTex, roughness: 0.62 }),
    sage: std({ map: fabricTex('#6f8a72', '#e8efe6'), roughness: 0.95 }),
    rust: std({ map: fabricTex('#9a5338', '#f1d6c4'), roughness: 0.95 }),
    leather: std({ color: 0x3b2a22, roughness: 0.42 }),
    brass: std({ color: 0xc9a25a, metalness: 0.85, roughness: 0.3 }),
    steel: std({ color: 0xa4abb3, metalness: 0.8, roughness: 0.32 }),
    black: std({ color: 0x1b1d21, roughness: 0.45 }),
    graphite: std({ color: 0x33363c, roughness: 0.5, metalness: 0.3 }),
    ceramic: new THREE.MeshPhysicalMaterial({ color: 0xf2f0ea, roughness: 0.18, clearcoat: 0.8 }),
    teal: new THREE.MeshPhysicalMaterial({ color: 0x2f6b57, roughness: 0.25, clearcoat: 0.6 }),
    paper: std({ color: 0xf3eee2, roughness: 0.9 }),
    cream: std({ color: 0xe6dcc6, roughness: 0.9 }),
    leaf: std({ color: 0x3f6b3c, roughness: 0.6, side: THREE.DoubleSide }),
    leafL: std({ color: 0x5c8a4a, roughness: 0.6, side: THREE.DoubleSide }),
    soil: std({ color: 0x2a1d14, roughness: 1 }),
    terracotta: std({ color: 0xb4643f, roughness: 0.8 }),
    lamp: std({ color: 0xf3e6cf, emissive: 0xffc988, emissiveIntensity: 0.9 }),
    bulb: std({ color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 1.6 }),
    screen: std({ color: 0x000000, emissive: 0xffffff, emissiveMap: codeTex(), emissiveIntensity: 1.35, roughness: 0.25 }),
    screen2: std({ color: 0x000000, emissive: 0xffffff, emissiveMap: codeTex(), emissiveIntensity: 1.35, roughness: 0.25 }),
    screen3: std({ color: 0x000000, emissive: 0xffffff, emissiveMap: codeTex(), emissiveIntensity: 1.35, roughness: 0.25 }),
    screen4: std({ color: 0x000000, emissive: 0xffffff, emissiveMap: codeTex(), emissiveIntensity: 1.2, roughness: 0.25 }),
    led: std({ color: 0x113322, emissive: 0x3cff9a, emissiveIntensity: 0 }),
    led2: std({ color: 0x331111, emissive: 0xff5040, emissiveIntensity: 0 }),
    phone: std({ color: 0x000000, emissive: 0xbcd6ff, emissiveIntensity: 0, roughness: 0.2 }),
    board: std({ map: boardTex, roughness: 0.4 }),
    stars: std({ map: starTex, emissive: 0xffffff, emissiveMap: starTex, emissiveIntensity: 0.6, roughness: 0.8 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.0, transparent: true, opacity: 0.25 }),
    spark: std({ color: 0xffd27a, emissive: 0xffa640, emissiveIntensity: 5 }),
    pcb: std({ color: 0x1f5a3a, roughness: 0.5 }),
    fur: std({ color: 0x8a6a52, roughness: 1 }),
    furD: std({ color: 0x3a2e28, roughness: 1 }),
    navy: std({ color: 0x24365c, roughness: 0.5 }),
    plinth: std({ color: 0xa9a59c, roughness: 0.85 }),
    ceiling: std({ map: woodTex('#3b2618', '#1c110a', '#5a3b26'), roughness: 0.7, side: THREE.DoubleSide }),
  };
  const ARTS = [artTex('#e9d9c2', '#c98f6b', '#a33f2c'), artTex('#cfdde3', '#6f8fa3', '#f2e6c9'), artTex('#e4e0d5', '#9fae8c', '#2f6b57'), artTex('#e8d4d4', '#b98e9a', '#3b4f7a')].map((m) => std({ map: m, roughness: 0.85 }));
  const BOOKS = [0x8c2f2a, 0x2f4f6b, 0xc29a46, 0x3e5a3a, 0x6b4a7a, 0xb8603a, 0x2b2f3a, 0xd9cfb4].map((c) => std({ color: c, roughness: 0.75 }));
  const RUGS = [
    rugTex('#7d3a2c', '#c9a46a', '#efe3c8'), rugTex('#2d4462', '#b69a62', '#e6dcc5'), rugTex('#4b4a3f', '#a77a4c', '#e2d7bf'),
    rugTex('#3a4352', '#9fa7b3', '#e8e2d6'), rugTex('#e6dfd2', '#8b7a65', '#3d3a35'), rugTex('#1f2944', '#c9a25a', '#d6dcf0'),
  ].map((m) => std({ map: m, roughness: 0.98 }));

  // ======================================================================
  // Geometry helpers
  // ======================================================================
  function add(p, geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; p.add(o); return o; }
  const rbox = (p, w, h, d, m, x = 0, y = 0, z = 0, r = 0.03) =>
    add(p, RB ? new RB(w, h, d, 3, Math.max(0.002, Math.min(r, w / 2, h / 2, d / 2) * 0.98)) : new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z);
  const cyl = (p, r, h, m, x = 0, y = 0, z = 0, seg = 20, r2 = r) => add(p, new THREE.CylinderGeometry(r, r2, h, seg), m, x, y + h / 2, z);
  const ball = (p, r, m, x = 0, y = 0, z = 0, seg = 18) => add(p, new THREE.SphereGeometry(r, seg, Math.max(8, Math.round(seg * 0.7))), m, x, y, z);
  const mark = (p, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); p.add(o); return o; };
  const grp = (p, x = 0, y = 0, z = 0, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; };
  const lathe = (p, pts, m, x = 0, y = 0, z = 0, seg = 28) => add(p, new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg), m, x, y, z);
  // place an item against the octagon wall at angle a (0 = back wall, facing the room)
  const wallSpot = (Rin, a, inset = 0.12) => [Math.sin(PI + a) * (Rin * Math.cos(PI / 8) - inset), Math.cos(PI + a) * (Rin * Math.cos(PI / 8) - inset), a];

  // ---------- furniture ----------
  function table(p, x, z, w, d, h = 0.74, top = M.walnut, legs = M.ebony, ry = 0) {
    const g = grp(p, x, 0, z, ry);
    rbox(g, w, 0.045, d, top, 0, h - 0.045, 0, 0.015);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const l = cyl(g, 0.022, h - 0.045, legs, sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.07), 10, 0.016);
      l.rotation.z = sx * 0.04; l.rotation.x = -sz * 0.04;
    }
    rbox(g, w - 0.16, 0.06, 0.02, legs, 0, h - 0.11, -d / 2 + 0.06, 0.008);
    return g;
  }
  function bookcase(p, x, z, ry, w = 1.1, h = 1.8) {
    const g = grp(p, x, 0, z, ry);
    rbox(g, w, h, 0.34, M.walnut, 0, 0, 0, 0.02);
    rbox(g, w - 0.08, h - 0.1, 0.3, M.ebony, 0, 0.05, 0.03, 0.01);
    const shelves = 4, sh = (h - 0.12) / shelves;
    for (let s = 0; s < shelves; s++) {
      const y = 0.06 + s * sh;
      rbox(g, w - 0.06, 0.025, 0.3, M.walnut, 0, y, 0.03, 0.006);
      let bx = -w / 2 + 0.07;
      while (bx < w / 2 - 0.14) {
        if (rnd() < 0.08) { bx += 0.12; continue; }
        const bw = 0.035 + rnd() * 0.045, bh = sh * (0.62 + rnd() * 0.26);
        const b = rbox(g, bw, bh, 0.22, BOOKS[Math.floor(rnd() * BOOKS.length)], bx + bw / 2, y + 0.025, 0.05, 0.006);
        if (rnd() < 0.1) { b.rotation.z = 0.18; b.position.x += 0.02; }
        bx += bw + 0.006;
      }
    }
    return g;
  }
  function plant(p, x, z, s = 1, big = false) {
    const g = grp(p, x, 0, z); g.scale.setScalar(s);
    lathe(g, [[0, 0], [0.15, 0], [0.19, 0.05], [0.21, 0.34], [0.23, 0.36], [0.2, 0.36], [0, 0.34]], M.terracotta);
    cyl(g, 0.19, 0.01, M.soil, 0, 0.33, 0, 20);
    const crown = grp(g, 0, 0.34, 0);
    const n = big ? 11 : 8;
    for (let i = 0; i < n; i++) {
      const L = (big ? 0.5 : 0.36) * (0.75 + rnd() * 0.45), a = i / n * PI * 2 + rnd() * 0.4, tilt = 0.35 + rnd() * 0.7;
      const stem = grp(crown, 0, 0, 0, a);
      const st = cyl(stem, 0.008, L, M.leaf, 0, 0, 0, 5); st.rotation.x = tilt; st.position.set(0, Math.cos(tilt) * L / 2, Math.sin(tilt) * L / 2);
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(0.12, 0.05, 0.13, 0.22, 0, 0.32); sh.bezierCurveTo(-0.13, 0.22, -0.12, 0.05, 0, 0);
      const leaf = add(stem, new THREE.ShapeGeometry(sh, 8), rnd() > 0.5 ? M.leaf : M.leafL, 0, Math.cos(tilt) * L, Math.sin(tilt) * L);
      leaf.scale.setScalar(big ? 1.2 : 0.9); leaf.rotation.x = tilt - 0.9; leaf.rotation.y = (rnd() - 0.5) * 0.6;
    }
    return crown;
  }
  function floorLamp(p, x, z) {
    const g = grp(p, x, 0, z);
    cyl(g, 0.16, 0.025, M.brass, 0, 0, 0, 24);
    cyl(g, 0.012, 1.45, M.brass, 0, 0.02, 0, 8);
    lathe(g, [[0.09, 0], [0.19, -0.24], [0.2, -0.24], [0.1, 0.0]], M.lamp, 0, 1.68, 0);
    ball(g, 0.04, M.bulb, 0, 1.55, 0, 10);
    return g;
  }
  function deskLamp(p, x, y, z, ry = 0) {
    const g = grp(p, x, y, z, ry);
    cyl(g, 0.07, 0.02, M.graphite, 0, 0, 0, 20);
    const a = cyl(g, 0.01, 0.3, M.graphite, 0, 0.02, 0, 6); a.rotation.z = 0.25; a.position.x = -0.035;
    const head = grp(g, -0.075, 0.31, 0);
    const b = cyl(head, 0.009, 0.24, M.graphite, 0, 0, 0, 6); b.rotation.z = -1.2; b.position.set(0.11, 0.05, 0);
    const sh = lathe(head, [[0.02, 0], [0.075, -0.09], [0.08, -0.09], [0.025, 0.01]], M.graphite, 0.22, 0.09, 0); sh.rotation.z = 0.3;
    cyl(head, 0.065, 0.006, M.bulb, 0.245, 0.0, 0, 16).rotation.z = 0.3;
    return g;
  }
  // give a lamp (or anything glowing) its own emissive materials, so it can be switched on by itself
  function own(obj) {
    const mats = [];
    obj.traverse((o) => {
      if (!o.isMesh || !o.material.emissive || o.material.emissive.getHex() === 0 || o.material.emissiveIntensity <= 0) return;
      const m = o.material.clone(); m.userData.base = o.material.emissiveIntensity; o.material = m; mats.push(m);
    });
    return { obj, set(k) { mats.forEach((m) => (m.emissiveIntensity = m.userData.base * k)); } };
  }
  // switch-on curve: a quick flicker, then steady
  const switchOn = (T, at) => { const k = smooth(at, at + 0.12, T); return T < at + 0.45 ? k * (0.55 + 0.45 * (Math.sin(T * 70) > -0.2 ? 1 : 0)) : 1; };
  const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  function steamPuffs(p, x, y, z, n = 3) {
    const mat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    const puffs = Array.from({ length: n }, () => add(p, new THREE.SphereGeometry(0.025, 8, 6), mat(), x, y, z));
    return (T, on = 1) => puffs.forEach((s, i) => {
      const k = ((T * 0.4) + i / n) % 1;
      s.position.set(x + Math.sin(T * 2 + i * 2) * 0.012 * (1 + k), y + k * 0.28, z);
      s.scale.setScalar(0.6 + k * 1.3); s.material.opacity = 0.32 * (1 - k) * smooth(0, 0.15, k) * on;
    });
  }
  function frame(p, x, y, z, ry, w, h, art) {
    const g = grp(p, x, y, z, ry);
    rbox(g, w, h, 0.035, M.ebony, 0, -h / 2, 0, 0.008);
    add(g, new THREE.PlaneGeometry(w - 0.08, h - 0.08), art, 0, 0, 0.019);
    return g;
  }
  function mug(p, x, y, z, m = M.ceramic) {
    const g = grp(p, x, y, z);
    lathe(g, [[0, 0], [0.042, 0], [0.046, 0.1], [0.04, 0.1], [0.036, 0.012], [0, 0.012]], m, 0, 0, 0, 20);
    const hd = add(g, new THREE.TorusGeometry(0.025, 0.007, 6, 14, PI), m, 0.045, 0.05, 0); hd.rotation.z = -PI / 2;
    cyl(g, 0.038, 0.004, M.ebony, 0, 0.082, 0, 16);
    return g;
  }
  function laptop(p, x, y, z, ry = 0, scr = M.screen) {
    const g = grp(p, x, y, z, ry);
    rbox(g, 0.36, 0.014, 0.25, M.steel, 0, 0, 0, 0.006);
    rbox(g, 0.3, 0.003, 0.11, M.graphite, 0, 0.013, -0.02, 0.002);
    const hinge = grp(g, 0, 0.014, 0.125);
    rbox(hinge, 0.36, 0.24, 0.01, M.steel, 0, 0, 0, 0.006);
    add(hinge, new THREE.PlaneGeometry(0.33, 0.21), scr, 0, 0.12, -0.006).rotation.y = PI;
    hinge.rotation.x = 0.28;
    g.userData.hinge = hinge;
    return g;
  }
  function stool(p, x, z, h = 0.62) {
    const g = grp(p, x, 0, z);
    cyl(g, 0.17, 0.05, M.oak, 0, h - 0.05, 0, 24);
    for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; const l = cyl(g, 0.015, h, M.ebony, Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11, 8); l.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12); }
    return g;
  }

  // ======================================================================
  // Avatar: one rigged mannequin shared by every room, posed with two-bone IK
  // ======================================================================
  const AV = { ready: false, holder: null, root: null, mixer: null, idle: null, walk: null, B: {}, room: -1, len: {} };
  const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _qH = new THREE.Quaternion(), _qI = new THREE.Quaternion();
  function attachAvatar(gltf) {
    const root = gltf.scene;
    root.traverse((o) => {
      if (o.isBone) AV.B[o.name.replace('mixamorig:', '').replace('mixamorig', '')] = o;
      if (o.isMesh) {
        o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false;
        o.material = /Joint/i.test(o.name) || /Joint/i.test(o.material.name)
          ? new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.4, metalness: 0.3 })
          : new THREE.MeshPhysicalMaterial({ color: 0xa8a297, roughness: 0.62, sheen: 0.25, sheenColor: new THREE.Color(0xd8d4cc), clearcoat: 0.05 });
      }
    });
    root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(root), h = bb.max.y - bb.min.y;
    const fit = new THREE.Group(); fit.scale.setScalar(1.72 / h); fit.position.y = -bb.min.y * (1.72 / h); fit.add(root);
    AV.holder = new THREE.Group(); AV.holder.add(fit);
    AV.root = root;
    AV.mixer = new THREE.AnimationMixer(root);
    const clip = (n) => gltf.animations.find((a) => a.name === n);
    AV.idle = AV.mixer.clipAction(clip('idle')); AV.walk = AV.mixer.clipAction(clip('walk'));
    AV.idle.play(); AV.walk.play(); AV.walk.setEffectiveWeight(0); AV.walk.timeScale = 0.5;
    AV.ready = true;
  }
  // helpers that work in the holder's space (+z = the way the avatar faces, +y up, +x = its left)
  const toWorldP = (v) => AV.holder.localToWorld(v);
  const toWorldD = (v) => v.applyQuaternion(_qH);
  function aimWorld(bone, child, dirW, w = 1) {
    bone.getWorldPosition(_v1); child.getWorldPosition(_v2);
    _v2.sub(_v1).normalize();
    _q1.setFromUnitVectors(_v2, _v3.copy(dirW).normalize());
    if (w < 1) _q1.slerp(_qI, 1 - w);
    bone.getWorldQuaternion(_q2).premultiply(_q1);
    bone.parent.getWorldQuaternion(_q3).invert();
    bone.quaternion.copy(_q3.multiply(_q2));
    bone.updateMatrixWorld(true);
  }
  const A = {
    aim(b, c, d, w = 1) { aimWorld(AV.B[b], AV.B[c], toWorldD(_v4.set(d[0], d[1], d[2])), w); },
    // seat the hips at a point in holder space (blending with the clip's own motion)
    hips(x, y, z, w = 1) {
      const H = AV.B.Hips; H.getWorldPosition(_v1);
      toWorldP(_v2.set(x, y, z));
      _v1.lerp(_v2, w); H.parent.worldToLocal(_v1); H.position.copy(_v1); H.updateMatrixWorld(true);
    },
    // two-bone IK: put the end of a limb at target (holder space), bending toward pole
    ik(a, b, c, tgt, pole, w = 1) {
      const BA = AV.B[a], BB = AV.B[b], BC = AV.B[c];
      const key = a; if (!AV.len[key]) { BA.getWorldPosition(_v1); BB.getWorldPosition(_v2); BC.getWorldPosition(_v3); AV.len[key] = [_v1.distanceTo(_v2), _v2.distanceTo(_v3)]; }
      const [la, lb] = AV.len[key];
      const S = BA.getWorldPosition(new THREE.Vector3());
      const T = toWorldP(new THREE.Vector3(tgt[0], tgt[1], tgt[2]));
      const P = toWorldD(new THREE.Vector3(pole[0], pole[1], pole[2])).normalize();
      const dv = T.clone().sub(S); let d = dv.length(); dv.normalize();
      d = Math.min(d, (la + lb) * 0.999); d = Math.max(d, Math.abs(la - lb) + 1e-3);
      const along = (la * la - lb * lb + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, la * la - along * along));
      P.addScaledVector(dv, -P.dot(dv)).normalize();
      const E = S.clone().addScaledVector(dv, along).addScaledVector(P, hh);
      aimWorld(BA, BB, E.clone().sub(S), w);
      BB.getWorldPosition(_v5);
      aimWorld(BB, BC, T.clone().sub(_v5), w);
    },
    look(d, w = 1) { A.aim('Neck', 'Head', [d[0] * 0.5, 1, d[2] * 0.5 + 0.05], w * 0.5); A.aim('Head', 'HeadTop_End', d, w); },
    lean(d, w = 1) { A.aim('Spine', 'Neck', d, w); },
    pos(b, out) { AV.B[b].getWorldPosition(out); return AV.holder.worldToLocal(out); },
    gait(walk) { AV.walk.setEffectiveWeight(walk); AV.idle.setEffectiveWeight(1 - walk); },
    sit(seatY, footZ = 0.42, footY = 0.07, w = 1) {
      A.hips(0, seatY + 0.06, -0.06, w);
      A.ik('LeftUpLeg', 'LeftLeg', 'LeftFoot', [0.12, footY, footZ], [0, 0.4, 1], w);
      A.ik('RightUpLeg', 'RightLeg', 'RightFoot', [-0.12, footY, footZ], [0, 0.4, 1], w);
      A.aim('LeftFoot', 'LeftToeBase', [0.05, -0.35, 1], w); A.aim('RightFoot', 'RightToeBase', [-0.05, -0.35, 1], w);
    },
    sync() { AV.holder.updateMatrixWorld(true); AV.holder.getWorldQuaternion(_qH); },
    hand(side, tgt, pole, w = 1) { const s = side === 'L' ? 'Left' : 'Right'; A.ik(s + 'Arm', s + 'ForeArm', s + 'Hand', tgt, pole, w); },
  };

  // ======================================================================
  // Rooms (each returns { station: Group the avatar stands in, update(t, A|null, dt) })
  // ======================================================================
  const builders = [
    // ---------------- 0 · ABOUT — reading corner: armchair, tea, a record turning, a sleeping cat
    (g, Rin) => {
      const st = grp(g, -0.35, 0, -0.25, 0.55);
      // armchair
      const ch = grp(st, 0, 0, -0.08);
      rbox(ch, 0.82, 0.3, 0.74, M.rust, 0, 0.12, 0, 0.06);
      rbox(ch, 0.72, 0.12, 0.62, M.rust, 0, 0.36, 0.04, 0.05);
      const back = rbox(ch, 0.8, 0.62, 0.16, M.rust, 0, 0.38, -0.32, 0.07); back.rotation.x = -0.12;
      for (const s of [-1, 1]) rbox(ch, 0.12, 0.3, 0.72, M.rust, s * 0.38, 0.38, 0, 0.05);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(ch, 0.025, 0.12, M.ebony, sx * 0.33, 0, sz * 0.28, 8, 0.018);
      // side table + tea
      const side = grp(st, 0.72, 0, 0.08);
      cyl(side, 0.24, 0.03, M.walnut, 0, 0.52, 0, 28); cyl(side, 0.03, 0.52, M.ebony, 0, 0, 0, 10); cyl(side, 0.16, 0.02, M.ebony, 0, 0, 0, 20);
      mug(side, -0.06, 0.55, 0.06);
      const pot = grp(side, 0.08, 0.55, -0.06);
      lathe(pot, [[0, 0], [0.06, 0], [0.085, 0.05], [0.07, 0.1], [0.03, 0.12], [0, 0.13]], M.teal);
      const sp = cyl(pot, 0.01, 0.08, M.teal, 0.08, 0.05, 0, 8, 0.016); sp.rotation.z = -0.9;
      // book the avatar reads (follows the hands)
      const book = grp(st);
      rbox(book, 0.26, 0.02, 0.19, M.paper, 0, -0.01, 0, 0.004);
      rbox(book, 0.27, 0.012, 0.2, BOOKS[0], 0, -0.022, 0, 0.004);
      const leaf = grp(book, 0, 0.012, 0); rbox(leaf, 0.13, 0.003, 0.18, M.cream, 0.065, 0, 0, 0.001);
      // record console
      const rc = grp(g, -1.7, 0, -1.6, 0.85);
      rbox(rc, 0.95, 0.56, 0.42, M.walnut, 0, 0.08, 0, 0.03);
      for (const sx of [-0.4, 0.4]) cyl(rc, 0.02, 0.08, M.brass, sx, 0, 0.15, 8);
      rbox(rc, 0.42, 0.04, 0.34, M.ebony, -0.18, 0.64, 0, 0.01);
      const disc = cyl(rc, 0.15, 0.008, M.black, -0.18, 0.68, 0, 32);
      cyl(rc, 0.05, 0.009, M.rust, -0.18, 0.681, 0, 16);
      const arm = cyl(rc, 0.006, 0.18, M.steel, -0.03, 0.7, -0.08, 6); arm.rotation.z = 1.35; arm.rotation.y = 0.5;
      for (let i = 0; i < 6; i++) rbox(rc, 0.02, 0.24, 0.22, BOOKS[(i + 2) % BOOKS.length], 0.15 + i * 0.035, 0.66, 0, 0.004).rotation.z = -0.06;
      const lamp0 = own(floorLamp(g, -1.05, -0.95));
      const [bx, bz, ba] = wallSpot(Rin, 0.25, 0.2); bookcase(g, bx, bz, ba, 1.1, 1.75);
      const [fx, fz, fa] = wallSpot(Rin, -0.38, 0.03); frame(g, fx, 1.45, fz, fa, 0.6, 0.45, ARTS[0]); frame(g, fx * 0.93 + 0.32, 1.25, fz * 0.97, fa, 0.36, 0.48, ARTS[1]);
      const crown = plant(g, 1.75, -0.9, 1.25, true);
      // cat on the rug
      const cat = grp(g, 0.7, 0, 0.8, 0.6);
      const body = ball(cat, 0.17, M.fur, 0, 0.11, 0, 18); body.scale.set(1.45, 0.62, 1);
      const head = ball(cat, 0.085, M.fur, 0.22, 0.12, 0.07, 14);
      for (const s of [-1, 1]) add(cat, new THREE.ConeGeometry(0.028, 0.06, 6), M.furD, 0.24, 0.2, 0.07 + s * 0.045);
      const tail = add(cat, new THREE.TorusGeometry(0.17, 0.025, 6, 16, PI * 0.9), M.fur, -0.02, 0.04, 0); tail.rotation.x = PI / 2; tail.rotation.z = 0.6;
      const hv = new THREE.Vector3(), hv2 = new THREE.Vector3();
      const teaSteam = steamPuffs(side, -0.06, 0.66, 0.06);
      let spin = 0;
      return {
        station: st, rot: 0, pos: [0, 0, -0.04],
        hot: [[ch, 'about-me', 'About me'], [rc, 'interests', 'Off the clock']],
        light: { main: 0xffc890, mainK: 1.0, accent: mark(g, -1.05, 1.45, -0.95), color: 0xffa860, k: 1.5 },
        // on entry: the lamp clicks on, the tonearm swings over and the record spins up; tea steams
        update(T, A, dt = 0.016) {
          lamp0.set(switchOn(T, 0.35));
          arm.rotation.y = lerp(0.5, 0.95, easeOut((T - 0.9) / 0.8));
          spin += dt * 3.4 * smooth(1.6, 2.6, T); disc.rotation.y = spin;
          teaSteam(T, smooth(0.5, 1.5, T));
          crown.rotation.z = Math.sin(T * 0.7) * 0.02;
          body.scale.y = 0.62 + Math.sin(T * 1.3) * 0.025;
          tail.rotation.z = 0.6 + Math.sin(T * 0.9) * 0.12 + (Math.sin(T * 0.37) > 0.92 ? Math.sin(T * 14) * 0.15 : 0);
          const c = ((T + 2) % 7) / 7; leaf.rotation.z = c < 0.12 ? -PI * smooth(0, 0.12, c) : -PI; leaf.visible = c < 0.97;
          if (!A) { book.position.set(0, 0.82, 0.3); book.rotation.x = -0.75; return; }
          A.sit(0.44, 0.48, 0.07);
          A.lean([0, 1, -0.12]);
          A.hand('L', [0.11, 0.85, 0.31], [1, -0.6, -0.4]);
          A.hand('R', [-0.11, 0.85, 0.31], [-1, -0.6, -0.4]);
          A.look([0, -0.55, 1]);
          A.pos('LeftHand', hv); A.pos('RightHand', hv2); hv.add(hv2).multiplyScalar(0.5);
          book.position.set(hv.x, hv.y + 0.04, hv.z + 0.02); book.rotation.set(-0.75, 0, 0);
        },
      };
    },

    // ---------------- 1 · EDUCATION — study desk: laptop, notebook, books, a lamp
    (g, Rin) => {
      const st = grp(g, -0.55, 0, -0.1, 0.7);
      table(st, 0, 0.62, 1.35, 0.66);
      // chair
      const ch = grp(st, 0, 0, -0.04);
      rbox(ch, 0.46, 0.05, 0.44, M.oak, 0, 0.44, 0, 0.02);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(ch, 0.02, 0.44, M.ebony, sx * 0.19, 0, sz * 0.18, 8);
      for (const sx of [-1, 1]) cyl(ch, 0.016, 0.48, M.ebony, sx * 0.19, 0.48, -0.2, 8);
      rbox(ch, 0.44, 0.16, 0.025, M.oak, 0, 0.78, -0.2, 0.012);
      const lap = laptop(st, 0.02, 0.74, 0.66, 0), hinge1 = lap.userData.hinge;
      // notebook + pencil, books, lamp, mug
      rbox(st, 0.24, 0.012, 0.3, M.paper, -0.42, 0.74, 0.52, 0.004).rotation.y = 0.25;
      const pencil = cyl(st, 0.005, 0.16, BOOKS[2], -0.4, 0.765, 0.52, 6); pencil.rotation.z = PI / 2; pencil.rotation.y = 0.7;
      [0.06, 0.05, 0.07, 0.045].forEach((h, i) => rbox(st, 0.3 - i * 0.02, h, 0.22, BOOKS[i + 1], 0.48, 0.74 + [0, 0.06, 0.11, 0.18][i], 0.78, 0.006).rotation.y = (i - 1.5) * 0.08);
      const lamp1 = own(deskLamp(st, 0.55, 0.74, 0.5, -0.4));
      mug(st, 0.36, 0.74, 0.4, M.teal);
      const steam1 = steamPuffs(st, 0.36, 0.86, 0.4);
      // shelves, pinboard, globe
      const [ax, az, aa] = wallSpot(Rin, -0.22, 0.2); bookcase(g, ax, az, aa, 1.0, 1.8);
      const [bx, bz, ba] = wallSpot(Rin, 0.3, 0.2); bookcase(g, bx, bz, ba, 1.0, 1.8);
      const [cx, cz, ca] = wallSpot(Rin, 0.9, 0.04);
      const pb = frame(g, cx, 1.55, cz, ca, 0.8, 0.55, std({ color: 0xb59a74, roughness: 1 }));
      [[-0.22, -0.16, 0xf6d365], [0.05, -0.12, 0xf3eee2], [0.24, -0.3, 0x9be3c4], [-0.1, -0.36, 0xf7a8b8]].forEach(([x, y, c]) => add(pb, new THREE.PlaneGeometry(0.16, 0.12), std({ color: c, roughness: 0.9 }), x, y, 0.022).rotation.z = (rnd() - 0.5) * 0.2);
      const globe = grp(g, 1.55, 0, 0.9);
      cyl(globe, 0.12, 0.02, M.ebony, 0, 0, 0, 20); cyl(globe, 0.012, 0.36, M.brass, 0, 0, 0, 8);
      const gb = ball(globe, 0.16, M.navy, 0, 0.5, 0, 24);
      add(globe, new THREE.TorusGeometry(0.175, 0.008, 6, 32, PI * 1.2), M.brass, 0, 0.5, 0).rotation.set(0.4, PI / 2, 0);
      const crown = plant(g, -1.85, 0.75, 1.05);
      return {
        station: st, pos: [0, 0, 0], rot: 0,
        hot: [[lap, 'edu-1', 'Degree'], [globe, 'edu-2', 'Certifications']],
        light: { main: 0xe2e8ff, mainK: 0.75, accent: mark(st, 0.02, 1.0, 0.6), color: 0x9cc4ff, k: 1.3 },
        // on entry: the desk lamp switches on, the laptop lid opens and its screen boots, code scrolls
        update(T, A) {
          lamp1.set(switchOn(T, 0.3));
          hinge1.rotation.x = lerp(-PI / 2 + 0.04, 0.28, easeOut((T - 0.6) / 1.0));
          const boot = smooth(1.4, 1.7, T);
          M.screen.emissiveIntensity = 1.35 * boot + (T > 1.4 && T < 1.6 ? 0.8 : 0);
          M.screen.emissiveMap.offset.y = T > 1.8 ? ((T - 1.8) * 0.03) % 1 : 0;
          steam1(T);
          gb.rotation.y = T * 0.25; crown.rotation.z = Math.sin(T * 0.8) * 0.02;
          if (!A) return;
          A.sit(0.47, 0.42, 0.07);
          A.lean([0, 1, 0.16]);
          A.hand('L', [0.12, 0.775, 0.5], [1, -0.7, -0.6]);
          A.hand('R', [-0.12, 0.775, 0.5], [-1, -0.7, -0.6]);
          const glance = smooth(0.0, 0.05, ((T + 4) % 9) / 9) * (1 - smooth(0.2, 0.25, ((T + 4) % 9) / 9));
          A.look(lerpA([0, -0.42, 1], [-0.5, -0.8, 0.75], glance));
        },
      };
    },

    // ---------------- 2 · SKILLS — maker's bench: soldering a board, gears turning on the wall
    (g, Rin) => {
      const st = grp(g, -0.2, 0, -0.55, 0.65);
      const bench = table(st, 0, 0.5, 1.5, 0.68, 0.9, M.oak, M.graphite);
      rbox(bench, 1.3, 0.025, 0.55, M.oak, 0, 0.22, 0, 0.008);
      for (let i = 0; i < 4; i++) rbox(bench, 0.2, 0.12, 0.16, [M.teal, M.navy, BOOKS[5], M.graphite][i], -0.5 + i * 0.26, 0.245, 0, 0.02);
      // board + iron + magnifier
      rbox(st, 0.26, 0.012, 0.18, M.pcb, 0, 0.9, 0.5, 0.003);
      for (let i = 0; i < 9; i++) rbox(st, 0.03, 0.012, 0.02, i % 3 ? M.black : M.brass, -0.09 + (i % 3) * 0.08, 0.912, 0.45 + Math.floor(i / 3) * 0.05, 0.002);
      const iron = grp(st);
      cyl(iron, 0.012, 0.13, M.graphite, 0, -0.065, 0, 10); cyl(iron, 0.004, 0.06, M.steel, 0, -0.125, 0, 6, 0.001);
      const stand = grp(st, 0.42, 0.9, 0.42); lathe(stand, [[0, 0], [0.05, 0], [0.05, 0.015], [0.03, 0.03], [0.015, 0.12], [0, 0.12]], M.steel);
      const lamp2 = own(deskLamp(st, -0.55, 0.9, 0.55, 0.5));
      const leds = [M.led, M.led2, M.led].map((m, i) => rbox(st, 0.016, 0.01, 0.016, i === 1 ? m : m, -0.1 + i * 0.03, 0.912, 0.57, 0.004));
      const sparks = []; for (let i = 0; i < 8; i++) sparks.push(ball(st, 0.006, M.spark, 0, 0, 0, 5));
      // pegboard with tools
      const [px, pz, pa] = wallSpot(Rin, -0.05, 0.04);
      const peg = frame(g, px, 1.5, pz, pa, 1.4, 0.75, std({ color: 0xcdb48e, roughness: 0.95 }));
      for (let i = 0; i < 7; i++) { const t = rbox(peg, 0.035, 0.22 + (i % 3) * 0.08, 0.02, [M.steel, M.rust, M.graphite, M.teal][i % 4], -0.55 + i * 0.18, -0.25, 0.03, 0.008); t.rotation.z = (i % 2 ? 0.08 : -0.06); }
      // gears
      const gears = [];
      const [gx, gz, ga] = wallSpot(Rin, 0.62, 0.06);
      const gw = grp(g, gx, 1.25, gz, ga);
      [[0.32, -0.28, 0.1, 1], [0.2, 0.22, -0.18, -1.6], [0.14, 0.12, 0.33, 2.3]].forEach(([r, x, y, sp]) => {
        const gg = grp(gw, x, y, 0.04);
        const sh = new THREE.Shape(); const n = Math.round(r * 50);
        for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * PI * 2, rr = r * (i % 2 ? 0.86 : 1); i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.25, 0, PI * 2, true); sh.holes.push(hole);
        add(gg, new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 6 }), M.brass);
        gears.push([gg, sp]);
      });
      // shelf of parts + crates
      const [sx, sz, sa] = wallSpot(Rin, -0.75, 0.2); bookcase(g, sx, sz, sa, 0.9, 1.5);
      for (const [x, y, z, s] of [[1.6, 0, 1.0, 0.5], [1.15, 0, 1.42, 0.4], [1.6, 0.4, 1.0, 0.34]]) rbox(g, s, s * 0.8, s, M.oak, x, y, z, 0.02).rotation.y = s * 2 + y;
      const tip = new THREE.Vector3();
      let gearA = 0;
      return {
        station: st, pos: [0, 0, 0], rot: 0,
        hot: [[bench, 'skills-tools', 'Languages & tools'], [gw, 'skills-strengths', 'Strengths']],
        light: { main: 0xffd6b0, mainK: 0.65, accent: mark(st, 0, 1.05, 0.5), color: 0xff6a35, k: 1.5 },
        // on entry: the bench lamp comes on, the gears start turning, a few joints are soldered,
        // then the board wakes up and its lights blink in sequence
        update(T, A, dt = 0.016) {
          lamp2.set(switchOn(T, 0.25));
          gearA += dt * smooth(0.6, 2.0, T); gears.forEach(([gg, sp]) => (gg.rotation.z = gearA * sp * 0.5));
          const alive = smooth(4.2, 4.4, T);
          M.led.emissiveIntensity = alive * (Math.sin(T * 4) > 0 ? 2.5 : 0.3);
          M.led2.emissiveIntensity = alive * (Math.sin(T * 4 + 2) > 0.3 ? 2.5 : 0.2);
          void leds;
          let hot = false;
          if (A) {
            A.gait(0);
            A.lean([0, 1, 0.32]);
            const work = T < 4.2 ? 1 : 0;
            A.hand('L', [0.12, 0.93, 0.47], [1, -0.5, -0.5]);
            A.hand('R', lerpA([0.12, 1.0, 0.36], [-0.04 + Math.sin(T * 1.3) * 0.02, 0.99, 0.47], smooth(0.5, 1.2, T)), [-1, -0.4, -0.6]);
            A.look([0.05, -0.9, 0.75]);
            A.pos('RightHand', tip);
            iron.position.copy(tip).add(_v4.set(0.02, -0.02, 0.02)); iron.rotation.set(0.6, 0, -0.5);
            iron.updateMatrixWorld(); iron.localToWorld(tip.set(0, -0.155, 0)); st.worldToLocal(tip);
            hot = work && T > 1.3 && Math.sin(T * 3.1) > 0.4;
          } else { iron.position.set(0.42, 1.02, 0.42); iron.rotation.set(0.3, 0, 0.6); }
          sparks.forEach((s, i) => {
            s.visible = hot;
            if (hot) { const k = ((T * 2.2 + i / 8) % 1); s.position.set(tip.x + Math.cos(i * 2.4) * k * 0.05, tip.y + k * 0.04 - k * k * 0.06, tip.z + Math.sin(i * 2.4) * k * 0.05); s.scale.setScalar(1 - k); }
          });
        },
      };
    },

    // ---------------- 3 · EXPERIENCE — studio office: dual monitors, a self-drawing chart, coffee, a ticking clock
    (g, Rin) => {
      const st = grp(g, -0.45, 0, -0.05, 1.0);
      table(st, 0, 0.62, 1.5, 0.72, 0.74, M.oak, M.graphite);
      const mons = grp(st);
      for (const [x, ry, scr] of [[-0.3, 0.22, M.screen2], [0.3, -0.22, M.screen3]]) {
        const mon = grp(mons, x, 0.74, 0.86, PI + ry);
        rbox(mon, 0.18, 0.01, 0.14, M.graphite, 0, 0, 0, 0.004); cyl(mon, 0.015, 0.2, M.graphite, 0, 0, 0.02, 8);
        rbox(mon, 0.54, 0.33, 0.025, M.black, 0, 0.16, 0.0, 0.01);
        add(mon, new THREE.PlaneGeometry(0.51, 0.3), scr, 0, 0.325, 0.0135);
      }
      rbox(st, 0.42, 0.015, 0.13, M.graphite, 0, 0.74, 0.5, 0.005);
      rbox(st, 0.07, 0.015, 0.11, M.graphite, -0.32, 0.74, 0.5, 0.02);
      mug(st, 0.55, 0.74, 0.5, M.rust);
      const steam3 = steamPuffs(st, 0.55, 0.87, 0.5);
      // phone on the desk that lights up with a notification now and then
      const phone = grp(st, -0.55, 0.74, 0.45, 0.4);
      rbox(phone, 0.08, 0.008, 0.15, M.black, 0, 0, 0, 0.01); add(phone, new THREE.PlaneGeometry(0.07, 0.135), M.phone, 0, 0.0095, 0).rotation.x = -PI / 2;
      // swivel chair
      const ch = grp(st, 0, 0, -0.02);
      for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; const l = rbox(ch, 0.05, 0.035, 0.3, M.black, Math.sin(a) * 0.14, 0.04, Math.cos(a) * 0.14, 0.01); l.rotation.y = a; ball(ch, 0.025, M.black, Math.sin(a) * 0.28, 0.025, Math.cos(a) * 0.28, 8); }
      cyl(ch, 0.03, 0.36, M.steel, 0, 0.06, 0, 10);
      const seat = grp(ch, 0, 0.42, 0);
      rbox(seat, 0.5, 0.08, 0.48, M.leather, 0, 0, 0, 0.035);
      const bk = rbox(seat, 0.46, 0.62, 0.07, M.leather, 0, 0.12, -0.26, 0.03); bk.rotation.x = -0.1;
      // whiteboard, cabinet, plant, frames
      const [wx, wz, wa] = wallSpot(Rin, -0.15, 0.04);
      const wb = frame(g, wx, 1.65, wz, wa, 1.5, 0.8, M.board); void wb;
      const [cx, cz, ca] = wallSpot(Rin, 0.55, 0.3); const cab = grp(g, cx, 0, cz, ca);
      rbox(cab, 0.6, 0.95, 0.5, M.graphite, 0, 0, 0, 0.02); for (let i = 0; i < 3; i++) rbox(cab, 0.18, 0.02, 0.02, M.steel, 0, 0.2 + i * 0.3, 0.26, 0.005);
      const [fx, fz, fa] = wallSpot(Rin, 0.95, 0.03); frame(g, fx, 1.55, fz, fa, 0.5, 0.38, ARTS[2]);
      const crown = plant(g, 1.7, 0.95, 1.2, true);
      // wall clock
      const [kx, kz, ka] = wallSpot(Rin, -0.62, 0.04);
      const clock = grp(g, kx, 1.7, kz, ka);
      add(clock, new THREE.CylinderGeometry(0.2, 0.2, 0.04, 40), M.ebony).rotation.x = PI / 2;
      add(clock, new THREE.CircleGeometry(0.18, 40), M.paper, 0, 0, 0.021);
      for (let i = 0; i < 12; i++) { const tk = add(clock, new THREE.PlaneGeometry(0.008, i % 3 ? 0.02 : 0.04), M.black, Math.sin(i / 12 * PI * 2) * 0.15, Math.cos(i / 12 * PI * 2) * 0.15, 0.022); tk.rotation.z = -i / 12 * PI * 2; }
      const hand = (L, w, m) => { const h = grp(clock, 0, 0, 0.024); add(h, new THREE.PlaneGeometry(w, L), m, 0, L / 2 - 0.02, 0); return h; };
      const hH = hand(0.1, 0.012, M.black), hM = hand(0.15, 0.008, M.black), hS = hand(0.16, 0.004, M.rust);
      // the whiteboard chart draws itself on entry
      const bc = boardTex.image, bg2 = bc.getContext('2d');
      const pts = [[30, 200], [90, 170], [150, 182], [210, 120], [270, 132], [330, 80], [390, 60]];
      let drawn = -1;
      function drawBoard(p) {
        bg2.fillStyle = '#f4f3ef'; bg2.fillRect(0, 0, 512, 256);
        bg2.strokeStyle = '#9aa2a8'; bg2.lineWidth = 2; bg2.beginPath(); bg2.moveTo(30, 30); bg2.lineTo(30, 210); bg2.lineTo(410, 210); bg2.stroke();
        bg2.strokeStyle = '#2b5f8a'; bg2.lineWidth = 4; bg2.beginPath(); bg2.moveTo(...pts[0]);
        const L = p * (pts.length - 1);
        for (let i = 1; i < pts.length; i++) {
          if (i <= L) bg2.lineTo(...pts[i]);
          else { const f = L - (i - 1); if (f > 0) bg2.lineTo(lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)); break; }
        }
        bg2.stroke();
        ['#f6d365', '#9be3c4', '#f7a8b8', '#a8c8f7'].forEach((c, i) => { if (p > 0.6 + i * 0.1) { bg2.fillStyle = c; bg2.fillRect(430 + (i % 2) * 38, 30 + Math.floor(i / 2) * 44 + (i % 2) * 6, 32, 32); } });
        if (p >= 1) { bg2.fillStyle = '#a63a2c'; bg2.font = 'bold 18px sans-serif'; bg2.fillText('Q3 ↑', 350, 50); }
        boardTex.needsUpdate = true;
      }
      return {
        station: st, pos: [0, 0, 0], rot: 0,
        hot: [[mons, 'exp-1', 'Current role'], [wb, 'exp-2', 'Previous role']],
        light: { main: 0xf4f0e8, mainK: 0.85, accent: mark(st, 0, 1.1, 0.75), color: 0xa6c6ff, k: 1.3 },
        // on entry: the monitors power on one after the other, the chart on the whiteboard draws itself,
        // coffee steams, the clock ticks, and the phone lights up with a message now and then
        update(T, A) {
          M.screen2.emissiveIntensity = 1.35 * smooth(0.5, 0.75, T); M.screen3.emissiveIntensity = 1.35 * smooth(1.0, 1.25, T);
          M.screen2.emissiveMap.offset.y = (Math.max(0, T - 0.8) * 0.045) % 1; M.screen3.emissiveMap.offset.y = (Math.max(0, T - 1.3) * 0.03) % 1;
          const p = smooth(1.4, 3.6, T);
          const q = Math.round(p * 60) / 60; if (q !== drawn) { drawn = q; drawBoard(q); }
          steam3(T);
          const now = new Date(), sec = now.getSeconds() + now.getMilliseconds() / 1000;
          hS.rotation.z = -Math.floor(sec) / 60 * PI * 2; hM.rotation.z = -(now.getMinutes() + sec / 60) / 60 * PI * 2; hH.rotation.z = -((now.getHours() % 12) + now.getMinutes() / 60) / 12 * PI * 2;
          const n = ((T + 6) % 9) / 9; M.phone.emissiveIntensity = 1.4 * smooth(0, 0.02, n) * (1 - smooth(0.25, 0.32, n));
          crown.rotation.z = Math.sin(T * 0.8) * 0.02;
          if (!A) return;
          A.sit(0.48, 0.45, 0.07);
          A.lean([0, 1, 0.14]);
          A.hand('L', [0.13, 0.775, 0.5], [1, -0.7, -0.6]);
          A.hand('R', [-0.13, 0.775, 0.5], [-1, -0.7, -0.6]);
          const glance = n < 0.3 ? smooth(0.02, 0.06, n) * (1 - smooth(0.24, 0.3, n)) : 0;
          A.look(lerpA([0.12, -0.28, 1], [-0.6, -0.75, 0.6], glance));
        },
      };
    },

    // ---------------- 4 · PROJECTS — gallery: plinths light up one by one and each piece rises into place
    (g, Rin) => {
      const pieces = [], glows = [];
      const showcase = [
        (h) => add(h, new THREE.TorusKnotGeometry(0.12, 0.038, 96, 12), M.brass),
        (h) => add(h, new THREE.IcosahedronGeometry(0.17, 0), M.teal),
        (h) => { const o = grp(h); laptop(o, 0, -0.08, 0, 0.6, M.screen4); return o; },
        (h) => add(h, new THREE.TorusGeometry(0.14, 0.05, 16, 40), M.ceramic),
        (h) => add(h, new THREE.OctahedronGeometry(0.17, 0), std({ color: 0x9c2f25, roughness: 0.3, metalness: 0.2 })),
      ];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * PI * 2 + 0.3, x = Math.cos(a) * 2.35, z = Math.sin(a) * 2.35;
        rbox(g, 0.42, 0.9, 0.42, M.plinth, x, 0, z, 0.02).rotation.y = -a;
        const glow = own(add(g, new THREE.CylinderGeometry(0.17, 0.2, 0.02, 20), M.lamp, x, 0.91, z)); glows.push(glow);
        const holder = grp(g, x, 1.18, z);
        showcase[i](holder);
        pieces.push(holder);
      }
      [-0.5, 0, 0.5].forEach((o, i) => { const [fx, fz, fa] = wallSpot(Rin, o, 0.03); frame(g, fx, 1.6, fz, fa, 0.62, 0.46, ARTS[(i + 1) % 4]); });
      const bench = grp(g, 0, 0, -0.1);
      rbox(bench, 0.9, 0.06, 0.32, M.walnut, 0, 0.4, 0, 0.02); for (const sx of [-0.36, 0.36]) rbox(bench, 0.05, 0.4, 0.28, M.ebony, sx, 0, 0, 0.01);
      const ring = { r: 1.3, w: 0.46 };
      return {
        station: g, pos: [1.2, 0, 0.5], rot: 1.43,
        hot: pieces.map((h, i) => [h.parent === g ? h : h, 'proj-' + (i % 3), 'Project ' + ((i % 3) + 1)]),
        light: { main: 0xefe4d2, mainK: 0.45, accent: mark(g, 0, 1.95, 0.2), color: 0xfff1da, k: 1.9 },
        // on entry: the plinths light up one by one and each piece rises into place and starts turning;
        // the visitor stands and studies the nearest one
        update(T, A) {
          pieces.forEach((h, i) => {
            const at = 0.4 + i * 0.45, k = easeOut((T - at - 0.15) / 0.9);
            glows[i].set(switchOn(T, at));
            h.scale.setScalar(Math.max(0.001, k));
            h.position.y = lerp(0.95, 1.18, k) + Math.sin(T * 1.1 + i) * 0.02 * k;
            h.rotation.y = T * (0.4 + i * 0.07);
          });
          M.screen4.emissiveIntensity = 1.2 * smooth(2.4, 2.8, T);
          if (!A) return;
          A.gait(0);
          A.look([0, -0.25, 1], 0.7);
        },
      };
    },

    // ---------------- 5 · VISION & CONTACT — observatory: the telescope swings up, stars twinkle, a paper plane takes off
    (g, Rin) => {
      const st = grp(g, 0.1, 0, -0.35, -0.6);
      // telescope on a tripod, ahead-left of the avatar
      const tri = grp(st, 0.05, 0, 0.62);
      for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2 + 0.3; const l = cyl(tri, 0.015, 1.3, M.walnut, Math.cos(a) * 0.17, -0.02, Math.sin(a) * 0.17, 8, 0.02); l.rotation.set(Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16); }
      cyl(tri, 0.05, 0.06, M.brass, 0, 1.25, 0, 14);
      const yaw = grp(tri, 0, 1.33, 0), pitch = grp(yaw);
      const tube = grp(pitch); tube.rotation.x = PI / 2;
      cyl(tube, 0.065, 0.95, M.brass, 0, -0.32, 0, 24, 0.075); cyl(tube, 0.08, 0.06, M.ebony, 0, 0.6, 0, 24);
      cyl(tube, 0.02, 0.1, M.ebony, 0, -0.4, 0, 10);
      pitch.rotation.x = -0.45;
      // globe, star chart, writing desk with letters
      const gl = grp(g, -1.6, 0, 0.65);
      cyl(gl, 0.14, 0.02, M.ebony, 0, 0, 0, 20); cyl(gl, 0.015, 0.62, M.brass, 0, 0, 0, 8);
      const globe = ball(gl, 0.22, M.navy, 0, 0.86, 0, 28);
      add(gl, new THREE.TorusGeometry(0.24, 0.009, 6, 36, PI * 1.25), M.brass, 0, 0.86, 0).rotation.set(0.4, PI / 2, 0);
      const [sx, sz, sa] = wallSpot(Rin, 0.05, 0.04); frame(g, sx, 1.75, sz, sa, 1.6, 0.85, M.stars);
      const desk = table(g, 1.45, 0.75, 0.85, 0.55, 0.72, M.walnut, M.ebony, -0.9);
      for (let i = 0; i < 3; i++) rbox(desk, 0.22, 0.004, 0.15, M.paper, -0.12 + i * 0.05, 0.72, (i - 1) * 0.04, 0.002).rotation.y = i * 0.35;
      const env = rbox(desk, 0.2, 0.012, 0.13, M.cream, 0.2, 0.72, 0.05, 0.003); env.rotation.y = -0.3;
      const ink = cyl(desk, 0.03, 0.05, M.black, 0.28, 0.72, -0.15, 12); void ink;
      // paper plane
      const plane = grp(g);
      const wing = new THREE.BufferGeometry().setFromPoints([V(0, 0, 0.16), V(-0.12, 0, -0.1), V(0, 0.025, -0.06), V(0, 0, 0.16), V(0, 0.025, -0.06), V(0.12, 0, -0.1), V(0, 0, 0.16), V(0, 0.025, -0.06), V(0, -0.03, -0.08)]);
      wing.computeVertexNormals();
      add(plane, wing, std({ color: 0xfafafa, side: THREE.DoubleSide, roughness: 0.6 }));
      const crown = plant(g, -1.5, -1.3, 1.1);
      const desk0 = new THREE.Vector3(1.45, 0.8, 0.75);
      return {
        station: st, pos: [0, 0, 0], rot: 0,
        hot: [[tri, 'vision', "Where I'm heading"], [desk, 'contact', 'Get in touch'], [plane, 'contact', 'Get in touch']],
        light: { main: 0xaebde8, mainK: 0.6, accent: mark(g, sx * 0.8, 1.6, sz * 0.8), color: 0x8db0ff, k: 1.3 },
        // on entry: the telescope swings up to the sky, the star chart starts to twinkle,
        // and a paper plane lifts off the desk and circles the room
        update(T, A) {
          const sw = easeOut((T - 0.3) / 1.8);
          yaw.rotation.y = lerp(-0.9, 0, sw) + Math.sin(T * 0.22) * 0.06 * sw;
          pitch.rotation.x = lerp(-0.05, -0.45, sw);
          M.stars.emissiveIntensity = 0.35 + 0.35 * smooth(1.0, 2.0, T) * (0.75 + 0.25 * Math.sin(T * 2.3));
          globe.rotation.y = T * 0.3; crown.rotation.z = Math.sin(T * 0.8) * 0.02;
          const lift = easeOut((T - 1.6) / 1.4), a = Math.max(0, T - 1.6) * 0.55;
          const cx = Math.cos(a) * 1.35, cz = Math.sin(a) * 1.35 + 0.2, cy = 1.6 + Math.sin(T * 1.2) * 0.08;
          plane.position.set(lerp(desk0.x, cx, lift), lerp(desk0.y, cy, lift), lerp(desk0.z, cz, lift));
          plane.rotation.set(Math.sin(T * 1.2) * 0.15 * lift, -a, -0.3 * lift);
          if (!A) return;
          A.gait(0);
          A.lean([0.02, 1, 0.38]);
          A.hand('L', [0.12, 1.25, 0.5], [1, -0.6, -0.3]);
          A.hand('R', [-0.06, 1.3, 0.62], [-1, -0.5, -0.3]);
          A.look([0.08, -0.3, 1]);
        },
      };
    },

  ];
  function V(x, y, z) { return new THREE.Vector3(x, y, z); }
  function lerpA(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }

  const rooms = stops.map((st, i) => {
    const group = new THREE.Group(); group.position.y = st.base + 0.02; group.visible = false;
    const k = Math.min(st.R / 4.4, st.h / 2.05);
    const g = new THREE.Group(); g.scale.setScalar(k); group.add(g);
    const Rin = st.R / k;
    // the room carries its own floor (planks) + rug, so a cut never leaves anything floating
    add(g, new THREE.CylinderGeometry(Rin, Rin, 0.08, 8, 1, false, PI / 8), M.floor, 0, -0.04, 0);
    add(g, new THREE.CylinderGeometry(1.75, 1.75, 0.015, 48), RUGS[i], 0, 0.008, 0.15);
    const R = builders[i](g, Rin);
    // a ceiling for the walk-in view (hidden in the dollhouse peek, which looks in from above)
    const ceil = add(g, new THREE.CylinderGeometry(Rin, Rin, 0.04, 8, 1, false, PI / 8), M.ceiling, 0, st.h / k - 0.03, 0);
    ceil.visible = false; group.userData.ceiling = ceil;
    for (let j = 0; j < 4; j++) { const beam = add(ceil, new THREE.BoxGeometry(Rin * 2 * Math.cos(PI / 8), 0.08, 0.1), M.ebony, 0, -0.05, 0); beam.rotation.y = j * PI / 4; }
    let lastT = -1, start = 0;
    function update(t, dt = 0.016) {
      if (lastT < 0 || t - lastT > 0.5) start = t;   // opened (again): play the entry sequence from the top
      lastT = t;
      const T = t - start;
      let a = null;
      if (AV.ready) {
        if (AV.room !== i) {
          AV.room = i; R.station.add(AV.holder);
          AV.holder.position.set(...R.pos); AV.holder.rotation.set(0, R.rot, 0);
          A.gait(R.walk ? 1 : 0);
          AV.len = {};
        }
        AV.mixer.update(dt);
        AV.root.updateMatrixWorld(true);
        R.station.updateMatrixWorld(true);
        AV.holder.getWorldQuaternion(_qH);
        a = A;
      }
      R.update(T, a, dt);
      if (a) { AV.holder.updateMatrixWorld(true); AV.holder.getWorldQuaternion(_qH); }
    }
    return { group, update, hot: (R.hot || []).map(([obj, key, label]) => ({ obj, key, label })), light: R.light };
  });
  rooms.attachAvatar = attachAvatar;
  return rooms;
};
