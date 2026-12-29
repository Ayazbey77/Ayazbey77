/** Okuma işini yürütür: önce module worker, olmazsa blob worker, o da olmazsa ana sayfa. İptal edilen okumanın geç gelen sonucu yok sayılır. */
let sira = 0, etkin = null;
const URL_ = new URL('../isci.js', import.meta.url).href;
function isciAc(yap) {
  return new Promise((c, r) => {
    let w; try { w = yap(); } catch (e) { r(e); return; }
    const z = setTimeout(() => { w.terminate(); r(new Error('işçi başlamadı')); }, 12000);
    w.onmessage = (e) => { if (e.data?.tip === 'hazir') { clearTimeout(z); w.onerror = null; c(w); } };
    w.onerror = (e) => { e.preventDefault?.(); clearTimeout(z); w.terminate(); r(new Error(e.message || 'işçi açılamadı')); };
  });
}
async function isci() {
  try { return await isciAc(() => new Worker(URL_, { type: 'module' })); } catch { /* korumalı alan */ }
  const b = URL.createObjectURL(new Blob([`import ${JSON.stringify(URL_)};`], { type: 'text/javascript' }));
  try { return await isciAc(() => new Worker(b, { type: 'module' })); } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(b), 20000); }
}
export function iptal() { if (!etkin) return; const e = etkin; etkin = null; e.w?.terminate(); e.red(Object.assign(new Error('Okuma durduruldu'), { name: 'AbortError' })); }
const KESILDI = 'Okuma yarıda kesildi. Telefonun belleği yetmemiş olabilir: diğer uygulamaları kapatıp yeniden deneyin ya da projeyi DXF olarak kaydettirip onu yükleyin.';
/** ops: { tur: 'statik'|'mimari'|null, baglam } */
export function dosyayiOku({ ad, bytes }, ilerleme, ops = {}) {
  iptal(); const is = ++sira;
  return new Promise((coz, red) => {
    const ben = etkin = { is, red, w: null }, gecerli = () => etkin === ben;
    const bitir = (f, v) => { if (!gecerli()) return; etkin = null; ben.w?.terminate(); f(v); };
    const calistir = (tip, mesaj, aktar) => new Promise((c, r) => {
      isci().then((w) => {
        if (!gecerli()) { w?.terminate(); return; }
        if (!w) { r(Object.assign(new Error('işçi yok'), { iscisiz: true })); return; }
        ben.w = w; const kapat = (f, v) => { if (!gecerli()) return; w.terminate(); ben.w = null; f(v); };
        w.onmessage = ({ data }) => { if (data.is !== is || !gecerli()) return; if (data.tip === 'ilerleme') ilerleme(data.p); else if (data.tip === 'sonuc') kapat(c, data.d); else if (data.tip === 'hata') kapat(r, new Error(data.mesaj)); };
        w.onerror = (e) => { e.preventDefault?.(); kapat(r, new Error(KESILDI)); };
        w.postMessage({ tip, is, ...mesaj }, aktar);
      }, r);
    });
    (async () => {
      const dwg = String.fromCharCode(...new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength))) === 'AC10';
      try {
        let dosya = { ad, bytes };
        if (dwg) dosya = await calistir('hazirla', { dosya }, [bytes]); // çeviri ayrı ve kısa ömürlü işçide
        if (!gecerli()) return;
        bitir(coz, await calistir('oku', { dosya, ops }, dosya.bytes ? [dosya.bytes.buffer ?? dosya.bytes] : []));
      } catch (e) {
        if (!e.iscisiz) throw e;
        const { dosyaOku } = await import('../core/okuyucu.js');
        bitir(coz, await dosyaOku({ ad, bytes }, (p) => gecerli() && ilerleme(p), { ...ops, durdu: () => !gecerli() }));
      }
    })().catch((e) => bitir(red, e));
  });
}
