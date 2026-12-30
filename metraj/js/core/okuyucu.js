/**
 * Dosya -> proje düzenleyicisi. Worker'da ve Node'da çalışır.
 *   dosyaOku({ad, bytes}, ilerleme) -> Dosya   (tek dosya; hata fırlatmaz, hatayı Dosya içinde taşır)
 *   birlestir(dosyalar, onaylar)    -> tek proje görünümü (iki kez toplama ve blok adedi burada çözülür)
 *   projeOku([{ad, bytes}], ilerleme) -> ikisi birden
 *
 * Dosya = { anahtar, sha, ad, boyut, tur: 'statik'|'mimari'|'karma'|'taninmadi'|'okunamadi', blok, adet (null = soru yanıtlanmadı),
 *           kopyaPafta, satirlar, uyarilar, eksikler, sayim, katlar, bloklar, cizim }
 */
import { parseDxf, flatten } from './dxf.js';
import { dwgToDxf, isDwg } from './dwg.js';
import { KALEM, KALEMLER } from './kalemler.js';
import { paftaBul, kutuIcinde } from '../statik/paftalar.js';
import { blokAlanlari } from './referans.js';

const YAPISAL = /^(beton|kalip|demir)\.(?!grobeton)/;
/** ek.js kapsamı: kesit, çatı ve doğrama yazılarından çıkan işler */
const EK = /^(hafriyat|yalitim|cephe|cati|korkuluk|denizlik|esik|basamak|riht)(\.|$)|^duvar\.(parapet|bahce)$|^tavan\.asma$|^beton\.grobeton$/;
const kapsam = (r) => KALEMLER.map((k) => k.id).filter((id) => r.test(id));
export const OKUYUCULAR = [
  { id: 'beton', ad: 'Beton ve kalıp', tur: 'statik', kalemler: kapsam(/^(beton|kalip)\.(?!grobeton)/), al: async () => (await import('../statik/beton.js')).betonKalipOku },
  { id: 'demir', ad: 'Demir', tur: 'statik', kalemler: kapsam(/^demir\./), al: async () => (await import('../statik/demir.js')).demirOku },
  { id: 'mimari', ad: 'Mimari', tur: 'mimari', kalemler: KALEMLER.map((k) => k.id).filter((id) => !YAPISAL.test(id) && !EK.test(id)), al: async () => (await import('../mimari/mimari.js')).mimariOku },
  { id: 'ek', ad: 'Hafriyat, yalıtım, cephe ve çatı', tur: 'mimari', kalemler: kapsam(EK), baglamli: true, al: async () => (await import('../mimari/ek.js')).ekOku },
];
/** Yapıda her zaman bulunan taşıyıcı kalemler: çizimde çıkmazsa eksik sayılır. Diğerleri yalnız bilgi olarak bildirilir. */
const CEKIRDEK = new Set(['beton.kolon', 'beton.kiris', 'beton.doseme', 'beton.temel', 'kalip.kolon', 'kalip.kiris', 'kalip.doseme', 'kalip.temel', 'demir.ince', 'demir.kalin']);
const ZARARSIZ = new Set(['HATCH', 'POINT', 'VIEWPORT', 'ATTDEF']);
const ODA = /SALON|MUTFAK|BANYO|YATAK ODASI|ANTRE|BALKON|(^|\s)WC(\s|$)|KOR[İI]DOR|YA[ŞS]AM ALANI/;
const EN_AZ_ODA = 20; // yalnız statik paftası da olan dosyada aranır: kalıp planında da birkaç oda adı bulunur
const MIMARI_BASLIK = /(KAT[Iİ]?|[ÇC]ATI|ZEM[İI]N|BODRUM|VAZ[İI]YET)\s*PLANI|M[İI]MAR[İI]\s*PROJE/;
const buyuk = (s) => String(s).toLocaleUpperCase('tr');
const say = (n) => n.toLocaleString('tr-TR');
export const mb = (n) => (n / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' MB';

/** Katları alttan üste sıralamak için sayı. Bilinmeyen ad en sonda kalır. */
export function katSirasi(kat) {
  if (!kat) return 999;
  const s = buyuk(kat), n = Number((s.match(/\d+/) || [0])[0]);
  if (/TEMEL|RADYE/.test(s)) return -100;
  if (/BODRUM/.test(s)) return -(n || 1);
  if (/ZEM[İI]N/.test(s)) return 0;
  if (/ASMA/.test(s)) return 0.5;
  if (/NORMAL/.test(s) || (/KAT/.test(s) && n)) return n || 1;
  if (/TERAS/.test(s)) return 90;
  if (/[ÇC]ATI/.test(s)) return 95;
  return 200;
}
/** Statik ve mimari aynı katı farklı yazar ("1.NORMAL KAT" / "1. KAT"); tek ada indirir. Tanınmayan ad olduğu gibi kalır. */
export function katNorm(kat) {
  if (!kat) return kat ?? null;
  const s = buyuk(kat).replace(/\s+/g, ' ').trim(), n = s.match(/^(\d+)\s*\.?\s*(BODRUM|NORMAL)?\s*(KAT[Iİ]?)?$/);
  if (n && (n[2] || n[3])) return n[2] === 'BODRUM' ? (n[1] === '1' ? 'BODRUM KAT' : `${n[1]}. BODRUM KAT`) : `${n[1]}. NORMAL KAT`;
  const t = s.match(/^(BODRUM|ZEM[İI]N|[ÇC]ATI|ASMA|TERAS)( KAT[Iİ]?)?$/); if (!t) return kat;
  return /^ZEM/.test(t[1]) ? 'ZEMİN KAT' : /^.ATI/.test(t[1]) ? 'ÇATI KATI' : `${t[1]} KAT`;
}
export const blokNorm = (b) => buyuk(b ?? '').replace(/BLOK/g, '').replace(/[\s._-]+/g, '');

/* ---- parmak izi ---- */
function sha256js(b) {
  const K = [], H = []; let c = 2;
  while (K.length < 64) { let asal = true; for (let i = 2; i * i <= c; i++) if (c % i === 0) { asal = false; break; } if (asal) { const f = (x) => ((x - Math.floor(x)) * 4294967296) | 0; if (H.length < 8) H.push(f(Math.sqrt(c))); K.push(f(Math.cbrt(c))); } c++; }
  const n = b.length, L = ((n + 8) >> 6) * 64 + 64, w = new Int32Array(64), son = new Uint8Array(L - (n & ~63)); son.set(b.subarray(n & ~63)); son[n & 63] = 128;
  const dv = new DataView(son.buffer); dv.setUint32(son.length - 8, Math.floor(n / 536870912)); dv.setUint32(son.length - 4, (n << 3) >>> 0);
  const r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < L; o += 64) {
    const ic = o < (n & ~63), v = ic ? b : son, q = ic ? o : o - (n & ~63);
    for (let i = 0; i < 16; i++) w[i] = (v[q + i * 4] << 24) | (v[q + i * 4 + 1] << 16) | (v[q + i * 4 + 2] << 8) | v[q + i * 4 + 3];
    for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = (w[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + w[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0; }
    let [A, B, C, D, E, F, G, I] = H;
    for (let i = 0; i < 64; i++) { const t1 = (I + (r(E, 6) ^ r(E, 11) ^ r(E, 25)) + ((E & F) ^ (~E & G)) + K[i] + w[i]) | 0, t2 = ((r(A, 2) ^ r(A, 13) ^ r(A, 22)) + ((A & B) ^ (A & C) ^ (B & C))) | 0; I = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0; }
    [A, B, C, D, E, F, G, I].forEach((x, i) => { H[i] = (H[i] + x) | 0; });
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
export async function sha256(b) {
  const s = globalThis.crypto?.subtle;
  if (!s) return sha256js(b); // http üzerinden açılınca crypto.subtle yoktur
  return [...new Uint8Array(await s.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export { sha256js as _sha256js };

/* ---- dosya türü ---- */
/** null = kabul; yazı = kullanıcıya gösterilecek ret nedeni */
export function dosyaReddi(ad, b) {
  const uz = (ad.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
  const bas = String.fromCharCode(...b.subarray(0, 64));
  if (bas.startsWith('%PDF') || uz === 'pdf') return 'PDF okunmaz: ölçüler PDF içinde kesin olarak bulunmaz. Aynı projenin DWG veya DXF dosyasını yükleyin.';
  if (!b.length) return 'Dosya boş. Dosya bulutta duruyorsa önce telefona indirin.';
  if (isDwg(b) || bas.startsWith('AutoCAD Binary DXF')) return null;
  if (/^(\uFEFF|ï»¿)?\s*(999\r?\n[^\r\n]*\r?\n\s*)*(0\s*\r?\n\s*SECTION|999)/.test(bas)) return null;
  if (bas.startsWith('PK')) return 'Bu bir ZIP dosyası. İçindeki DWG veya DXF dosyasını çıkarıp onu yükleyin.';
  return 'Bu dosya DWG veya DXF değil. Projeyi çizen bürodan DWG veya DXF isteyin.';
}

/* ---- görüntüleyici için sade çizim ---- */
export function cizimSadelestir(prims) {
  let a = Infinity, b = Infinity;
  const nk = (x, y) => { if (x < a) a = x; if (y < b) b = y; };
  let n = 0;
  const yay = (t) => Math.max(2, Math.ceil(Math.abs(t) / (Math.PI / 8)));
  const tara = (p) => (((p.a1 - p.a0) % 360) + 360) % 360 || 360;
  for (const p of prims) {
    if (p.t === 'L') { nk(p.x1, p.y1); n++; } else if (p.t === 'P') { nk(p.pts[0][0], p.pts[0][1]); n += p.pts.length; if (p.bulges) for (const q of p.bulges) if (q) n += yay(4 * Math.atan(q)); }
    else if (p.t === 'C') { nk(p.x, p.y); n += 16; } else if (p.t === 'A') { nk(p.x, p.y); n += yay(tara(p) * Math.PI / 180); }
  }
  if (!Number.isFinite(a)) { a = 0; b = 0; }
  const seg = new Float32Array(n * 4), tx = [], ts = []; let i = 0;
  const ekle = (x1, y1, x2, y2) => { seg[i++] = x1 - a; seg[i++] = y1 - b; seg[i++] = x2 - a; seg[i++] = y2 - b; };
  const ark = (cx, cy, r, t0, t) => { const k = yay(t); let x = cx + r * Math.cos(t0), y = cy + r * Math.sin(t0); for (let j = 1; j <= k; j++) { const u = t0 + (t * j) / k, X = cx + r * Math.cos(u), Y = cy + r * Math.sin(u); ekle(x, y, X, Y); x = X; y = Y; } };
  for (const p of prims) {
    if (p.t === 'L') ekle(p.x1, p.y1, p.x2, p.y2);
    else if (p.t === 'P') {
      const m = p.pts.length, son = p.closed ? m : m - 1;
      for (let j = 0; j < son; j++) {
        const [x1, y1] = p.pts[j], [x2, y2] = p.pts[(j + 1) % m], q = p.bulges ? p.bulges[j] : 0;
        if (!q) { ekle(x1, y1, x2, y2); continue; }
        const t = 4 * Math.atan(q), d = Math.hypot(x2 - x1, y2 - y1); if (!d) continue;
        const r = d / 2 / Math.sin(t / 2), h = r * Math.cos(t / 2), cx = (x1 + x2) / 2 - (h * (y2 - y1)) / d, cy = (y1 + y2) / 2 + (h * (x2 - x1)) / d;
        ark(cx, cy, Math.abs(r), Math.atan2(y1 - cy, x1 - cx), t);
      }
    } else if (p.t === 'C') ark(p.x, p.y, p.r, 0, 2 * Math.PI);
    else if (p.t === 'A') ark(p.x, p.y, p.r, p.a0 * Math.PI / 180, tara(p) * Math.PI / 180);
    else if (p.t === 'T' && p.h > 0) { tx.push(p.x - a, p.y - b, p.h, p.rot * Math.PI / 180); ts.push(p.s.slice(0, 80)); }
  }
  return { ox: a, oy: b, seg: i === seg.length ? seg : seg.slice(0, i), tx: Float32Array.from(tx), ts };
}

/* ---- tek dosya ---- */
const BELLEK = 'Cihazın belleği bu dosyaya yetmedi. Diğer uygulamaları kapatıp yeniden deneyin ya da projeyi CAD programında DXF olarak kaydettirip DXF dosyasını yükleyin.';
export const hataYazisi = (e) => { const m = String(e?.message || e); return e instanceof RangeError || /memory|alloc|out of bounds|array buffer|invalid array length|Aborted/i.test(m) ? BELLEK : m; };
/**
 * Dosyayı okumaya hazırlar: parmak izi, tür denetimi, DWG -> DXF. Tarayıcıda kendi kısa ömürlü işçisinde çalışır; işçi kapanınca çeviricinin belleği boşalır.
 * -> { ad, bytes, on: { sha, boyut, dwg, kod, hata, ret } }
 */
export async function hazirla({ ad, bytes }, adim = async () => {}) {
  if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
  await adim('dosya');
  const on = { sha: await sha256(bytes), boyut: bytes.length, dwg: isDwg(bytes), kod: 0, hata: null, ret: dosyaReddi(ad, bytes) };
  if (on.ret || !on.dwg) return { ad, bytes: on.ret ? null : bytes, on };
  await adim('dwg');
  try { const r = await dwgToDxf(bytes); on.kod = r.warningCode; bytes = r.dxf; if (bytes.byteLength !== bytes.buffer.byteLength) bytes = bytes.slice(); } catch (e) { on.hata = hataYazisi(e); bytes = null; }
  return { ad, bytes, on };
}
const nefes = () => new Promise((r) => setTimeout(r, 0));

function blokBul(flat, ad) {
  const m = new Map();
  for (const p of flat.prims) if (p.t === 'T') { const q = buyuk(p.s).match(/^\s*([A-ZÇĞİÖŞÜ]\d?|\d{1,2})\s*[-.]?\s*BLOK\s*$/); if (q) m.set(q[1], (m.get(q[1]) || 0) + 1); }
  const f = buyuk(ad).replace(/[_\s]+/g, ' ').match(/(?:^|[^A-ZÇĞİÖŞÜ0-9])([A-ZÇĞİÖŞÜ]\d?|\d{1,2})[ -]*BLOK/);
  if (m.size === 1) return [...m.keys()][0];
  return f && (!m.size || m.has(f[1])) ? f[1] : null;
}

/** secenekler: [{etiket, miktar, formul} | {etiket, yok:true}] */
export function secenekTemizle(l) {
  const o = (Array.isArray(l) ? l : []).filter((q) => q && (q.yok === true || (Number.isFinite(q.miktar) && q.miktar > 0))).slice(0, 12).map((q) => ({ etiket: String(q.etiket || (q.yok ? 'Bu eleman yok' : 'Seçenek')).slice(0, 200), miktar: q.yok ? 0 : q.miktar, formul: String(q.formul ?? '').slice(0, 2000), ...(q.yok ? { yok: true } : {}) }));
  return o.length ? o : null;
}
/** girdi: {etiket, birim, sabit, carpan, formul} ; miktar = sabit + carpan × değer */
export function girdiTemizle(g) {
  if (!g || !Number.isFinite(g.sabit ?? 0) || !Number.isFinite(g.carpan) || !g.carpan) return null;
  return { etiket: String(g.etiket || 'Ölçü').slice(0, 200), birim: String(g.birim || 'cm').slice(0, 10), sabit: g.sabit ?? 0, carpan: g.carpan, formul: String(g.formul ?? '').slice(0, 2000) };
}
/** Okuyucunun satırlarını sözleşmeye göre denetler; bozuk satır atılmaz, belirsiz yapılır. */
function satirDenetle(sonuc, okuyucu, anahtar, gorulen, uyarilar) {
  const out = []; let tekrar = 0, bozuk = 0;
  for (const s of sonuc.satirlar || []) {
    const r = { ...s, dosya: anahtar, ad: String(s.ad ?? '?'), kat: s.kat ?? null, blok: s.blok ?? null, formul: String(s.formul ?? '') };
    let id = `${anahtar}:${okuyucu.id}:${s.id}`; const belirsiz = (n) => { r.durum = 'belirsiz'; r.neden = r.neden ? `${r.neden}; ${n}` : n; };
    if (gorulen.has(id)) { let k = 2; while (gorulen.has(`${id}~${k}`)) k++; id = `${id}~${k}`; belirsiz('aynı eleman iki kez okundu'); tekrar++; }
    gorulen.add(id); r.id = id;
    if (r.miktar === undefined || Number.isNaN(r.miktar) || (typeof r.miktar === 'number' && !Number.isFinite(r.miktar))) r.miktar = null;
    if (!['kesin', 'uyarili', 'belirsiz'].includes(r.durum)) { belirsiz('okuma durumu bilinmiyor'); bozuk++; }
    if (r.durum !== 'belirsiz' && !(r.miktar > 0)) { belirsiz('miktar okunamadı'); bozuk++; }
    if (r.durum === 'belirsiz' && !r.neden) r.neden = 'miktar okunamadı';
    if (r.durum === 'uyarili' && !r.neden) r.neden = 'projede çelişki görüldü, projedeki değer kullanıldı';
    if (!(Array.isArray(r.kutu) && r.kutu.length === 4 && r.kutu.every(Number.isFinite))) r.kutu = null;
    const acik = r.durum !== 'kesin'; r.secenekler = acik ? secenekTemizle(r.secenekler) : null; r.girdi = acik ? girdiTemizle(r.girdi) : null; if (!r.secenekler) delete r.secenekler; if (!r.girdi) delete r.girdi;
    if (r.sorunGrubu) r.sorunGrubu = String(r.sorunGrubu); else delete r.sorunGrubu;
    out.push(r);
  }
  if (tekrar) uyarilar.push({ seviye: 'uyari', mesaj: `${okuyucu.ad}: ${tekrar} satır aynı kimlikle iki kez geldi, belirsiz sayıldı.` });
  if (bozuk) uyarilar.push({ seviye: 'uyari', mesaj: `${okuyucu.ad}: ${bozuk} satırın değeri geçersizdi, belirsiz sayıldı.` });
  return out;
}

/** Mimari okuyucunun statikten istediği tek bilgi: temel satırları */
export function baglamKur(dosyalar) {
  const D = dosyalar.find((d) => (d.tur === 'statik' || d.tur === 'karma') && d.satirlar.some((s) => s.kalem === 'beton.temel')); if (!D) return {};
  return { beton: { satirlar: D.satirlar.filter((s) => s.kalem === 'beton.temel' || s.kalem === 'kalip.temel').map(({ kalem, formul, blok, miktar, durum }) => ({ kalem, formul, blok: blok ?? D.blok, miktar, durum })) } };
}
export const baglamImza = (b) => (b?.beton ? b.beton.satirlar.map((s) => [s.kalem, s.blok, s.formul].join(':')).join('|') : '');
export async function dosyaOku(girdi, ilerleme = () => {}, { okuyucular = OKUYUCULAR, cizimli = true, durdu = () => false, tur: zorTur = null, baglam = {} } = {}) {
  const { ad } = girdi;
  const adim = async (asama, oran = null) => { ilerleme({ dosya: ad, asama, oran }); await nefes(); if (durdu()) throw Object.assign(new Error('Okuma durduruldu'), { name: 'AbortError' }); };
  const H = girdi.on ? girdi : await hazirla(girdi, adim), { sha, boyut } = H.on, anahtar = sha.slice(0, 16);
  let bytes = H.bytes instanceof ArrayBuffer ? new Uint8Array(H.bytes) : H.bytes; girdi.bytes = H.bytes = null; // büyük bayt dizisi elde tutulmaz
  const D = { anahtar, sha, ad, boyut, tur: 'okunamadi', blok: null, adet: 1, kopyaPafta: 0, okunma: null, satirlar: [], uyarilar: [], eksikler: [], sayim: {}, katlar: [], bloklar: [], alanlar: [], baglam: '', cizim: null };
  const hata = (mesaj, tur) => { D.tur = tur; D.uyarilar.push({ seviye: 'hata', mesaj }); D.eksikler.push({ kalem: 'dosya', neden: `${ad}: ${mesaj}`, kilit: true }); return D; };
  if (H.on.ret) return Object.assign(hata(H.on.ret, 'okunamadi'), { ret: true });
  if (H.on.hata) return hata(H.on.hata, 'okunamadi');

  let doc;
  try {
    {
      const warningCode = H.on.kod; if (warningCode) D.uyarilar.push({ seviye: 'uyari', mesaj: `DWG çevrilirken uyumsuzluk bulundu (kod ${warningCode}). Bazı nesneler eksik gelmiş olabilir; şüphede kalırsanız CAD programında DXF olarak kaydedip yeniden yükleyin.` });
    }
    await adim('dxf', 0);
    doc = parseDxf(bytes, (o) => ilerleme({ dosya: ad, asama: 'dxf', oran: o }));
    bytes = null;
  } catch (e) { if (e.name === 'AbortError') throw e; return hata(hataYazisi(e), 'okunamadi'); }

  await adim('pafta');
  let flat = flatten(doc, { dedupe: true });
  if (!flat.prims.length) return hata(flat.kagitUzayi ? 'Çizim yalnız kâğıt uzayında (layout) duruyor, model uzayı boş. Projeyi çizen bürodan model uzayında çizilmiş dosyayı isteyin.' : H.on.dwg ? 'Dosya açıldı ama içinden okunabilir nesne çıkmadı. Dosya hasarlı olabilir; bürodan yeniden isteyin veya CAD programında DXF olarak kaydettirin.' : 'Çizimde okunabilir nesne yok. Dosya boş veya hasarlı olabilir.', 'okunamadi');
  const paftalar = paftaBul(flat);
  let oda = 0, baslik = false; for (const p of flat.prims) if (p.t === 'T' && ODA.test(buyuk(p.s)) && !paftalar.some((k) => kutuIcinde(k.kutu, p.x, p.y))) oda++;
  if (!paftalar.length) baslik = flat.prims.some((p) => p.t === 'T' && MIMARI_BASLIK.test(buyuk(p.s)));
  const statik = zorTur ? zorTur === 'statik' : paftalar.length > 0, mimari = zorTur ? zorTur === 'mimari' : paftalar.length ? oda >= EN_AZ_ODA : oda > 0 || baslik;
  if (!statik && !mimari) return hata('Bu çizimde statik pafta başlığı (kalıp planı, kolon aplikasyon planı, kiriş açılımı, temel) veya mimari oda yazısı bulunamadı. Projenin türünü siz seçin.', 'taninmadi');
  D.tur = statik && mimari ? 'karma' : statik ? 'statik' : 'mimari';

  // kaynakla ilgili uyarılar
  const say5 = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => `${k} (${say(v)})`).join(', ');
  const okunmayan = Object.fromEntries(Object.entries(flat.okunmayan || {}).filter(([k]) => !ZARARSIZ.has(k)));
  if (Object.keys(okunmayan).length) D.uyarilar.push({ seviye: 'uyari', mesaj: `Çizimde okunmayan nesne türleri var: ${say5(okunmayan)}. Bunlarla çizilmiş eleman varsa metraja girmemiştir.` });
  if (flat.missing?.length) D.uyarilar.push({ seviye: 'uyari', mesaj: `${flat.missing.length} blok tanımı dosyada yok (${flat.missing.slice(0, 5).join(', ')}). Dış referans (XREF) olabilir; içlerindeki çizim okunmadı.` });
  if (flat.kagitUzayi > 200) D.uyarilar.push({ seviye: 'uyari', mesaj: `Kâğıt uzayında (layout) ${say(flat.kagitUzayi)} nesne var, okunmadı. Metraj yalnız model uzayındaki çizimden çıkar.` });
  if (flat.ustUste > 200) D.uyarilar.push({ seviye: 'bilgi', mesaj: `Üst üste iki kez çizilmiş ${say(flat.ustUste)} nesne bir kez sayıldı.` });
  const gizli = Object.values(flat.gizliKatman || {}).reduce((t, v) => t + v, 0);
  if (gizli >= 50) D.uyarilar.push({ seviye: 'uyari', mesaj: `Kapalı katmanlarda ${say(gizli)} nesne var, okunmadı: ${say5(flat.gizliKatman)}.` });

  if (statik) {
    D.blok = blokBul(flat, ad);
    D.kopyaPafta = flat.duplicates.length;
    if (D.kopyaPafta) D.adet = null; // kullanıcı yanıtlayana kadar genel toplam yok
  }
  const gorulen = new Set(), sayim = {}, katlar = new Set(), bloklar = new Set(), sonuclar = { beton: baglam.beton || null };
  if (mimari) D.baglam = baglamImza(baglam);
  for (const o of okuyucular.filter((x) => (x.tur === 'statik' ? statik : mimari))) {
    await adim(o.id);
    try {
      let oku;
      try { oku = await o.al(); } catch (e) { throw new Error(`okuma modülü yüklenemedi (${e?.message || e})`); }
      if (typeof oku !== 'function') throw new Error('okuma modülü eksik');
      const veri = o.tur === 'mimari' ? (statik ? flatten(doc, { dedupe: false }) : (flat = flatten(doc, { dedupe: false }))) : flat;
      const s = await (o.baglamli ? oku(veri, sonuclar) : oku(veri));
      if (!s || !Array.isArray(s.satirlar)) throw new Error('okuma sonucu geçersiz');
      sonuclar[o.id] = o.id === 'beton' ? { ...s, satirlar: s.satirlar.map((r) => ({ ...r, blok: r.blok ?? D.blok })) } : s;
      const satirlar = satirDenetle(s, o, anahtar, gorulen, D.uyarilar);
      for (const r of satirlar) D.satirlar.push(r);
      for (const u of s.uyarilar || []) D.uyarilar.push({ ...u, mesaj: String(u.mesaj) });
      for (const e of s.eksikler || []) D.eksikler.push({ kalem: e.kalem, neden: String(e.neden || 'okunamadı') });
      const var_ = new Set([...satirlar.map((r) => r.kalem), ...(s.eksikler || []).map((e) => e.kalem)]);
      for (const k of o.kalemler) if (CEKIRDEK.has(k) && !var_.has(k)) D.eksikler.push({ kalem: k, neden: `${KALEM.get(k).ad} çizimde bulunamadı`, bulunamadi: true });
      for (const [k, v] of Object.entries(s.sayim || {})) if (Number.isFinite(v)) sayim[k] = Math.max(sayim[k] || 0, v);
      for (const k of s.katlar || []) katlar.add(k);
      for (const b of s.bloklar || []) if (b) bloklar.add(b);
    } catch (e) {
      const m = hataYazisi(e);
      D.uyarilar.push({ seviye: 'hata', mesaj: `${o.ad} okunamadı: ${m}` });
      for (const k of o.kalemler) D.eksikler.push({ kalem: k, neden: `${o.ad} okunamadı: ${m}` });
    }
  }
  if (mimari) { try { D.alanlar = blokAlanlari(flat); } catch (e) { D.uyarilar.push({ seviye: 'uyari', mesaj: `Blok inşaat alanları okunamadı: ${e?.message || e}` }); } }
  D.sayim = sayim; D.katlar = [...katlar].sort((x, y) => katSirasi(x) - katSirasi(y)); D.bloklar = [...bloklar];
  if (cizimli) { await adim('goruntu'); D.cizim = cizimSadelestir(flat.prims); }
  return D;
}

/* ---- birleştirme ---- */
export const onayImza = (sha, s) => [sha, s.id, s.miktar, s.formul].join('|');

/** onaylar: { [satirId]: {miktar, not, tarih, imza} } – imzası tutmayan onay uygulanmaz, `dusenOnaylar` içinde bildirilir. */
export function birlestir(dosyalar, onaylar = {}) {
  const satirlar = [], yoklar = [], uyarilar = [], eksikler = [], sorular = [], cakismalar = [], alanlar = [], sayim = {}, katlar = new Set(), bloklar = new Set();
  const sahip = new Map(), gorulen = new Set(), kullanilan = new Set();
  const ikili = new Set();
  const sinif = (kalem) => (YAPISAL.test(kalem) ? 'S' : 'M');
  const tekil = [];
  for (const D of dosyalar) {
    if (gorulen.has(D.anahtar)) { uyarilar.push({ seviye: 'uyari', mesaj: `${D.ad} aynı dosyanın kopyası; ikinci kez toplanmadı.`, dosya: D.anahtar }); continue; }
    gorulen.add(D.anahtar); tekil.push(D);
  }
  const statikSay = tekil.filter((d) => d.tur === 'statik' || d.tur === 'karma').length;
  for (const D of tekil) {
    const adet = D.adet || 1, st = D.tur === 'statik' || D.tur === 'karma', cakisan = new Map();
    if (D.kopyaPafta && !D.adet) uyarilar.push({ seviye: 'uyari', dosya: D.anahtar, mesaj: `${D.ad}: Bu dosyada ${D.kopyaPafta} pafta iki kez konmuş. Kopya kabul edildi ve bir kez sayıldı. Aynısından ayrı bir blok daha varsa Dosyalar bölümünde blok adedini değiştirin.` });
    if (st && statikSay > 1 && !blokNorm(D.blok) && D.satirlar.some((s) => !s.blok)) sorular.push({ id: `${D.anahtar}:blok`, tur: 'blok', dosya: D.anahtar, mesaj: `${D.ad}: Birden çok statik dosya var, bu dosyanın blok adını yazın.` });
    for (const s of D.satirlar) {
      const blok = s.blok ?? D.blok ?? null, anah = `${sinif(s.kalem)}|${blokNorm(blok)}|${s.kalem}`;
      const once = sahip.get(anah);
      if (once === undefined) sahip.set(anah, D); else if (once !== D && once.tur !== D.tur) { ikili.add(`${KALEM.get(s.kalem)?.ad ?? s.kalem}: hem ${once.ad} hem ${D.ad} içinde var, ${once.ad} kullanıldı`); continue; }
      else if (once !== D) { const c = cakisan.get(anah) || { eski: once, blok, kalem: s.kalem, n: 0 }; c.n++; cakisan.set(anah, c); continue; }
      let r = { ...s, blok, kat: katNorm(s.kat) };
      const o = Object.hasOwn(onaylar, s.id) ? onaylar[s.id] : null;
      if (o && s.durum !== 'kesin' && o.imza === onayImza(D.sha, s)) { kullanilan.add(s.id); r = { ...r, asil: { miktar: s.miktar, neden: s.neden, formul: s.formul, durum: s.durum }, miktar: o.miktar, durum: 'onayli', not: o.not, tarih: o.tarih, onayGrubu: o.grup || null, formul: o.formul ? `${o.formul} (kullanıcı onayı: ${o.not})` : `kullanıcı onayı: ${o.not}` }; }
      if (o?.yok && r.durum === 'onayli') { yoklar.push({ ...r, yok: true, miktar: 0, formul: `kullanıcı: yok (${o.not})` }); if (blok) bloklar.add(blok); continue; }
      if (adet > 1) { r.carpan = adet; r.birBlok = r.miktar; if (r.miktar !== null) r.miktar *= adet; r.formul = `(${r.formul}) ×${adet} blok`; }
      satirlar.push(r); if (blok) bloklar.add(blok); if (r.kat) katlar.add(r.kat);
    }
    if (cakisan.size) {
      const eski = [...cakisan.values()][0], bl = [...new Set([...cakisan.values()].map((c) => c.blok || 'adsız'))].join(', ');
      cakismalar.push({ eski: eski.eski.anahtar, yeni: D.anahtar, blok: bl });
      const n = `${D.ad} ile ${eski.eski.ad} aynı bloğu (${bl}) içeriyor. İkinci dosya toplanmadı: birini silin veya blok adını düzeltin.`;
      uyarilar.push({ seviye: 'hata', mesaj: n, dosya: D.anahtar });
      for (const k of new Set([...cakisan.values()].map((c) => c.kalem))) eksikler.push({ kalem: k, neden: n, dosya: D.anahtar, kilit: true });
    }
    for (const u of D.uyarilar) uyarilar.push({ ...u, dosya: D.anahtar });
    if (!cakisan.size) for (const [k, v] of Object.entries(D.sayim)) sayim[k] = (sayim[k] || 0) + v * adet;
    for (const k of D.katlar) katlar.add(katNorm(k));
    for (const a of D.alanlar || []) if (!alanlar.some((x) => blokNorm(x.blok) === blokNorm(a.blok))) alanlar.push(a);
  }
  // Bir dosyada bulunamayan kalemi aynı bloğun başka dosyası veriyorsa eksik sayılmaz
  for (const D of tekil) for (const e of D.eksikler) {
    if (e.bulunamadi) { const v = sahip.get(`${sinif(e.kalem)}|${blokNorm(D.blok)}|${e.kalem}`); if (v && v !== D) continue; }
    eksikler.push({ ...e, dosya: D.anahtar, blok: D.blok });
  }
  for (const m of ikili) uyarilar.push({ seviye: 'bilgi', mesaj: m });
  const kaynakTur = { statik: tekil.some((d) => ['statik', 'karma'].includes(d.tur)), mimari: tekil.some((d) => ['mimari', 'karma'].includes(d.tur)) }, bilinen = new Set([...satirlar, ...yoklar, ...eksikler].map((s) => s.kalem));
  const yok = OKUYUCULAR.filter((o) => kaynakTur[o.tur]).flatMap((o) => o.kalemler).filter((k) => !bilinen.has(k)).map((k) => KALEM.get(k).ad);
  if (yok.length) uyarilar.push({ seviye: 'bilgi', mesaj: `Projede bulunamayan kalemler: ${yok.join(', ')}. Yapılacaksa Metraj ekranından elle ekleyin.` });
  const cakisanlar = new Set(cakismalar.map((c) => c.yeni)), kaynak = new Set(tekil.map((d) => d.anahtar).filter((k) => !cakisanlar.has(k)));
  const dusenOnaylar = Object.keys(onaylar).filter((id) => !kullanilan.has(id) && kaynak.has(id.split(':')[0]));
  return { satirlar, yoklar, uyarilar, eksikler, sorular, cakismalar, alanlar, sayim, dusenOnaylar, katlar: [...katlar].sort((x, y) => katSirasi(x) - katSirasi(y)), bloklar: [...bloklar].sort((x, y) => x.localeCompare(y, 'tr')) };
}

export async function projeOku(girdiler, ilerleme = () => {}, ops = {}) {
  const dosyalar = [], ham = girdiler.map((g) => ({ ad: g.ad, bytes: g.bytes }));
  const oku = (i) => dosyaOku({ ...ham[i] }, (p) => ilerleme({ ...p, sira: i + 1, toplam: girdiler.length }), { ...ops, baglam: baglamKur(dosyalar) });
  for (let i = 0; i < girdiler.length; i++) dosyalar.push(await oku(i));
  // Statik sonradan okunduysa mimari, temel ölçüleriyle yeniden okunur
  for (let i = 0; i < dosyalar.length; i++) if (dosyalar[i].tur === 'mimari' && dosyalar[i].baglam !== baglamImza(baglamKur(dosyalar))) dosyalar[i] = await oku(i);
  const cizim = {}; for (const d of dosyalar) { if (d.cizim) cizim[d.anahtar] = d.cizim; d.cizim = null; }
  return { dosyalar, ...birlestir(dosyalar), cizim };
}
