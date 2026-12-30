/**
 * Cephe alanı tek yerden okunur: dış sıva, mantolama ve cephe boyası aynı alanı kullanır.
 * Kaynak ekOku'nun cephe satırlarıdır (balkonsuz bina dış çevresi × yükseklik - cephe boşlukları); merdiven kol ölçüsü de oradan gelir.
 * -> { cephe: Map('blok|kat' -> Satir), basamak: Map('blok|kat' -> Satir[]) }
 */
import { ekOku } from './ek.js';
const bellek = new WeakMap();
export const cepheAnahtar = (blok, kat) => `${blok ?? ''}|${kat}`;
export function cepheOku(flat) {
  if (bellek.has(flat)) return bellek.get(flat);
  const o = { cephe: new Map(), basamak: new Map() };
  for (const s of ekOku(flat).satirlar) {
    const k = cepheAnahtar(s.blok, s.kat);
    if (s.kalem === 'cephe.boya' || (s.kalem === 'cephe.mantolama' && !o.cephe.has(k))) o.cephe.set(k, s);
    else if (s.kalem === 'basamak') (o.basamak.get(k) || o.basamak.set(k, []).get(k)).push(s);
  }
  bellek.set(flat, o); return o;
}
