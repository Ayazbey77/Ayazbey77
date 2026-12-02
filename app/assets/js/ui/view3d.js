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
    const loop = () => { if (this.disposed) return; this.controls.update(); this.renderer.render(this.scene, this.camera); this.raf = requestAnimationFrame(loop); };
    loop();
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
    const T = this.T;
    this.root.clear();
    this.mats = new Map();
    const F = model.facade;
    // Zemin: parsel ve yaklaşma sınırı (dünya koordinatı)
    if (model.parcel && model.parcel.length >= 3) {
      const sh = new T.Shape(model.parcel.map((p) => new T.Vector2(p[0], p[1])));
      const g = new T.ShapeGeometry(sh);
      g.rotateX(-Math.PI / 2);
      const m = new T.Mesh(g, this.mat('#cfdcb8'));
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
      const ground = new T.Mesh(new T.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), this.mat('#e4e7dc'));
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
    const wallM = this.mat(F.wall), accM = this.mat(F.accent), frameM = this.mat(F.frame, { roughness: 0.5 });
    const glassM = this.mat('#8fb5d3', { transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.3 });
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
            for (const it of r.furniture || []) { const b = it.body; this.box(bld, b[0], b[1], b[2], b[3], z + 0.27, z + 0.27 + (FURN_H[it.key] || 0.6), this.mat(it.key.startsWith('bed') ? '#ffffff' : it.key === 'sofa' || it.key === 'armchair' ? '#7d8aa0' : '#b9a07c')); }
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
    const R = Math.max(W, D, H) * 1.9 + 10;
    const dirs = { iso: [-0.75, -1, 0.75], S: [0, -1, 0.15], N: [0, 1, 0.15], W: [-1, 0, 0.15], E: [1, 0, 0.15], top: [0.001, -0.001, 1] };
    const d = dirs[name] || dirs.iso;
    const ca = Math.cos(m.angle), sa = Math.sin(m.angle);
    const wx = d[0] * ca - d[1] * sa, wy = d[0] * sa + d[1] * ca;
    const len = Math.hypot(wx, wy, d[2]);
    this.camera.position.set(target.x + (wx / len) * R, target.y + (d[2] / len) * R, target.z - (wy / len) * R);
    this.controls.target.copy(target);
    this.controls.update();
    this.sun.position.set(target.x - 60, 90, target.z + 50);
    this.sun.target.position.copy(target);
    this.sun.target.updateMatrixWorld();
  }
}
