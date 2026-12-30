/** Kesitlerden kat kotları ve döşeme kalınlığı. Yazılı kot + ölçü (dimension) + katman yazısı birbirini doğrulamalıdır. */
import { sade, icinde } from './ortak.js';

const KOT = /^([+\-±]?\d+[.,]\d{1,2})\s*(?:\(|$)/;
export const kotOku = (s) => { const m = KOT.exec(s.trim()); return m ? Number(m[1].replace('±', '').replace(',', '.')) : null; };

/** b = 1 cm'nin çizim birimi. -> { kotlar:[{ad, kot, doseme}], sap, tavanSiva, icSiva, kirisler:Set } */
export function kesitOku(paftalar, yazi, olculer, b) {
  const sev = new Map(), adli = []; let sap = false, tavanSiva = false, icSiva = false, baPerde = null;
  for (const pf of paftalar) {
    const Y = yazi.filter((t) => icinde(pf.kutu, t.x, t.y)), D = olculer.filter((d) => icinde(pf.kutu, d.x1, d.y1) && d.val > 0);
    for (const t of Y) { if (/\bSAP\b/.test(t.S)) sap = true; if (/TAVAN SIVA/.test(t.S)) tavanSiva = true; const pr = /(?:B\.? ?A\.?|BETONARME) PERDE(?:.*?(\d{2}) ?CM)?/.exec(t.S); if (pr) baPerde = { kal: pr[1] ? +pr[1] : baPerde?.kal ?? null }; if (/IC SIVA|^SIVA$/.test(t.S)) icSiva = true; }
    const kot = Y.map((t) => ({ t, k: kotOku(t.S) })).filter((q) => q.k !== null && /[+\-±]|\(/.test(q.t.S));
    const ad = Y.filter((t) => /DOSEME USTU|TEMEL USTU/.test(t.S) && !/ASANSOR|MERDIVEN/.test(t.S));
    const s = new Map(); // kot -> ad kümesi
    // her kot yazısı bir ada verilir (en yakın çiftten başlayarak); 'temel altı' gibi komşu adlar da sıraya girer
    const cift = []; for (const a of Y.filter((t) => /KOTU\b|USTU?$/.test(t.S))) for (const q of kot) { const e = Math.hypot((q.t.x - a.x) * 0.3, q.t.y - a.y); if (e < 150 * b) cift.push([e, a, q]); }
    // kot yazısı ada göre hep aynı yanda durur: önce yaygın kayma bulunur, sonra ona en yakın çift seçilir
    const say = new Map(); for (const [, a, q] of cift) { const v = Math.round((q.t.y - a.y) / (5 * b)); say.set(v, (say.get(v) || 0) + 1); }
    let kay = 0, cok = 0; for (const [v, n] of say) { const m = n + (say.get(v - 1) || 0) + (say.get(v + 1) || 0); if (m > cok || (m === cok && Math.abs(v) < Math.abs(kay))) { cok = m; kay = v; } }
    for (const c of cift) c[0] = Math.hypot((c[2].t.x - c[1].x) * 0.3, c[2].t.y - c[1].y - kay * 5 * b);
    cift.sort((p, q) => p[0] - q[0]); const kul = new Set();
    for (const [, a, q] of cift) { if (kul.has(a) || kul.has(q)) continue; kul.add(a).add(q); adli.push({ ad: a.S, kot: q.k }); if (ad.includes(a)) (s.get(q.k) || s.set(q.k, new Set()).get(q.k)).add(a.S); }
    if (!s.size) continue;
    // düşey ölçü uçlarından kot 0'ın çizimdeki yüksekliği (oylama)
    const uc = []; for (const o of D) if (Math.abs(((o.rot % 180) + 180) % 180 - 90) < 1) { const h = o.val / b; if (h >= 5 && Math.abs(Math.abs(o.y1 - o.y2) / b - h) < 1) uc.push({ alt: Math.min(o.y1, o.y2), ust: Math.max(o.y1, o.y2), h }); }
    const oy = new Map(); for (const u of uc) for (const e of [u.alt, u.ust]) for (const k of s.keys()) { const v = Math.round((e - k * 100 * b) / b); oy.set(v, (oy.get(v) || 0) + 1); }
    let y0 = null, en = 0; for (const [v, n] of oy) { const m = n + (oy.get(v + 1) || 0) + (oy.get(v - 1) || 0); if (m > en) { en = m; y0 = v * b; } }
    // kot yazılarının yüksekliği ile kabaca tutmalı
    const ky = kot.filter((q) => s.has(q.k)).map((q) => q.t.y - q.k * 100 * b);
    if (y0 !== null && (en < 4 || !ky.some((v) => Math.abs(v - y0) < 80 * b))) y0 = null;
    const tabanYaz = y0 ?? null;
    for (const [k, adlar] of s) {
      const o = sev.get(k) || sev.set(k, { kot: k, adlar: new Set(), olcu: new Set(), yaziKal: new Set(), kiris: new Set() }).get(k);
      for (const a of adlar) o.adlar.add(a);
      if (tabanYaz === null) continue;
      const yk = tabanYaz + k * 100 * b;
      for (const u of uc) {
        // döşeme altından başlayan 15-60 cm'lik ölçü = kiriş sarkması
        if (u.h >= 15 && u.h <= 80 && [...o.olcu, ...o.yaziKal, 10, 12, 15, 20].some((d) => Math.abs(u.ust - (yk - d * b)) < 1.2 * b) && uc.some((q) => Math.abs(q.alt - u.ust) < b && Math.abs(q.ust - yk) < 1.5 * b)) o.kiris.add(Math.round(u.h));
        if (Math.abs(u.ust - yk) < 2 * b && u.h >= 8 && u.h <= 32 && !kot.some((q) => Math.abs((k - q.k) * 100 - u.h) < 0.6)) o.olcu.add(Math.round(u.h));
        for (const k2 of s.keys()) { const net = (k - k2) * 100 - u.h; if (k > k2 && net >= 8 && net <= 32 && Math.abs(u.alt - (tabanYaz + k2 * 100 * b)) < 2 * b && Math.abs(u.ust - (yk - net * b)) < 2 * b) o.olcu.add(Math.round(net)); }
      }
    }
    if (tabanYaz !== null) for (const t of Y) {
      const m = /(\d{1,2})\s*CM\.?\s*(?:B\.?\s?A\.?|BETONARME)?\s*DOSEME/.exec(t.S) || /DOSEME\s*\(?(\d{1,2})\s*CM/.exec(t.S); if (!m) continue;
      let enk = null, d = Infinity; for (const k of s.keys()) { const f = (tabanYaz + k * 100 * b - t.y) / b; if (f > -12 && f < d) { d = f; enk = k; } }
      if (enk !== null && d < 110) sev.get(enk).yaziKal.add(+m[1]);
    }
  }
  return { kotlar: [...sev.values()].sort((p, q) => p.kot - q.kot), adli, sap, tavanSiva, icSiva, baPerde };
}

/**
 * Kat döşeme kotundan net duvar yüksekliği adayları. İlk aday kullanılır, diğerleri seçenektir.
 * -> { aday: [{ kat, d, H, etiket }], neden: null | 'şüphe', kesin }  ya da { aday: [], neden }
 */
export function netYukseklik(kesit, kot) {
  if (!kesit || !kesit.kotlar.length) return { aday: [], neden: 'Bu bloğun kesitinde okunabilen kat kotu bulunamadı; kat yüksekliği yazılı değil' };
  const v = (n) => n.toFixed(2).replace('.', ','), dos = kesit.kotlar, neden = [], aday = [];
  if (!dos.some((q) => Math.abs(q.kot - kot) < 0.011)) neden.push(`Plandaki ${v(kot)} kotu kesitteki kat kotları arasında yok; plandaki kot kullanıldı`);
  const ust = dos.filter((q) => q.kot > kot + 1.8 && [...q.adlar].some((a) => /DOSEME/.test(a)));
  if (!ust.length) return { aday: [], neden: 'Bu katın üstündeki döşeme kotu kesitte yazılı değil' };
  const yakin = ust.filter((q) => q.kot - ust[0].kot < 1.3);
  if (yakin.length > 1) neden.push(`Üst katta birden çok döşeme kotu var (${yakin.map((q) => v(q.kot)).join(' / ')}); en alttaki ${v(ust[0].kot)} kullanıldı`);
  for (const u of yakin) {
    const kat = Math.round((u.kot - kot) * 100) / 100, o = [...u.olcu].sort((p, q) => p - q), y = [...u.yaziKal].sort((p, q) => p - q), hepsi = [...new Set([...y, ...o])];
    // yazılı katman kalınlığı esastır; birden çok yazı varsa ölçüyle tutan seçilir
    const sec = y.length === 1 ? y[0] : y.find((q) => o.includes(q)) ?? y[0] ?? o[0];
    if (sec === undefined) { if (u === ust[0]) neden.push(`${v(u.kot)} kotundaki döşemenin kalınlığı kesitte yazmıyor; kot farkının tamamı alındı`); aday.push({ kat, d: 0, H: kat, etiket: `Yükseklik ${v(kat)} m (döşeme düşülmeden)` }); continue; }
    if (u === ust[0] && hepsi.length > 1) neden.push(`${v(u.kot)} kotundaki döşeme kesitte ${y.length ? `${y.join(' ve ')} cm yazılmış` : ''}${y.length && o.length ? ', ' : ''}${o.length ? `${o.join(' ve ')} cm ölçülendirilmiş` : ''}; ${sec} cm kullanıldı`);
    for (const d of [sec, ...hepsi.filter((q) => q !== sec)]) aday.push({ kat, d: d / 100, H: Math.round((kat - d / 100) * 100) / 100, etiket: `Net yükseklik ${v(kat - d / 100)} m (kot farkı ${v(kat)}, döşeme ${d} cm)` });
  }
  return { aday, neden: neden.join('. ') || null, kesin: !neden.length, kiris: [...ust[0].kiris] };
}
/** Çatı katı duvar yüksekliği: merdiven evi döşemesi yazılıysa ona kadar, yoksa çatı döşemesi ile mahya arasının ortalaması */
export function catiYukseklik(kesit, kot) {
  const v = (n) => n.toFixed(2).replace('.', ','), dos = (kesit?.kotlar || []).filter((q) => [...q.adlar].some((a) => /DOSEME/.test(a))), k = kot ?? dos.at(-1)?.kot;
  if (k === undefined) return { aday: [], neden: 'Çatı katının döşeme kotu kesitte yazılı değil' };
  const bul = (r) => (kesit.adli || []).filter((q) => r.test(q.ad) && q.kot > k + 1).map((q) => q.kot).sort((x, y) => x - y)[0], me = bul(/MERDIVEN EVI/), ma = bul(/MAHYA/), y2 = (n) => Math.round(n * 100) / 100, aday = [];
  if (me !== undefined) aday.push({ kat: y2(me - k), d: 0, H: y2(me - k), etiket: `Yükseklik ${v(me - k)} m (merdiven evi döşemesine kadar)` });
  if (ma !== undefined) aday.push({ kat: y2((ma - k) / 2), d: 0, H: y2((ma - k) / 2), etiket: `Ortalama yükseklik ${v((ma - k) / 2)} m (mahya yüksekliğinin yarısı)` }, { kat: y2(ma - k), d: 0, H: y2(ma - k), etiket: `Yükseklik ${v(ma - k)} m (mahyaya kadar)` });
  if (!aday.length) return { aday, kot: k, neden: 'Çatı katının üst kotu (mahya ya da merdiven evi) kesitte yazılı değil' };
  return { aday, kot: k, neden: me !== undefined ? `Çatı katı duvarı ${v(k)} kotundan ${v(me)} merdiven evi döşeme kotuna kadar alındı; döşeme kalınlığı düşülmedi` : `Çatı eğimli; duvar yüksekliği ${v(k)} döşeme kotu ile ${v(ma)} mahya kotu arasının yarısı alındı`, kiris: [] };
}
