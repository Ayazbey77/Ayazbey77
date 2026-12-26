/**
 * AYAZ STUDIO – 3D görünüm (Three.js, yerel kopya)
 * Tüm geometri hesaplanan plandan türetilir: bina oturumu, kat yükseklikleri, oda pencereleri, balkonlar,
 * çekirdek, iç bölmeler ve mobilyalar. Plan koordinatları (x, y) → Three.js (X, Y=yukarı, Z=−y).
 */
import { facadeOpenings } from '../core/facade.js';

const BASE = (document.querySelector('meta[name="app-base"]')?.content || './').replace(/\/?$/, '/');
let THREE = null, OrbitControls = null;
async function lib() {
  if (!THREE) {
    THREE = await import(/* @vite-ignore */ BASE + 'assets/vendor/three/three.module.min.js');
    ({ OrbitControls } = await import(/* @vite-ignore */ BASE + 'assets/vendor/three/OrbitControls.js'));
  }
  return THREE;
}

const SIDES = [
  { side: 'S', A: (W, D) => [0, 0], dir: [1, 0], inward: [0, 1] },
  { side: 'N', A: (W, D) => [W, D], dir: [-1, 0], inward: [0, -1] },
  { side: 'W', A: (W, D) => [0, D], dir: [0, -1], inward: [1, 0] },
  { side: 'E', A: (W, D) => [W, 0], dir: [0, 1], inward: [-1, 0] },
];
const OPEN_V = { window: [0.9, 2.4], wet: [1.6, 2.2], door: [0, 2.2], entrance: [0, 2.4] };
const FURN_H = { bed2: 0.5, bed1: 0.5, night: 0.5, wardrobe: 2.2, wardrobeS: 2.2, dresser: 0.8, desk: 0.75, chair: 0.85, sofa: 0.8, armchair: 0.8, ctable: 0.4, tv: 0.5, dining6: 0.75, dining4: 0.75, fridge: 1.85, sink: 0.9, hob: 0.9, dishw: 0.9, counter: 0.9, wc: 0.4, basin: 0.85, basinS: 0.85, shower: 2.0, washer: 0.85, coat: 1.9, shoe: 1.0, bchair: 0.8, btable: 0.7 };

export class View3D {
  constructor(host) {
    this.host = host;
    this.ready = this.init();
  }
  async init() {
    const T = await lib();
    this.T = T;
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500;
    this.renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.domElement.className = 'three-canvas';
    this.host.appendChild(this.renderer.domElement);
    this.scene = new T.Scene();
    this.scene.background = new T.Color('#eef1f5');
    this.camera = new T.PerspectiveCamera(40, w / h, 0.1, 5000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.scene.add(new T.HemisphereLight(0xffffff, 0x8d8a80, 1.1));
    const sun = new T.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-60, 90, 50);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 400 });
    this.sun = sun;
    this.scene.add(sun);
    this.root = new T.Group();
    this.scene.add(this.root);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.host);
    this.controls.addEventListener('change', () => { if (this.pt && this.ptOn) this.pt.updateCamera(); });
    this.bindHandleDrag();
    const loop = () => {
      if (this.disposed) return;
      this.controls.update();
      if (this.pt && this.ptOn) {
        this.pt.renderSample();
        if (this.onProgress) this.onProgress(Math.floor(this.pt.samples), this.pt.isCompiling);
        if (this.pt.samples >= (this.maxSamples || 400)) { this.ptOn = false; if (this.onProgress) this.onProgress(Math.floor(this.pt.samples), false, true); }
      } else if (!this.ptHold) this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }
  /** 3D'de duvar tutamacı sürükleme: zemine paralel düzlemle kesişim → plan koordinatı */
  bindHandleDrag() {
    const T = this.T, el = this.renderer.domElement;
    const ray = new T.Raycaster(), ndc = new T.Vector2();
    const pick = (e) => { const r = el.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, this.camera); };
    const planPoint = (h) => { const plane = new T.Plane(new T.Vector3(0, 1, 0), -h.z); const pt = new T.Vector3(); if (!ray.ray.intersectPlane(plane, pt)) return null; const loc = h.bld.worldToLocal(pt.clone()); return [loc.x, -loc.z]; };
    el.addEventListener('pointerdown', (e) => {
      if (!this.handles || !this.handles.length) return;
      pick(e);
      const hit = ray.intersectObjects(this.handles, false)[0];
      if (!hit) return;
      const h = hit.object.userData.handle;
      this.controls.enabled = false;
      const vis = hit.object.userData.visual || hit.object;
      this.hdrag = { mesh: vis, h, start: planPoint(h), base: vis.position.clone(), pos: h.wall.pos };
      el.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation(); // kamera döndürme başlamasın
    }, { capture: true });
    el.addEventListener('pointermove', (e) => {
      if (!this.hdrag) { if (this.handles && this.handles.length) { pick(e); el.style.cursor = ray.intersectObjects(this.handles, false).length ? 'grab' : ''; } return; }
      pick(e);
      const d = this.hdrag, p = planPoint(d.h);
      if (!p || !d.start) return;
      const w = d.h.wall, delta = w.axis === 'x' ? p[0] - d.start[0] : p[1] - d.start[1];
      d.pos = Math.max(w.min, Math.min(w.max, Math.round((w.pos + delta) / 0.05) * 0.05));
      const shift = d.pos - w.pos;
      d.mesh.position.copy(d.base);
      if (w.axis === 'x') d.mesh.position.x += shift; else d.mesh.position.z -= shift;
      if (this.onWallLive) this.onWallLive(d.h, d.pos);
    });
    const end = () => {
      if (!this.hdrag) return;
      const d = this.hdrag; this.hdrag = null; this.controls.enabled = true;
      if (Math.abs(d.pos - d.h.wall.pos) > 0.01 && this.onWallCommit) this.onWallCommit(d.h, d.pos);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  resize() {
    if (!this.renderer) return;
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    if (this.renderer) { this.renderer.dispose(); this.renderer.domElement.remove(); }
  }
  /** Mobilyanın gerçekçi biçimi (gövde, sırt, ayak vb.) – ölçüler plandaki mobilya dikdörtgeninden */
  furniture3d(parent, it, z) {
    const T = this.T;
    const [x0, y0, x1, y1] = it.body;
    const r = ((it.rot % 360) + 360) % 360;
    const w = x1 - x0, d = y1 - y0;
    // arka (duvar) şeridi: rot 0 → y0, 180 → y1, 270 → x0, 90 → x1
    const back = (k) => (r === 0 ? [x0, y0, x1, y0 + k] : r === 180 ? [x0, y1 - k, x1, y1] : r === 270 ? [x0, y0, x0 + k, y1] : [x1 - k, y0, x1, y1]);
    const front = (k) => (r === 0 ? [x0, y0 + k, x1, y1] : r === 180 ? [x0, y0, x1, y1 - k] : r === 270 ? [x0 + k, y0, x1, y1] : [x0, y0, x1 - k, y1]);
    const M = (c, o) => this.mat(c, o);
    const B = (rc, z0, z1, m, sh = true) => this.box(parent, rc[0], rc[1], rc[2], rc[3], z + z0, z + z1, m, sh);
    const legs = (h, m, t = 0.04) => { for (const [lx, ly] of [[x0 + 0.05, y0 + 0.05], [x1 - 0.05 - t, y0 + 0.05], [x0 + 0.05, y1 - 0.05 - t], [x1 - 0.05 - t, y1 - 0.05 - t]]) this.box(parent, lx, ly, lx + t, ly + t, z, z + h, m, false); };
    const wood = M('#a07a52', { roughness: 0.7 }), lightWood = M('#d8c3a0', { roughness: 0.7 }), fabric = M('#7d8aa0', { roughness: 1 }), white = M('#f4f4f2', { roughness: 0.35 }), steel = M('#c9ccd1', { roughness: 0.3, metalness: 0.6 }), dark = M('#3a3f47', { roughness: 0.5 });
    switch (it.key) {
      case 'bed2': case 'bed1': {
        B([x0, y0, x1, y1], 0, 0.28, wood); B(front(0.06), 0.28, 0.5, M('#ffffff', { roughness: 0.9 }));
        B(back(0.06), 0, 1.0, wood);
        const pw = it.key === 'bed2' ? 2 : 1, pr = back(0.45);
        for (let k = 0; k < pw; k++) { const horiz = r === 0 || r === 180; const a = horiz ? x0 + (w / pw) * k + 0.1 : y0 + (d / pw) * k + 0.1, b2 = horiz ? x0 + (w / pw) * (k + 1) - 0.1 : y0 + (d / pw) * (k + 1) - 0.1; B(horiz ? [a, pr[1] + 0.08, b2, pr[3] - 0.08] : [pr[0] + 0.08, a, pr[2] - 0.08, b2], 0.5, 0.62, M('#eef0f3', { roughness: 1 })); }
        B(front(Math.max(w, d) * 0.45 > 0 ? (r === 0 || r === 180 ? d * 0.5 : w * 0.5) : 0), 0.5, 0.53, M('#c9b48f', { roughness: 1 }));
        break;
      }
      case 'sofa': case 'armchair': {
        B([x0, y0, x1, y1], 0.08, 0.42, fabric); B(back(0.2), 0.42, 0.85, fabric);
        const arm = 0.16;
        if (r === 0 || r === 180) { B([x0, y0, x0 + arm, y1], 0.42, 0.62, fabric); B([x1 - arm, y0, x1, y1], 0.42, 0.62, fabric); } else { B([x0, y0, x1, y0 + arm], 0.42, 0.62, fabric); B([x0, y1 - arm, x1, y1], 0.42, 0.62, fabric); }
        break;
      }
      case 'dining6': case 'dining4': case 'desk': case 'ctable': case 'btable': {
        const h = it.key === 'ctable' ? 0.42 : 0.75;
        B([x0, y0, x1, y1], h - 0.04, h, it.key === 'desk' ? lightWood : wood); legs(h - 0.04, dark);
        break;
      }
      case 'chair': case 'bchair': B([x0, y0, x1, y1], 0.42, 0.47, wood); legs(0.42, dark, 0.03); B(back(0.05), 0.47, 0.9, wood); break;
      case 'wardrobe': case 'wardrobeS': case 'coat': {
        B([x0, y0, x1, y1], 0, 2.2, lightWood);
        const f = front(Math.min(w, d) - 0.01), horiz = r === 0 || r === 180, mid = horiz ? (x0 + x1) / 2 : (y0 + y1) / 2;
        B(horiz ? [mid - 0.01, f[1], mid + 0.01, f[3]] : [f[0], mid - 0.01, f[2], mid + 0.01], 0.05, 2.15, dark, false);
        break;
      }
      case 'night': case 'dresser': case 'shoe': case 'tv': B([x0, y0, x1, y1], 0, it.key === 'tv' ? 0.45 : 0.75, lightWood); if (it.key === 'tv') B(back(0.05), 0.75, 1.45, dark); break;
      case 'counter': case 'dishw': B([x0, y0, x1, y1], 0, 0.86, white); B([x0, y0, x1, y1], 0.86, 0.9, M('#4b4e52', { roughness: 0.4 })); break;
      case 'sink': B([x0, y0, x1, y1], 0, 0.86, white); B([x0, y0, x1, y1], 0.86, 0.9, M('#4b4e52', { roughness: 0.4 })); B([x0 + w * 0.2, y0 + d * 0.2, x1 - w * 0.2, y1 - d * 0.2], 0.9, 0.92, steel); break;
      case 'hob': B([x0, y0, x1, y1], 0, 0.86, white); B([x0, y0, x1, y1], 0.86, 0.9, dark); B(back(0.35), 1.5, 1.9, steel); break;
      case 'fridge': B([x0, y0, x1, y1], 0, 1.85, steel); break;
      case 'wc': B(front(0.18), 0, 0.4, white); B(back(0.18), 0, 0.8, white); break;
      case 'basin': case 'basinS': B(back(0.12), 0, 0.8, white); B([x0, y0, x1, y1], 0.8, 0.9, white); break;
      case 'shower': B([x0, y0, x1, y1], 0, 0.05, white); B([x0, y0, x1, y1], 0.05, 2.0, this.mat('#cfe3ef', { transparent: true, opacity: 0.3, roughness: 0.05 }), false); break;
      case 'washer': B([x0, y0, x1, y1], 0, 0.85, white); break;
      default: B([x0, y0, x1, y1], 0, 0.6, lightWood);
    }
  }

  /* ---------------- Fotogerçekçi mod ---------------- */
  /** Gökyüzü: eşdikdörtgen (equirectangular) gradyan doku – hem arka plan hem ortam ışığı */
  skyTexture() {
    // Eşdikdörtgen gökyüzü (lineer HDR veri dokusu): zenit mavi → ufuk açık → zemin; güneş parlaklığı
    const T = this.T;
    if (this._sky) return this._sky;
    const w = 256, h = 128, data = new Float32Array(w * h * 4);
    const lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
    const zen = [0.12, 0.26, 0.55], hor = [0.75, 0.82, 0.9], gnd = [0.22, 0.21, 0.18];
    const sunDir = [Math.cos(0.9) * Math.cos(0.75), Math.sin(0.75), Math.sin(0.9) * Math.cos(0.75)];
    for (let y = 0; y < h; y++) {
      const el = (0.5 - (y + 0.5) / h) * Math.PI; // +π/2 üst
      for (let x = 0; x < w; x++) {
        const az = ((x + 0.5) / w) * 2 * Math.PI;
        let c = el >= 0 ? lerp(hor, zen, Math.pow(el / (Math.PI / 2), 0.6)) : lerp(hor, gnd, Math.min(1, -el / 0.3));
        const d = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
        const cosg = d[0] * sunDir[0] + d[1] * sunDir[1] + d[2] * sunDir[2];
        if (cosg > 0.9995) c = c.map((v) => v + 60); else if (cosg > 0.97) c = c.map((v) => v + Math.pow((cosg - 0.97) / 0.03, 3) * 1.5);
        const o = (y * w + x) * 4;
        data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 1;
      }
    }
    const t = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType);
    t.mapping = T.EquirectangularReflectionMapping;
    t.magFilter = T.LinearFilter; t.minFilter = T.LinearFilter;
    t.colorSpace = T.LinearSRGBColorSpace;
    t.needsUpdate = true;
    this._sky = t;
    return t;
  }
  /** Yordamsal doku (çim, asfalt, taş, sıva gürültüsü) */
  noiseTex(base, amp, scale, kind = 'noise') {
    const T = this.T;
    const key = base + amp + kind;
    this._tex = this._tex || new Map();
    if (this._tex.has(key)) return this._tex.get(key);
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // deterministik
    for (let i = 0; i < 9000; i++) { const v = (rnd() - 0.5) * amp; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
    if (kind === 'stone') { g.strokeStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); for (let x = (y / 32) % 2 ? 0 : 32; x < 256; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } } }
    if (kind === 'wood') { g.strokeStyle = 'rgba(60,30,10,.25)'; for (let x = 0; x < 256; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); } }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(scale, scale); t.colorSpace = T.SRGBColorSpace;
    this._tex.set(key, t);
    return t;
  }
  async setRealistic(on) {
    await this.ready;
    const T = this.T;
    this.real = on;
    this.renderer.toneMapping = on ? T.ACESFilmicToneMapping : T.NoToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = on ? T.PCFSoftShadowMap : T.PCFShadowMap;
    this.scene.background = on ? this.skyTexture() : new T.Color('#eef1f5');
    this.scene.environment = on ? this.skyTexture() : null;
    this.scene.environmentIntensity = 0.9;
    this.stopRender();
    if (this.lastModel) await this.build(this.lastModel);
  }
  /** Yol izleme (path tracing) ile ilerlemeli fotogerçekçi render – tamamen tarayıcıda */
  async startRender(onProgress, maxSamples = 400) {
    await this.ready;
    if (!this.real) await this.setRealistic(true);
    const mod = await import(/* @vite-ignore */ BASE + 'assets/vendor/three/pathtracer.esm.js');
    if (!this.pt) {
      this.pt = new mod.WebGLPathTracer(this.renderer);
      this.pt.bounces = 5;
      this.pt.filterGlossyFactor = 0.5;
      this.pt.minSamples = 1;
      this.pt.renderDelay = 0;
      this.pt.fadeDuration = 300;
      this.pt.tiles.set(2, 2);
    }
    this.onProgress = onProgress;
    this.maxSamples = maxSamples;
    this.pt.setScene(this.scene, this.camera);
    this.ptOn = true;
  }
  stopRender() { this.ptOn = false; }
  get rendering() { return !!this.ptOn; }

  snapshot() { return new Promise((res) => this.renderer.domElement.toBlob(res, 'image/png')); }

  mat(color, o = {}) {
    const key = color + JSON.stringify(o);
    this.mats = this.mats || new Map();
    if (!this.mats.has(key)) this.mats.set(key, new this.T.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02, ...o }));
    return this.mats.get(key);
  }
  /** Yerel plan kutusu: x0,y0,x1,y1 plan; z0,z1 yükseklik */
  box(parent, x0, y0, x1, y1, z0, z1, material, shadow = true) {
    const T = this.T;
    if (![x0, y0, x1, y1, z0, z1].every(Number.isFinite)) { if (!this.warned) { console.warn('3D: geçersiz kutu', new Error().stack.split('\n')[2], x0, y0, x1, y1, z0, z1); this.warned = true; } return null; }
    const g = new T.BoxGeometry(Math.max(0.01, x1 - x0), Math.max(0.01, z1 - z0), Math.max(0.01, y1 - y0));
    const m = new T.Mesh(g, material);
    m.position.set((x0 + x1) / 2, (z0 + z1) / 2, -(y0 + y1) / 2);
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /**
   * model: { parcel, buildable, origin: [X,Y], angle, W, D, floors: [{ f, h }], rooms: [roomsByUnit], core, facade, cut, roofSlope }
   */
  async build(model) {
    await this.ready;
    this.lastModel = model;
    this.handles = [];
    if (this.pt) this.ptOn = false;
    const T = this.T;
    this.root.clear();
    this.mats = new Map();
    const F = model.facade;
    // Zemin: parsel ve yaklaşma sınırı (dünya koordinatı)
    if (model.parcel && model.parcel.length >= 3) {
      const sh = new T.Shape(model.parcel.map((p) => new T.Vector2(p[0], p[1])));
      const g = new T.ShapeGeometry(sh);
      g.rotateX(-Math.PI / 2);
      const m = new T.Mesh(g, this.real ? new T.MeshStandardMaterial({ color: '#7c9163', roughness: 1, map: this.noiseTex('#ffffff', 0.35, 30) }) : this.mat('#cfdcb8'));
      m.receiveShadow = true; m.position.y = -0.02;
      this.root.add(m);
      const line = (pts, color, dashed) => {
        const geo = new T.BufferGeometry().setFromPoints([...pts, pts[0]].map((p) => new T.Vector3(p[0], 0.02, -p[1])));
        const l = new T.Line(geo, dashed ? new T.LineDashedMaterial({ color, dashSize: 0.6, gapSize: 0.4 }) : new T.LineBasicMaterial({ color }));
        if (dashed) l.computeLineDistances();
        this.root.add(l);
      };
      line(model.parcel, '#13233f', false);
      for (const b of model.buildable || []) line(b, '#c0392b', true);
      const ground = new T.Mesh(new T.PlaneGeometry(this.real ? 400 : 2000, this.real ? 400 : 2000).rotateX(-Math.PI / 2), this.real ? new T.MeshStandardMaterial({ color: '#b9b4a6', roughness: 1, map: this.noiseTex('#b9b4a6', 0.3, 60) }) : this.mat('#e4e7dc'));
      if (this.real) this.landscape(model);
      ground.position.y = -0.05; ground.receiveShadow = true;
      this.root.add(ground);
    }
    let H = 0;
    for (const b of model.buildings || [model]) H = Math.max(H, this.buildOne(b, F, model));
    const b0 = (model.buildings || [model])[0];
    this.bounds = { W: b0.W, D: b0.D, H };
    this.model = { ...model, origin: model.viewOrigin || b0.origin, angle: b0.angle, W: model.viewW || b0.W, D: model.viewD || b0.D };
    if (model.viewW) this.bounds = { W: model.viewW, D: model.viewD, H };
  }

  buildOne(model, F, top) {
    const T = this.T;
    const bld = new T.Group();
    bld.position.set(model.origin[0], 0, -model.origin[1]);
    bld.rotation.y = model.angle;
    this.root.add(bld);
    const { W, D } = model;
    const kind = { tas: 'stone', ahsap: 'wood', tugla: 'stone' }[F.cladding] || 'noise';
    const wallM = this.real ? (this._wallM = this._wallM && this._wallM.userData.c === F.wall ? this._wallM : Object.assign(new T.MeshStandardMaterial({ color: F.wall, roughness: 0.92, map: this.noiseTex('#ffffff', 0.12, 3) }), { userData: { c: F.wall } })) : this.mat(F.wall);
    const accM = this.real ? new T.MeshStandardMaterial({ color: F.accent, roughness: kind === 'noise' ? 0.6 : 0.85, metalness: F.cladding === 'kompozit' ? 0.25 : 0, map: this.noiseTex('#ffffff', 0.3, 2, kind) }) : this.mat(F.accent), frameM = this.mat(F.frame, { roughness: 0.5 });
    const glassM = this.real
      ? (this._glass = this._glass || new this.T.MeshPhysicalMaterial({ color: '#b7cfdf', roughness: 0.04, metalness: 0, transmission: 0.85, ior: 1.5, thickness: 0.02, transparent: true, opacity: 0.6 }))
      : this.mat('#8fb5d3', { transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.3 });
    const slabM = this.mat(F.bands ? F.accent : '#d7d4cc');
    const t = 0.25;
    const floorsShown = model.cut !== null && model.cut !== undefined ? model.cut + 1 : model.floors.length;
    // Cephe açıklıkları (tüm katlar)
    const openBySide = {};
    for (const s of SIDES) openBySide[s.side] = facadeOpenings(model.floors.map((x) => x.f), model.rooms, s.side, W, D).openings;
    let z = 0;
    for (let i = 0; i < floorsShown; i++) {
      const { f, h } = model.floors[i];
      const isCut = model.cut === i;
      const wallH = isCut ? Math.min(h, 1.4) : h;
      // Döşeme
      this.box(bld, -0.05, -0.05, W + 0.05, D + 0.05, z, z + 0.25, slabM);
      for (const s of SIDES) {
        const A = s.A(W, D);
        const len = s.side === 'S' || s.side === 'N' ? W : D;
        const ops = openBySide[s.side].filter((o) => o.floor === i && o.kind !== 'balcony').sort((a, b) => a.a - b.a);
        const piece = (a0, a1, z0, z1, m) => {
          if (a1 - a0 < 0.01 || z1 - z0 < 0.01) return;
          const p0 = [A[0] + s.dir[0] * a0, A[1] + s.dir[1] * a0], p1 = [A[0] + s.dir[0] * a1, A[1] + s.dir[1] * a1];
          const q0 = [p0[0] + s.inward[0] * t, p0[1] + s.inward[1] * t], q1 = [p1[0] + s.inward[0] * t, p1[1] + s.inward[1] * t];
          const xs = [p0[0], p1[0], q0[0], q1[0]], ys = [p0[1], p1[1], q0[1], q1[1]];
          this.box(bld, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), z0, z1, m);
        };
        const baseM = i === 0 && F.base ? accM : wallM;
        const pierM = F.cladding !== 'siva' && !(i === 0 && F.base) ? accM : baseM;
        let cur = 0;
        for (const o of ops) {
          const a = Math.max(cur, o.a), b = Math.min(len, o.b);
          if (b <= a) continue;
          piece(cur, a, z + 0.25, z + wallH, pierM);
          const [v0, v1] = o.kind === 'shop' ? [0.1, h - 0.9] : OPEN_V[o.kind] || OPEN_V.window;
          const top = Math.min(wallH, v1), bot = Math.min(wallH, v0);
          piece(a, b, z + 0.25, z + 0.25 + bot, baseM);
          piece(a, b, z + 0.25 + top, z + wallH, baseM);
          if (top > bot + 0.05) {
            // cam + kasa
            const mid = (a + b) / 2;
            const c = [A[0] + s.dir[0] * mid + s.inward[0] * t * 0.5, A[1] + s.dir[1] * mid + s.inward[1] * t * 0.5];
            const hw = (b - a) / 2;
            const ex = Math.abs(s.dir[0]) * hw + Math.abs(s.inward[0]) * 0.02, ey = Math.abs(s.dir[1]) * hw + Math.abs(s.inward[1]) * 0.02;
            this.box(bld, c[0] - ex, c[1] - ey, c[0] + ex, c[1] + ey, z + 0.25 + bot, z + 0.25 + top, glassM, false);
            const fx = Math.abs(s.inward[0]) * 0.06, fy = Math.abs(s.inward[1]) * 0.06;
            this.box(bld, c[0] - ex - fx, c[1] - ey - fy, c[0] + ex + fx, c[1] + ey + fy, z + 0.25 + bot - 0.05, z + 0.25 + bot, frameM, false);
            this.box(bld, c[0] - ex - fx, c[1] - ey - fy, c[0] + ex + fx, c[1] + ey + fy, z + 0.25 + top, z + 0.25 + top + 0.05, frameM, false);
          }
          cur = b;
        }
        piece(cur, len, z + 0.25, z + wallH, pierM);
        // Balkonlar
        for (const o of openBySide[s.side].filter((x) => x.floor === i && x.kind === 'balcony')) {
          const dep = o.depth;
          const p0 = [A[0] + s.dir[0] * o.a, A[1] + s.dir[1] * o.a], p1 = [A[0] + s.dir[0] * o.b, A[1] + s.dir[1] * o.b];
          const out = [-s.inward[0] * dep, -s.inward[1] * dep];
          const xs = [p0[0], p1[0], p0[0] + out[0], p1[0] + out[0]], ys = [p0[1], p1[1], p0[1] + out[1], p1[1] + out[1]];
          const bx = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
          this.box(bld, bx[0], bx[1], bx[2], bx[3], z, z + 0.22, slabM);
          const rail = F.railing === 'cam' ? glassM : F.railing === 'beton' ? wallM : frameM;
          const rh = F.railing === 'metal' ? 0.05 : 1.0;
          const edges = [out[0] ? [bx[0] + (out[0] < 0 ? 0 : bx[2] - bx[0] - 0.05), bx[1], bx[0] + (out[0] < 0 ? 0.05 : bx[2] - bx[0]), bx[3]] : [bx[0], out[1] < 0 ? bx[1] : bx[3] - 0.05, bx[2], out[1] < 0 ? bx[1] + 0.05 : bx[3]]];
          for (const e of edges) {
            if (F.railing === 'metal') { this.box(bld, e[0], e[1], e[2], e[3], z + 1.05, z + 1.1, frameM); const n = Math.max(2, Math.round(Math.max(e[2] - e[0], e[3] - e[1]) / 0.5)); for (let k = 0; k <= n; k++) { const f0 = k / n; const px = e[0] + (e[2] - e[0]) * f0, py = e[1] + (e[3] - e[1]) * f0; this.box(bld, px - 0.02, py - 0.02, px + 0.02, py + 0.02, z + 0.22, z + 1.05, frameM); } }
            else this.box(bld, e[0], e[1], e[2], e[3], z + 0.22, z + 0.22 + rh, rail, F.railing !== 'cam');
          }
        }
      }
      if (F.cornice && !isCut) this.box(bld, -0.18, -0.18, W + 0.18, D + 0.18, z + h - 0.05, z + h + 0.12, accM);
      // Çekirdek (merdiven/asansör)
      for (const p of f.coreParts) if (p.kind === 'stair' || p.kind === 'elevator') {
        const r = p.rect;
        if (isCut || i === floorsShown - 1) this.box(bld, r[0], r[1], r[2], r[3], z + 0.25, z + (isCut ? 1.2 : h), this.mat(p.kind === 'stair' ? '#c9cfd9' : '#9aa6ba'));
      }
      // Kesit katında duvar tutamaçları (sürüklenebilir)
      if (isCut && top.wallHandles) {
        const hm = this.mat('#c8a25a', { emissive: '#7a5a1c', emissiveIntensity: 0.4 });
        for (const h of top.wallHandles) {
          const w = h.wall, t2 = 0.09;
          const r = w.axis === 'x' ? [w.pos - t2, w.span[0] + 0.15, w.pos + t2, w.span[1] - 0.15] : [w.span[0] + 0.15, w.pos - t2, w.span[1] - 0.15, w.pos + t2];
          const m = this.box(bld, r[0], r[1], r[2], r[3], z + 0.25, z + 1.65, hm, false);
          // Dokunmatikte parmakla tutulabilsin diye görünmez, daha geniş seçim hacmi
          const pad = 0.35;
          const pr = w.axis === 'x' ? [w.pos - pad, r[1], w.pos + pad, r[3]] : [r[0], w.pos - pad, r[2], w.pos + pad];
          const pm = this.box(bld, pr[0], pr[1], pr[2], pr[3], z + 0.25, z + 2.2, this._pickM = this._pickM || new this.T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), false);
          if (m && pm) { const hd = { ...h, bld, z: z + 1.0 }; m.userData.handle = hd; pm.userData.handle = hd; pm.userData.visual = m; (this.handles = this.handles || []).push(pm); }
        }
      }
      // Kesit katında iç bölmeler ve mobilya
      if (isCut) {
        const rooms = model.rooms[i] || {};
        const inner = this.mat('#f7f5f0');
        for (const res of Object.values(rooms)) {
          if (!res || !res.ok) continue;
          for (const r of res.rooms) {
            if (r.outside) continue;
            for (const p of r.pieces) {
              const th = 0.05;
              for (const [x0, y0, x1, y1] of [[p[0], p[1] - th, p[2], p[1] + th], [p[0], p[3] - th, p[2], p[3] + th], [p[0] - th, p[1], p[0] + th, p[3]], [p[2] - th, p[1], p[2] + th, p[3]]]) this.box(bld, x0, y0, x1, y1, z + 0.25, z + 1.4, inner, false);
              this.box(bld, p[0] + 0.05, p[1] + 0.05, p[2] - 0.05, p[3] - 0.05, z + 0.25, z + 0.27, this.mat(['banyo', 'wc', 'mutfak'].includes(r.kind) ? '#dfe7ea' : r.kind === 'hol' || r.kind === 'antre' ? '#e8e1d3' : '#d9c3a1'), false);
            }
            for (const it of r.furniture || []) this.furniture3d(bld, it, z + 0.27);
          }
        }
        for (const u of f.units) if (u.commercial) for (const p of u.pieces) this.box(bld, p[0] + 0.05, p[1] + 0.05, p[2] - 0.05, p[3] - 0.05, z + 0.25, z + 0.27, this.mat('#e9e2d4'), false);
      }
      z += h;
    }
    // Çatı
    if (floorsShown === model.floors.length) this.roof(bld, W, D, z, F, model.roofSlope || 0.33);
    return z;
  }

  /** Peyzaj: parsel önünde yol + kaldırım, bahçede ağaçlar (deterministik yerleşim) */
  landscape(model) {
    const T = this.T;
    const blds = model.buildings || [model];
    const ang = blds[0].angle;
    const ca = Math.cos(-ang), sa = Math.sin(-ang);
    const toF = (p) => [p[0] * ca - p[1] * sa, p[0] * sa + p[1] * ca];
    const P = model.parcel.map(toF);
    const minX = Math.min(...P.map((p) => p[0])), maxX = Math.max(...P.map((p) => p[0])), minY = Math.min(...P.map((p) => p[1]));
    const g = new T.Group(); g.rotation.y = ang; this.root.add(g);
    const asphalt = new T.MeshStandardMaterial({ color: '#4b4e52', roughness: 0.95, map: this.noiseTex('#4b4e52', 0.25, 20) });
    const walk = new T.MeshStandardMaterial({ color: '#c9c4b8', roughness: 0.9, map: this.noiseTex('#c9c4b8', 0.2, 20, 'stone') });
    this.box(g, minX - 40, minY - 10, maxX + 40, minY - 2.5, -0.04, 0.0, asphalt, false);
    this.box(g, minX - 40, minY - 2.5, maxX + 40, minY, -0.04, 0.15, walk, false);
    // bina oturumları (çerçevede)
    const fps = blds.map((b) => { const o = toF(b.origin); return [o[0] - 2, o[1] - 2, o[0] + b.W + 2, o[1] + b.D + 2]; });
    const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const trunk = new T.MeshStandardMaterial({ color: '#5b4632', roughness: 1 });
    const leaf = new T.MeshStandardMaterial({ color: '#4f7a3a', roughness: 1 });
    const cen = P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
    let k = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (Math.abs(a[1] - minY) < 0.5 && Math.abs(b[1] - minY) < 0.5) continue; // ön cephe boyunca ağaç yok
      for (let t = 3; t < L - 2; t += 7) {
        let p = [a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L];
        const d = [cen[0] - p[0], cen[1] - p[1]], dl = Math.hypot(...d) || 1;
        p = [p[0] + (d[0] / dl) * 1.6, p[1] + (d[1] / dl) * 1.6];
        if (!inside(p, P) || fps.some((f) => p[0] > f[0] && p[0] < f[2] && p[1] > f[1] && p[1] < f[3])) continue;
        const h = 3.2 + ((k++ * 37) % 10) / 10;
        this.box(g, p[0] - 0.12, p[1] - 0.12, p[0] + 0.12, p[1] + 0.12, 0, h, trunk);
        const s = new T.Mesh(new T.IcosahedronGeometry(1.4 + ((k * 13) % 5) / 10, 1), leaf);
        s.position.set(p[0], h + 0.6, -p[1]); s.castShadow = true; g.add(s);
      }
    }
  }

  roof(bld, W, D, z, F, slope) {
    const T = this.T;
    const roofM = this.mat(F.roof === 'flat' ? '#c9c6bd' : F.style === 'akdeniz' || F.style === 'klasik' ? '#b4583a' : '#4a4f57', { side: T.DoubleSide });
    this.box(bld, 0, 0, W, D, z, z + 0.25, this.mat('#d7d4cc'));
    if (F.roof === 'flat') {
      const p = 0.2, ph = 1.0;
      for (const [x0, y0, x1, y1] of [[0, 0, W, p], [0, D - p, W, D], [0, 0, p, D], [W - p, 0, W, D]]) this.box(bld, x0, y0, x1, y1, z + 0.25, z + 0.25 + ph, this.mat(F.wall));
      return;
    }
    const o = 0.5, x0 = -o, y0 = -o, x1 = W + o, y1 = D + o, zb = z + 0.25;
    const alongX = W >= D;
    const span = alongX ? (y1 - y0) : (x1 - x0);
    const rise = (span / 2) * slope;
    const P = (x, y, h) => new T.Vector3(x, h, -y);
    let tris = [];
    if (F.roof === 'gable') {
      if (alongX) {
        const ym = (y0 + y1) / 2;
        tris = [[P(x0, y0, zb), P(x1, y0, zb), P(x1, ym, zb + rise)], [P(x0, y0, zb), P(x1, ym, zb + rise), P(x0, ym, zb + rise)], [P(x0, y1, zb), P(x0, ym, zb + rise), P(x1, ym, zb + rise)], [P(x0, y1, zb), P(x1, ym, zb + rise), P(x1, y1, zb)]];
        // alınlıklar
        const gm = this.mat(F.wall, { side: T.DoubleSide });
        for (const x of [0, W]) this.tri(bld, [P(x, 0, zb), P(x, D, zb), P(x, D / 2, zb + (D / 2) * slope)], gm);
      } else {
        const xm = (x0 + x1) / 2;
        tris = [[P(x0, y0, zb), P(xm, y0, zb + rise), P(xm, y1, zb + rise)], [P(x0, y0, zb), P(xm, y1, zb + rise), P(x0, y1, zb)], [P(x1, y0, zb), P(x1, y1, zb), P(xm, y1, zb + rise)], [P(x1, y0, zb), P(xm, y1, zb + rise), P(xm, y0, zb + rise)]];
        const gm = this.mat(F.wall, { side: T.DoubleSide });
        for (const y of [0, D]) this.tri(bld, [P(0, y, zb), P(W, y, zb), P(W / 2, y, zb + (W / 2) * slope)], gm);
      }
    } else {
      // kırma çatı: mahya uzun eksen boyunca
      if (alongX) {
        const ym = (y0 + y1) / 2, r0 = x0 + span / 2, r1 = x1 - span / 2;
        const a = P(Math.min(r0, r1), ym, zb + rise), b = P(Math.max(r0, r1), ym, zb + rise);
        tris = [[P(x0, y0, zb), P(x1, y0, zb), b], [P(x0, y0, zb), b, a], [P(x1, y1, zb), P(x0, y1, zb), a], [P(x1, y1, zb), a, b], [P(x0, y1, zb), P(x0, y0, zb), a], [P(x1, y0, zb), P(x1, y1, zb), b]];
      } else {
        const xm = (x0 + x1) / 2, r0 = y0 + span / 2, r1 = y1 - span / 2;
        const a = P(xm, Math.min(r0, r1), zb + rise), b = P(xm, Math.max(r0, r1), zb + rise);
        tris = [[P(x1, y0, zb), P(x1, y1, zb), b], [P(x1, y0, zb), b, a], [P(x0, y1, zb), P(x0, y0, zb), a], [P(x0, y1, zb), a, b], [P(x0, y0, zb), P(x1, y0, zb), a], [P(x1, y1, zb), P(x0, y1, zb), b]];
      }
    }
    for (const tr of tris) this.tri(bld, tr, roofM);
  }
  tri(parent, pts, m) {
    const T = this.T;
    const g = new T.BufferGeometry().setFromPoints(pts);
    g.setIndex([0, 1, 2]);
    g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); // yol izleyici tüm geometrilerde uv bekler
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, m);
    mesh.castShadow = true;
    parent.add(mesh);
  }

  /** Kamera: 'iso' | 'S' | 'N' | 'W' | 'E' | 'top' (bina yerel yönleri) */
  setView(name = 'iso') {
    const T = this.T;
    if (!this.bounds || !T) return;
    const { W, D, H } = this.bounds;
    const m = this.model;
    const c = (x, y) => { const ca = Math.cos(m.angle), sa = Math.sin(m.angle); return [m.origin[0] + x * ca - y * sa, m.origin[1] + x * sa + y * ca]; };
    const ctr = c(W / 2, D / 2);
    const target = new T.Vector3(ctr[0], H / 2, -ctr[1]);
    const R = Math.max(W, D, H) * 2.2 + 12;
    const dirs = { iso: [-0.75, -1, 0.75], S: [0, -1, 0.15], N: [0, 1, 0.15], W: [-1, 0, 0.15], E: [1, 0, 0.15], top: [0.001, -0.001, 1] };
    const d = dirs[name] || dirs.iso;
    const ca = Math.cos(m.angle), sa = Math.sin(m.angle);
    const wx = d[0] * ca - d[1] * sa, wy = d[0] * sa + d[1] * ca;
    const len = Math.hypot(wx, wy, d[2]);
    this.camera.position.set(target.x + (wx / len) * R, target.y + (d[2] / len) * R, target.z - (wy / len) * R);
    this.controls.target.copy(target);
    this.controls.update();
    this.sunTarget = target;
    this.applySun();
  }

  /** Gerçek güneş yönü: d = [doğu(x), kuzey(y), yukarı] çizim koordinatında; null → stüdyo ışığı */
  setSun(d) { this.sunDir = d; if (this.sun) this.applySun(); }
  applySun() {
    const t = this.sunTarget; if (!t) return;
    const d = this.sunDir;
    if (d) { this.sun.position.set(t.x + d[0] * 130, Math.max(2, t.y + d[2] * 130), t.z - d[1] * 130); this.sun.intensity = d[2] > 0.02 ? 1.8 : 0; }
    else { this.sun.position.set(t.x - 60, 90, t.z + 50); this.sun.intensity = 1.6; }
    this.sun.target.position.copy(t);
    this.sun.target.updateMatrixWorld();
  }
}
