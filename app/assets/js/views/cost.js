import { esc, fmt, download, slug } from '../ui/dom.js';
import { projectCost, investmentScenarios, computeZoning, rulesFor } from '../engine.js';
import { sectionHead, kv, notesHtml } from './common.js';

export const bottomBar = true;
const TABS = [['metraj', 'Metraj'], ['maliyet', 'Yaklaşık maliyet'], ['yatirim', 'Müteahhitlik ve yatırım']];
const tl = (v) => (v === null || v === undefined ? '—' : `${fmt(v, 0)} ₺`);

export function render(ctx) {
  const p = ctx.p;
  const tab = ctx.route.params.tab || 'metraj';
  const pc = projectCost(p);
  if (!pc) return `${sectionHead('Metraj ve maliyet')}<div class="empty">Önce geçerli bir imar hesabı ve kat planı oluşturun (<a href="#/kurgu">yapı kurgusu</a>).</div>`;
  const z = computeZoning(p).results;
  const { q, cost } = pc;
  const prices = (p.cost && p.cost.prices) || {};
  let body = '';
  if (tab === 'metraj') {
    let g = '';
    body = `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kalem</th><th class="r">Miktar</th><th>Birim</th><th>Dayanak / varsayım</th></tr></thead><tbody>
    ${q.items.map((it) => { const head = it.group !== g ? `<tr class="sum"><td colspan="4">${esc(it.group)}</td></tr>` : ''; g = it.group; return `${head}<tr><td>${esc(it.label)}</td><td class="r"><b>${fmt(it.qty, it.unit === 'adet' ? 0 : 2)}</b></td><td>${esc(it.unit)}</td><td class="muted">${esc(it.note)}</td></tr>`; }).join('')}
    </tbody></table></div>
    ${notesHtml(q.assumptions.map((t) => ({ level: 'info', text: t })))}
    <div class="row-between"><a href="#/mevzuat" class="btn btn-sm">Metraj varsayımlarını düzenle</a><button class="btn btn-sm" data-act="csv">CSV olarak indir</button></div>`;
  }
  if (tab === 'maliyet') {
    const oh = p.cost && p.cost.overheadRatio !== undefined && p.cost.overheadRatio !== '' ? p.cost.overheadRatio : rulesFor(p).get('qty.overheadRatio');
    body = `<p class="hint">Malzeme ve işçilik birim fiyatlarını kendi teklif/piyasa verilerinize göre girin (₺, KDV hariç önerilir). Uygulama hazır fiyat varsaymaz; fiyatı girilmeyen kalem toplama katılmaz ve aşağıda listelenir.</p>
    <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kalem</th><th class="r">Miktar</th><th>Malzeme ₺/birim</th><th>İşçilik ₺/birim</th><th class="r">Tutar</th></tr></thead><tbody>
    ${cost.lines.map((l) => `<tr><td>${esc(l.label)} <span class="muted">(${esc(l.unit)})</span></td><td class="r">${fmt(l.qty, l.unit === 'adet' ? 0 : 1)}</td>
      <td><input class="inp" type="number" min="0" step="any" data-price="${l.code}:mat" value="${esc(prices[l.code]?.mat ?? '')}"></td>
      <td><input class="inp" type="number" min="0" step="any" data-price="${l.code}:lab" value="${esc(prices[l.code]?.lab ?? '')}"></td>
      <td class="r">${l.priced ? tl(l.total) : '<span class="muted">fiyat yok</span>'}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="grid2"><label class="lbl">Genel gider oranı (%)<input class="inp" type="number" min="0" max="100" step="0.5" data-oh value="${esc(Math.round(oh * 1000) / 10)}"></label><div></div></div>
    <div class="stats">
      <div class="stat"><span>Malzeme</span><b>${tl(cost.mat)}</b></div>
      <div class="stat"><span>İşçilik</span><b>${tl(cost.lab)}</b></div>
      <div class="stat"><span>Genel gider</span><b>${tl(cost.overhead)}</b></div>
      <div class="stat"><span>Tahmini toplam</span><b>${tl(cost.total)}</b><small>${cost.complete ? 'Tüm kalemler fiyatlı' : 'Eksik fiyat var'}</small></div>
      <div class="stat"><span>m² maliyeti</span><b>${cost.perM2 ? tl(cost.perM2) : '—'}</b><small>${fmt(z.grossConstructionEstimate, 0)} m² brüt inşaat</small></div>
    </div>
    ${cost.missing.length ? notesHtml([{ level: 'warn', text: `Fiyatı girilmeyen ${cost.missing.length} kalem toplama dahil değil: ${cost.missing.join(', ')}.` }]) : ''}
    ${notesHtml([{ level: 'info', text: 'Tesisat, asansör, peyzaj, proje ve harç giderleri bu tahmine dahil değildir. Taşıyıcı sistem miktarları statik proje olmadan kesin değildir.' }])}`;
  }
  if (tab === 'yatirim') {
    const inv = investmentScenarios(p);
    const ip = (p.invest && p.invest.prices) || {};
    const shares = (p.invest && p.invest.shares) || [0.4, 0.5, 0.6];
    const sel = Math.min(Number(ctx.route.params.s || 1), inv.scenarios.length - 1);
    const hasPrice = num(ip.konut) !== null || num(ip.dukkan) !== null;
    body = `<div class="grid3">
      <label class="lbl">Konut satış fiyatı (₺/m², ortak alanlı brüt)<input class="inp" type="number" min="0" step="any" data-ip="konut" value="${esc(ip.konut ?? '')}"></label>
      <label class="lbl">Dükkan satış fiyatı (₺/m²)<input class="inp" type="number" min="0" step="any" data-ip="dukkan" value="${esc(ip.dukkan ?? '')}"></label>
      <label class="lbl">Arsa sahibi payı senaryoları (%)<input class="inp" data-shares value="${esc(shares.map((s) => Math.round(s * 100)).join(', '))}"></label></div>
    ${!hasPrice ? '<div class="alert alert-info">Gelir hesabı için satış birim fiyatlarını girin. Fiyat varsayılmaz.</div>' : ''}
    ${!inv.costComplete ? notesHtml([{ level: 'warn', text: 'Maliyet sekmesinde tüm birim fiyatlar girilmediği için kâr hesaplanmıyor.' }]) : ''}
    <h3 class="h3">Senaryo karşılaştırması</h3>
    <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th></th>${inv.scenarios.map((s, i) => `<th><button class="link" data-sc="${i}">Arsa payı %${Math.round(s.landShare * 100)}</button>${i === sel ? ' ●' : ''}</th>`).join('')}</tr></thead><tbody>
      <tr><th>Toplam satış değeri</th>${inv.scenarios.map((s) => `<td>${tl(s.total)}</td>`).join('')}</tr>
      <tr><th>Arsa sahibine düşen</th>${inv.scenarios.map((s) => `<td>${tl(s.land)} <span class="muted">(gerçekleşen %${fmt(s.landRatio * 100, 1)})</span></td>`).join('')}</tr>
      <tr><th>Müteahhit satış geliri</th>${inv.scenarios.map((s) => `<td>${tl(s.contractor)}</td>`).join('')}</tr>
      <tr><th>Tahmini inşaat maliyeti</th>${inv.scenarios.map((s) => `<td>${tl(s.cost)}</td>`).join('')}</tr>
      <tr class="gov"><th>Tahmini kâr</th>${inv.scenarios.map((s) => `<td>${s.profit === null ? '—' : tl(s.profit)}${s.margin !== null ? ` <span class="muted">(%${fmt(s.margin * 100, 1)})</span>` : ''}</td>`).join('')}</tr>
    </tbody></table></div>
    <h3 class="h3">Bağımsız bölüm listesi ve paylaşım – arsa payı %${Math.round(inv.scenarios[sel].landShare * 100)}</h3>
    <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>No</th><th>Kat</th><th>Tip</th><th class="r">Brüt (m²)</th><th class="r">Değer</th><th>Hak sahibi</th></tr></thead><tbody>
    ${inv.scenarios[sel].units.map((u) => `<tr><td>${esc(u.no)}</td><td>${esc(u.floor)}</td><td>${esc(u.type)}</td><td class="r">${fmt(u.area)}</td><td class="r">${tl(u.value)}</td><td>${u.owner === 'arsa' ? '<span class="chip chip-doc">Arsa sahibi</span>' : '<span class="chip chip-user">Müteahhit</span>'}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="hint">Dağıtım, değer payı hedefe en yakın olacak şekilde kurallı olarak yapılır; sözleşmedeki gerçek paylaşım taraflarca belirlenir.</p>`;
  }
  return `${sectionHead('Metraj, maliyet ve yatırım', `Seçili kat planı alternatifinden türetilmiş yaklaşık değerler · ${fmt(z.grossConstructionEstimate, 0)} m² brüt inşaat`)}
  <div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>${body}`;
}
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.tab) ctx.go('metraj', { tab: t.dataset.tab });
    if (t.dataset.sc !== undefined) ctx.go('metraj', { tab: 'yatirim', s: t.dataset.sc });
    if (t.dataset.act === 'csv') {
      const pc = projectCost(ctx.p);
      const rows = [['Grup', 'Kalem', 'Miktar', 'Birim', 'Dayanak'], ...pc.q.items.map((i) => [i.group, i.label, String(i.qty).replace('.', ','), i.unit, i.note])];
      download(`${slug(ctx.p.name)}-metraj.csv`, '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv');
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.price) {
      const [code, k] = t.dataset.price.split(':');
      ctx.store.update((d) => { d.cost = d.cost || {}; d.cost.prices = d.cost.prices || {}; const pr = { ...(d.cost.prices[code] || {}) }; if (t.value === '') delete pr[k]; else pr[k] = Math.max(0, Number(t.value)); d.cost.prices[code] = pr; }, { label: 'birim fiyat' });
    }
    if (t.dataset.oh !== undefined) ctx.store.update((d) => { d.cost = d.cost || {}; d.cost.overheadRatio = t.value === '' ? '' : Math.max(0, Number(t.value)) / 100; });
    if (t.dataset.ip) ctx.store.update((d) => { d.invest = d.invest || {}; d.invest.prices = { ...(d.invest.prices || {}), [t.dataset.ip]: t.value === '' ? null : Math.max(0, Number(t.value)) }; });
    if (t.dataset.shares !== undefined) {
      const arr = t.value.split(/[,; ]+/).map((s) => Number(s.replace(',', '.')) / 100).filter((x) => x > 0 && x < 1).slice(0, 6);
      if (arr.length) ctx.store.update((d) => { d.invest = d.invest || {}; d.invest.shares = arr; });
    }
  });
}
void kv;
