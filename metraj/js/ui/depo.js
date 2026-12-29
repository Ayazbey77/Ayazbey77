/** Cihaz içi depolama: IndexedDB; açılamazsa bellek (kullanıcıya bildirilir). Hiçbir veri dışarı gönderilmez. */
let db = null; export const depoDurum = { kalici: false, neden: '' };
const bellek = { proje: new Map(), sonuc: new Map(), cizim: new Map() };
const DEPO = ['proje', 'sonuc', 'cizim'];
export async function depoAc() {
  try {
    db = await new Promise((c, r) => {
      const z = setTimeout(() => r(new Error('zaman aşımı')), 4000), i = indexedDB.open('ayaz-metraj', 1);
      i.onupgradeneeded = () => { for (const d of DEPO) i.result.createObjectStore(d); };
      i.onsuccess = () => { clearTimeout(z); c(i.result); }; i.onerror = () => { clearTimeout(z); r(i.error); }; i.onblocked = () => r(new Error('kilitli'));
    });
    db.onversionchange = () => db.close(); depoDurum.kalici = true;
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) { db = null; depoDurum.kalici = false; depoDurum.neden = String(e?.message || e); }
}
const bekle = (tx) => new Promise((c, r) => { tx.oncomplete = () => c(); tx.onerror = tx.onabort = () => r(tx.error || new Error('kayıt başarısız')); });
const iste = (q) => new Promise((c, r) => { q.onsuccess = () => c(q.result); q.onerror = () => r(q.error); });
/** islemler: [depo, anahtar, değer | undefined (sil)] – tek işlemde, ya hepsi ya hiçbiri */
async function yaz(islemler) {
  if (!db) { for (const [d, k, v] of islemler) v === undefined ? bellek[d].delete(k) : bellek[d].set(k, structuredClone(v)); return; }
  const tx = db.transaction([...new Set(islemler.map((i) => i[0]))], 'readwrite'), b = bekle(tx);
  try { for (const [d, k, v] of islemler) v === undefined ? tx.objectStore(d).delete(k) : tx.objectStore(d).put(v, k); } catch (e) { b.catch(() => {}); try { tx.abort(); } catch { /* bitti */ } throw e; }
  return b;
}
const oku = async (d, k) => (db ? iste(db.transaction(d).objectStore(d).get(k)) : structuredClone(bellek[d].get(k)));
const agir = ({ satirlar, uyarilar, eksikler, ...r }) => r;
const baslik = (p) => ({ ...p, dosyalar: p.dosyalar.map(agir) });
export const projeListe = async () => (db ? await iste(db.transaction('proje').objectStore('proje').getAll()) : [...bellek.proje.values()]).sort((a, b) => b.degisme - a.degisme);
export async function projeYukle(id) {
  const p = await oku('proje', id); if (!p) return null;
  const son = await Promise.all(p.dosyalar.map((d) => oku('sonuc', `${id}/${d.anahtar}`)));
  p.dosyalar = p.dosyalar.map((d, i) => ({ ...d, ...(son[i] || { satirlar: [], uyarilar: [{ seviye: 'hata', mesaj: 'Dosyanın sonucu cihazda bulunamadı. Dosyayı yeniden yükleyin.' }], eksikler: [{ kalem: 'dosya', neden: `${d.ad}: sonuç kaybolmuş`, kilit: true }] }) }));
  return p;
}
export const projeYaz = (p) => yaz([['proje', p.id, baslik(p)]]);
const sonucIs = (p, d) => ['sonuc', `${p.id}/${d.anahtar}`, { satirlar: d.satirlar, uyarilar: d.uyarilar, eksikler: d.eksikler }];
export const projeTumYaz = (p) => yaz([['proje', p.id, baslik(p)], ...p.dosyalar.map((d) => sonucIs(p, d))]);
export const dosyaYaz = (p, d) => yaz([['proje', p.id, baslik(p)], sonucIs(p, d), ['cizim', `${p.id}/${d.anahtar}`, undefined]]);
export const dosyaSil = (p, anahtar) => yaz([['proje', p.id, baslik(p)], ['sonuc', `${p.id}/${anahtar}`, undefined], ['cizim', `${p.id}/${anahtar}`, undefined]]);
export async function projeSil(p) { await yaz([['proje', p.id, undefined], ...p.dosyalar.flatMap((d) => [['sonuc', `${p.id}/${d.anahtar}`, undefined], ['cizim', `${p.id}/${d.anahtar}`, undefined]])]); }

let son = null; // son çizim bellekte tutulur
export async function cizimYaz(p, anahtar, cizim) { const k = `${p.id}/${anahtar}`; son = [k, cizim]; await yaz([['cizim', k, cizim]]); }
export async function cizimOku(p, anahtar) { const k = `${p.id}/${anahtar}`; if (son?.[0] === k) return son[1]; const c = await oku('cizim', k); if (c) son = [k, c]; return c || null; }
