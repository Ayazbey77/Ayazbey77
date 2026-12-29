/** Türkçe sayı yazma ve okuma */
const NF = (a, b = a) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: a, maximumFractionDigits: b });
const f2 = NF(2), f0 = NF(0), fs = NF(0, 3);
export const miktarYaz = (v, birim) => (v === null || v === undefined || !Number.isFinite(v) ? 'okunamadı' : `${birim === 'adet' ? fs.format(v) : f2.format(v)} ${birim}`);
export const paraYaz = (v) => `${f2.format(v)} ₺`;
export const say = (v) => f0.format(v);
export const duz = (v) => fs.format(v);
export const tarihYaz = (t) => (t ? new Date(t).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
export const zamanYaz = (t) => (t ? new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * '1.500' = 1500 · '1.500,50' · '1500,5' · '1500.50' kabul edilir. Belirsiz veya bozuk yazım reddedilir.
 * -> { deger: number|null (boş), hata: string|null }
 */
export function sayiOku(metin) {
  const s = String(metin ?? '').replace(/₺/g, '').replace(/[\s\u00a0]+/g, '');
  if (!s) return { deger: null, hata: null };
  const red = (hata) => ({ deger: null, hata });
  if (/^[-−]/.test(s)) return red('Eksi değer olmaz.');
  if (/[^\d.,]/.test(s)) return red('Yalnız rakam, nokta ve virgül yazın.');
  let d = null;
  if (/^[1-9]\d{0,2},\d{3}$/.test(s)) return red(`“${s}” iki türlü okunur. Binler için ${s.replace(',', '.')}, kesir için ${s.replace(/0+$/, '').replace(/,$/, '')} yazın.`);
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) d = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+(,\d+)?$/.test(s)) d = s.replace(',', '.');
  else if (/^\d+\.\d+$/.test(s)) d = s;
  if (d === null) return red('Sayı anlaşılamadı. Örnek: 1.500,50');
  const v = Number(d);
  if (!(v < 1e12)) return red('Sayı çok büyük.');
  if (v === 0) return red('Sıfırdan büyük olmalı.');
  return { deger: v, hata: null };
}
