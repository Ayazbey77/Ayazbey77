import { esc, fmt, toast } from '../ui/dom.js';
import { computeZoning, computePlan, selectedAlternative, rulesFor, floorRooms, partySides, penthouseState } from '../engine.js';
import { val } from '../core/fields.js';
import { roomFacadeNeed } from '../core/floorplan.js';
import { drawFloor } from '../ui/draw.js';
import { sectionHead, notesHtml } from './common.js';
import { suggestMixes, mixLabel, distributeTargetMix } from '../core/advisor.js';
import { STRATEGY_LABEL } from '../core/floorplan.js';
import * as Villa from './villa.js';

export const stageTitle = 'Kat planı';
const RES_TYPES = ['1+0', '1+1', '2+1', '3+1', '4+1', '5+1'];
const OFF_TYPES = ['Ofis-S', 'Ofis-M', 'Ofis-L'];
const RES_PRESETS = [['2+1', '2+1'], ['1+1', '3+1'], ['1+1', '1+1', '2+1'], ['4+1'], ['2+1', '2+1', '2+1', '2+1'], ['1+1', '2+1', '2+1']];
const OFF_PRESETS = [['Ofis-L'], ['Ofis-M', 'Ofis-M'], ['Ofis-S', 'Ofis-S', 'Ofis-M'], ['Ofis-S', 'Ofis-S', 'Ofis-S', 'Ofis-S']];
let TYPES = RES_TYPES, PRESETS = RES_PRESETS;

// Karışım kimlikleri: 'typicalMix', 'groundMix' veya 'fm<N>' (N. kata özel dağılım → design.floorMixes[N])
function getMix(d, id) { if (id.startsWith('fm')) return ((d.design.floorMixes || {})[id.slice(2)] || null); return d.design[id]; }
function setMix(d, id, m) {
  if (id.startsWith('fm')) { d.design.floorMixes = { ...(d.design.floorMixes || {}) }; if (m && m.length) d.design.floorMixes[id.slice(2)] = m; else delete d.design.floorMixes[id.slice(2)]; }
  else d.design[id] = m;
}

function mixEditor(id, mix, rules, avail) {
  const count = (t) => mix.filter((x) => x === t).length;
  const sum = mix.reduce((a, t) => a + ((rules.unitType(t) || {}).targetGross || 0), 0);
  const fill = avail > 0 ? sum / avail : 0;
  const cls = !mix.length ? '' : fill > 1.12 ? 'bad-t' : fill < 0.72 ? 'warn-t' : 'ok-t';
  return `<div class="mix" data-mix="${id}">
    <div class="tbl-wrap"><table class="tbl compact mix-tbl"><thead><tr><th>Daire tipi</th><th>Katta adet</th><th>İstenen brüt m²</th><th>Aralık</th></tr></thead><tbody>
    ${TYPES.map((t) => { const u = rules.unitType(t); const n = count(t); return `<tr class="${n ? 'hl' : ''}"><td><span class="mini t-${esc(t.replace('+', ''))}">${esc(t)}</span></td>
      <td><div class="stepper"><button class="btn btn-xs" data-mixdec="${id}:${t}" aria-label="${esc(t)} azalt" ${n ? '' : 'disabled'}>−</button><b>${n}</b><button class="btn btn-xs" data-mixadd="${id}:${t}" aria-label="${esc(t)} ekle">+</button></div></td>
      <td>${u.commercial ? `<span class="muted">${esc(u.targetGross)} m² (parametre)</span>` : `<input class="inp-sm" type="number" min="20" max="1000" step="1" inputmode="numeric" data-utarget="${esc(t)}" value="${esc(u.targetGross)}" aria-label="${esc(t)} istenen m²">${u.custom ? ` <button class="btn btn-xs btn-ghost" data-utreset="${esc(t)}" title="Varsayılan ${u.baseTarget} m²">↺</button>` : ''}`}</td>
      <td class="muted xs">${u.minGross}–${u.maxGross} m²</td></tr>`; }).join('')}
    </tbody></table></div>
    <div class="mix-list">${mix.length ? mix.map((t, i) => `<span class="mix-chip t-${esc(t.replace('+', ''))}">${i + 1}. ${esc(t)}<button class="x" data-mixdel="${id}:${i}" aria-label="${esc(t)} kaldır">✕</button></span>`).join('') : '<span class="muted">Daire seçilmedi</span>'}</div>
    ${mix.length ? `<div class="hint">Katta <b>${mix.length} ${TYPES === OFF_TYPES ? 'birim' : 'daire'}</b> · istenen toplam <b>${fmt(sum, 0)} m²</b> / kullanılabilir ≈ ${fmt(avail, 0)} m² → <span class="${cls}">%${fmt(fill * 100, 0)} doluluk</span>${fill > 1.12 ? ' (sığmayabilir: adet veya m² azaltın)' : fill < 0.72 ? ' (daireler istenenden büyük çıkar)' : ''}</div>` : ''}
  </div>`;
}

export function render(ctx) {
  const p = ctx.p;
  if (p.buildingType === 'villa') return Villa.render(ctx, typeSwitch(p));
  const off = p.buildingType === 'ticari';
  TYPES = off ? OFF_TYPES : RES_TYPES; PRESETS = off ? OFF_PRESETS : RES_PRESETS;
  const z = computeZoning(p);
  if (!z.ok || !z.results.footprint) return `${sectionHead('Yapı kurgusu')}<div class="empty">Önce <a href="#/imar">imar hesabını</a> tamamlayın (geçerli bir bina oturumu gereklidir).</div>${notesHtml(z.notes.filter((n) => n.level === 'error'))}`;
  const r = z.results;
  const rules = rulesFor(p);
  const plan = computePlan(p);
  const alt = selectedAlternative(p);
  const core = plan.core;
  const avail = core ? r.footprint.width * r.footprint.depth - core.width * core.depth - core.width * core.hallDepth : 0;
  const sugg = core ? suggestMixes(avail, rules, { types: off ? OFF_TYPES : null, frontage: 2 * (r.footprint.width + r.footprint.depth) - core.width }) : [];
  const floorIdx = Math.min(Number(ctx.route.params.kat || (r.floors > 1 ? 1 : 0)), r.floors - 1);
  return `
  ${sectionHead('Yapı kurgusu', 'Yapı türünü, zemin kat kullanımını ve normal kat daire dağılımını seçin. Sistem kurguyu oluşturmadan önce değerlendirir, sığmayan veya verimsiz seçimlerde gerekçeli uyarı ve öneri sunar.')}
  ${typeSwitch(p)}
  <div class="info-band">Bina oturumu <b>${fmt(r.footprint.width)} × ${fmt(r.footprint.depth)} m</b> · ${r.floors} kat${r.basementCount ? ' + ' + r.basementCount + ' bodrum' : ''} · çekirdek ${core ? `${fmt(core.width)} × ${fmt(core.depth)} m (${core.elevator ? 'merdiven + asansör' : 'merdiven'}${core.secondStair ? ' + 2. merdiven' : ''})` : '—'} · daireler için kullanılabilir ≈ <b>${fmt(avail, 0)} m²</b>/kat</div>

  ${partyBox(p)}
  ${penthouseBox(p, r)}
  <div class="grid2">
    <div class="field"><label>Zemin kat kullanımı</label><div class="field-row"><select data-d="groundUse"><option value="konut" ${p.design.groundUse === 'konut' ? 'selected' : ''}>Konut</option><option value="ticari" ${p.design.groundUse === 'ticari' ? 'selected' : ''}>Ticari (dükkan) + konut girişi</option></select></div></div>
    ${p.design.groundUse === 'ticari' ? `<div class="field"><label>Dükkan sayısı</label><div class="field-row"><input type="number" min="1" max="12" step="1" data-d="shopCount" value="${esc(p.design.shopCount)}"></div><div class="hint">Asgari dükkan cephesi ${fmt(rules.get('shop.minWidth'))} m (parametre).</div></div>` : '<div></div>'}
  </div>

  ${off ? '' : targetMixBox(p, r, rules, avail)}
  <h3 class="h3">Normal kat ${off ? 'ofis' : 'daire'} dağılımı</h3>${off ? '<p class="hint">Ofis katlarında kat yüksekliği ' + fmt(rules.get('floor.officeHeight')) + ' m (parametre). Zemin katta dükkan seçilirse tek dükkan = showroom/mağaza.</p>' : ''}
  ${mixEditor('typicalMix', p.design.typicalMix, rules, avail)}
  <div class="presets"><span class="muted">Hızlı seçim:</span> ${PRESETS.map((m) => `<button class="btn btn-xs btn-ghost" data-preset="${m.join(',')}">${mixLabel(m)}</button>`).join('')}</div>
  ${p.design.groundUse === 'konut' ? `<label class="chk"><input type="checkbox" id="groundDiff" ${p.design.groundMix ? 'checked' : ''}> Zemin katta farklı daire dağılımı</label>${p.design.groundMix ? mixEditor('groundMix', p.design.groundMix, rules, avail) : ''}` : ''}

  ${sugg.length ? `<div class="box advisor"><b>Akıllı denge önerileri</b> <span class="muted">– kullanılabilir alana en iyi uyan karışımlar (doluluk = hedef alan toplamı / kullanılabilir alan)</span>
    <div class="sugg">${sugg.map((s) => `<button class="sugg-b" data-preset="${s.mix.join(',')}"><b>${mixLabel(s.mix)}</b><small>%${fmt(s.fill * 100, 0)} doluluk${s.facadeOk ? '' : ' · cephe yetersiz olabilir'}</small></button>`).join('')}</div></div>` : ''}

  ${plan.warnings && plan.warnings.length ? notesHtml(plan.warnings.map((t) => ({ level: 'warn', text: t }))) : ''}
  ${plan.errors && plan.errors.length ? notesHtml(plan.errors.map((t) => ({ level: 'error', text: t }))) : ''}
  ${!plan.ok && plan.rejected && plan.rejected.length ? notesHtml(plan.rejected.flatMap((x) => x.reasons).map((t) => ({ level: 'error', text: t }))) : ''}
  ${!plan.ok && p.design.floorMixes && Object.keys(p.design.floorMixes).length ? `<button class="btn" id="floorMixReset">Kata özel dağılımları kaldır</button>` : ''}

  ${plan.ok ? `<h3 class="h3">Yerleşim alternatifleri <span class="muted">(${plan.alternatives.length} geçerli)</span></h3>
  <div class="field-row"><label class="muted">Sırala:</label> <select data-altsort="1">${[['score', 'Puan'], ['units', 'Daire sayısı'], ['sellable', 'Satılabilir alan'], ['eff', 'Net/brüt verim']].map(([k, l]) => `<option value="${k}" ${(p.design.altSort || 'score') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="alts-grid">${sortAlts(plan.alternatives, p.design.altSort).map((a, i) => altCard(a, alt && alt.id === a.id, i)).join('')}</div>
  ${plan.rejected && plan.rejected.length ? `<details class="box"><summary>Elenen alternatifler (${plan.rejected.length})</summary><ul>${plan.rejected.map((x) => `<li><b>${esc(x.label)}</b>: ${x.reasons.map(esc).join(' ')}</li>`).join('')}</ul></details>` : ''}
  ${compareTable(plan.alternatives)}
  <h3 class="h3">Kat seçimi</h3>
  <div class="tabs">${alt.floors.map((f, i) => `<button class="tab ${i === floorIdx ? 'active' : ''}" data-floor="${i}">${esc(f.name)}${f.commercial ? ' (ticari)' : ''}</button>`).join('')}</div>
  ${floorIdx > 0 ? `<label class="chk"><input type="checkbox" id="floorDiff" data-fidx="${floorIdx}" ${(p.design.floorMixes || {})[floorIdx] ? 'checked' : ''}> ${esc(alt.floors[floorIdx].name)} için farklı daire dağılımı</label>${(p.design.floorMixes || {})[floorIdx] ? mixEditor('fm' + floorIdx, p.design.floorMixes[floorIdx], rules, avail) : ''}` : ''}
  ${floorTable(alt.floors[floorIdx])}
  ${adviceBox(p, alt.floors[floorIdx], floorIdx, alt, rules)}
  <div class="row-end"><a class="btn btn-primary" href="#/sonuc">Sonuç ekranına geç →</a></div>` : ''}`;
}

function bar(v) { return `<span class="mbar"><span style="width:${Math.max(0, Math.min(100, v))}%"></span></span>`; }

function altCard(a, selected, i) {
  const typ = a.floors.find((f) => !f.commercial) || a.floors[0];
  return `<article class="alt ${selected ? 'selected' : ''}" data-alt="${a.id}" tabindex="0">
    <div class="alt-head"><span class="alt-rank">${i + 1}</span><b>${esc(a.label)}</b><span class="score">${fmt(a.score, 0)}<small>/100</small></span></div>
    <div class="alt-sub">
      <div>Alan verimliliği ${bar(a.sub.eff)}</div>
      <div>Hedef alana uyum ${bar(a.sub.fit)}</div>
      <div>Cephe kullanımı ${bar(a.sub.facade)}</div>
      <div>Daire biçimi ${bar(a.sub.shape)}</div>
      ${a.sub.rooms !== undefined ? `<div>Oda ergonomisi ${bar(a.sub.rooms)}</div><div>Islak hacim düzeni ${bar(a.sub.wet)}</div><div>Tefrişat uyumu ${bar(a.sub.furniture)}</div><div>Dolaşım (erişim) ${bar(100)}</div>` : ''}
    </div>
    <div class="alt-meta">${typ.units.map((u) => `<span class="mini t-${u.type.replace('+', '')}">${esc(u.type)} · ${fmt(u.gross, 0)} m²</span>`).join('')}</div>
    <div class="muted">Kat verimi %${fmt(typ.eff * 100, 1)} · ${a.unitCount} daire${a.shopCount ? ' · ' + a.shopCount + ' dükkan' : ''}${a.warnings.length ? ` · <span class="warn-t">${a.warnings.length} uyarı</span>` : ''}${a.roomIssues && a.roomIssues.length ? ` · <span class="warn-t" title="${esc(a.roomIssues.join(' | '))}">${a.roomIssues.length} oda notu</span>` : ''}</div>
  </article>`;
}

function sortAlts(alts, k) {
  const f = { units: (a) => a.unitCount, sellable: (a) => a.totals.unitGross + a.totals.common, eff: (a) => a.totals.unitNet / Math.max(1, a.totals.floorArea) }[k];
  return f ? alts.slice().sort((a, b) => f(b) - f(a) || b.score - a.score) : alts;
}

function compareTable(alts) {
  if (alts.length < 2) return '';
  const rows = [
    ['Puan', (a) => fmt(a.score, 1)],
    ['Toplam daire / dükkan', (a) => `${a.unitCount} / ${a.shopCount}`],
    ['Daire brüt toplamı', (a) => fmt(a.totals.unitGross, 0) + ' m²'],
    ['Daire net toplamı (≈)', (a) => fmt(a.totals.unitNet, 0) + ' m²'],
    ['Ortak alan toplamı', (a) => fmt(a.totals.common, 0) + ' m²'],
    ['Bina verimliliği (daire brüt / kat)', (a) => '%' + fmt(a.totals.efficiency * 100, 1)],
    ['Net / brüt verim', (a) => '%' + fmt((a.totals.unitNet / Math.max(1, a.totals.floorArea)) * 100, 1)],
    ['Satılabilir alan (brüt + ortak pay)', (a) => fmt(a.totals.unitGross + a.totals.common, 0) + ' m²'],
    ['Ortalama daire brüt', (a) => fmt(a.totals.units ? (a.totals.unitGross - a.totals.shopArea) / a.totals.units : 0, 1) + ' m²'],
    ['Çekirdek + dolaşım payı', (a) => '%' + fmt((a.totals.common / Math.max(1, a.totals.floorArea)) * 100, 1)],
    ['Uyarı sayısı', (a) => a.warnings.length],
  ];
  return `<details class="box" open><summary>Alternatifleri karşılaştır</summary><div class="tbl-wrap"><table class="tbl compact"><thead><tr><th></th>${alts.map((a) => `<th>${esc(a.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, f]) => `<tr><th>${k}</th>${alts.map((a) => `<td>${f(a)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

function penthouseBox(p, r) {
  if (!(r.unusedEmsal > 5) && !p.design.penthouse) return '';
  const hOk = r.hmax == null || r.buildingHeight + r.typicalHeight <= r.hmax + 1e-6;
  const ph = penthouseState(p);
  const why = !hOk ? '' : !ph ? '<span class="warn-t">Kalan emsal çekme kat için yetersiz (çekme sonrası en az 6 m derinlik gerekir).</span>' : `Çekme ≈${fmt(ph.setback)} m.`;
  return `<div class="box"><label class="chk"><input type="checkbox" id="phOn" ${p.design.penthouse && ph ? 'checked' : ''} ${hOk && ph ? '' : 'disabled'}> Kalan emsal (≈${fmt(r.unusedEmsal || 0, 0)} m²) ile <b>çekme kat</b> ekle</label>
    <p class="hint">Ön cepheden en az 3 m çekilir, önü teras olur. PAİY'de çekme kat için genel hüküm yoktur: ancak imar planı / plan notu izin veriyorsa uygulanabilir. ${hOk ? '' : '<span class="bad-t">Yençok (' + fmt(r.hmax) + ' m) ek kata izin vermiyor.</span>'} ${why} Alternatif: son kat dairelerine bağlı <b>çatı arası piyesi</b> (çatı eğimi içinde, emsale dahil).</p></div>`;
}

/** Bina geneli hedef karışım (yüzde) → katlara dağıtım */
function targetMixBox(p, r, rules, avail) {
  const tm = p.design.targetMix || { perc: { '1+1': 30, '2+1': 50, '3+1': 20 }, perFloor: Math.max(1, (p.design.typicalMix || []).length || 2) };
  const resFloors = r.floors - (p.design.groundUse === 'ticari' ? 1 : 0);
  const prev = distributeTargetMix(tm.perc, tm.perFloor, resFloors, rules);
  const psum = Object.values(tm.perc).reduce((a, v) => a + (Number(v) || 0), 0);
  return `<details class="box" ${p.design.targetMix ? 'open' : ''}><summary><b>Bina geneli hedef karışım (yüzde)</b> <span class="muted">– ör. %50 2+1, %30 1+1, %20 3+1</span></summary>
    <div class="tm-grid">${['1+0', '1+1', '2+1', '3+1', '4+1'].map((t) => `<label class="tm-cell"><span class="mini t-${t.replace('+', '')}">${t}</span><input class="inp-sm" type="number" min="0" max="100" step="5" inputmode="numeric" data-tmp="${t}" value="${esc(tm.perc[t] || 0)}"> %</label>`).join('')}
      <label class="tm-cell">Kat başına daire <input class="inp-sm" type="number" min="1" max="8" step="1" inputmode="numeric" data-tmn="1" value="${esc(tm.perFloor)}"></label></div>
    <div class="hint">Toplam %${fmt(psum, 0)}${Math.abs(psum - 100) > 0.5 ? ' (yüzdeler orantılı ölçeklenir)' : ''} · ${resFloors} konut katı × ${tm.perFloor} = <b>${resFloors * tm.perFloor} daire</b> → ${Object.entries(prev.counts).map(([t, n]) => `${n} × ${t}`).join(', ') || '—'}</div>
    ${prev.mixes.length ? `<div class="hint">Kat dağılımı: ${prev.mixes.map((m, i) => `${p.design.groundUse === 'ticari' ? i + 1 : i}. kat: ${mixLabel(m)}`).join(' · ')}</div>` : ''}
    <button class="btn btn-primary btn-sm" id="tmApply" ${prev.mixes.length ? '' : 'disabled'}>Katlara dağıt ve planla</button>
  </details>`;
}

/** Bitişik/ikiz nizamda kullanıcıya hangi yan cephelerin komşuya bitişik olduğu sorulur */
function partyBox(p) {
  const nz = val(p.zoning.nizam);
  if (nz !== 'bitisik' && nz !== 'ikiz') return '';
  const b = partySides(p), asked = p.design.party && p.design.party.asked;
  return `<div class="box ${asked ? '' : 'note-warn'}"><b>${nz === 'bitisik' ? 'Bitişik' : 'İkiz'} nizam – hangi yan cepheler komşuya bitişik?</b>
    <p class="hint">Bitişik (sağır) cephelerde pencere açılamaz; odalar yalnız ön/arka${nz === 'ikiz' ? ' ve açık yan' : ''} cepheden ışık alır. Köşe parselde yola bakan yan açık bırakılır.${asked ? '' : ' <b>Lütfen seçip onaylayın</b> – şimdilik ' + (nz === 'bitisik' ? 'iki yan' : 'sol yan') + ' sağır kabul edildi.'}</p>
    <div class="seg">
      <button class="seg-b ${b.left && b.right ? 'active' : ''}" data-party="both">İki yan bitişik</button>
      <button class="seg-b ${b.left && !b.right ? 'active' : ''}" data-party="left">Yalnız sol (köşe parsel, sağ açık)</button>
      <button class="seg-b ${!b.left && b.right ? 'active' : ''}" data-party="right">Yalnız sağ (köşe parsel, sol açık)</button>
    </div></div>`;
}

/** Katın hangi karışımla planlandığı (tavsiye uygulanırken değiştirilecek liste) */
function mixIdFor(p, idx) {
  if ((p.design.floorMixes || {})[idx]) return 'fm' + idx;
  if (idx === 0 && p.design.groundMix) return 'groundMix';
  return 'typicalMix';
}

function adviceBox(p, f, idx, alt, rules) {
  if (!f || f.commercial) return '';
  const items = f.advice ? f.advice.items.slice() : [];
  // Oda planı sığmayan (çok dar) daireler: kullanıcı uyarılır, daire sayısını azaltma önerilir
  let rooms = {};
  try { rooms = floorRooms(p, alt, idx) || {}; } catch (e) { rooms = {}; }
  const failed = f.units.filter((u) => !u.commercial && rooms[u.no] && !rooms[u.no].ok);
  if (failed.length) {
    const res = f.units.filter((u) => !u.commercial);
    const small = res.slice().sort((a, b) => rules.unitType(a.type).targetGross - rules.unitType(b.type).targetGross)[0];
    items.unshift({ kind: 'remove', type: small.type, text: `Daire ${failed.map((u) => u.no).join(', ')} çok dar (${failed.map((u) => (u.bodyFacade || Math.max(u.facade.front, u.facade.rear, u.facade.left, u.facade.right)).toFixed(2).replace('.', ',') + ' m').join(', ')} cephe): oda planı sığmadığı için yalnızca daire sınırı çizildi. Bir ${small.type} için cephede en az ≈${roomFacadeNeed(small.type, rules).min.toFixed(1).replace('.', ',')} m genişlik gerekir; bir ${small.type} çıkarmanız önerilir.` });
    for (let i = items.length - 1; i >= 1; i--) if (items[i].kind === 'add') items.splice(i, 1);
    if (res.length > 1 && failed.length >= 2) { const big = failed[0]; items.push({ kind: 'merge', from: big.type, type: big.type, text: `Veya dar iki daire birleştirilerek tek daire yapılabilir (bir ${big.type} çıkarın, diğeri büyür).` }); }
  }
  if (!items.length) return '';
  const id = mixIdFor(p, idx);
  const scope = id === 'typicalMix' ? (p.design.groundMix || p.design.groundUse === 'ticari' ? 'tüm normal katlara' : 'zemin kat dahil tüm konut katlarına') : id === 'groundMix' ? 'zemin kata' : 'yalnızca bu kata';
  return `<div class="box advisor"><b>Tavsiye – ${esc(f.name)}</b> <span class="muted">(uygularsanız ${scope} işlenir)</span>
    <ul class="advice">${items.filter((a) => a.kind !== 'merge').map((a) => `<li>${esc(a.text)} <button class="btn btn-xs" data-advice="${esc(id)}|${a.kind}|${esc(a.from || '')}|${esc(a.type)}">Uygula</button></li>`).join('')}${items.filter((a) => a.kind === 'merge').map((a) => `<li class="muted">${esc(a.text)}</li>`).join('')}</ul></div>`;
}

export function floorTable(f) {
  if (!f) return '';
  return `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>No</th><th>Tip</th><th>Brüt (m²)</th><th>Net ≈ (m²)</th><th>Ortak alan payı</th><th>Cephe (m)</th><th>Durum</th></tr></thead><tbody>
  ${f.units.map((u) => `<tr><td>${esc(u.no)}</td><td>${esc(u.commercial ? 'Dükkan' : u.type)}</td><td>${fmt(u.gross)}</td><td>${fmt(u.net)}</td><td>${fmt(u.commonShare)}</td><td>${fmt(u.facade.total)}</td><td>${u.commercial ? '' : u.status === 'ok' ? '<span class="ok-t">Uygun</span>' : u.status === 'illegal' ? '<span class="bad-t" title="Yaklaşık yasal alt sınırın altında">Yasal sınır altı</span>' : u.status === 'small' ? '<span class="warn-t" title="Yasal sınır içinde, önerilenden küçük">Küçük (yasal)</span>' : '<span class="warn-t">Büyük</span>'}</td></tr>`).join('')}
  <tr class="sum"><td colspan="2">Kat toplamı</td><td>${fmt(f.unitSum)}</td><td>${fmt(f.units.reduce((s, u) => s + u.net, 0))}</td><td>${fmt(f.commonArea)}</td><td colspan="2">Kat alanı ${fmt(f.floorArea)} m² · verim %${fmt(f.eff * 100, 1)}</td></tr>
  </tbody></table></div>${f.warnings.length ? notesHtml(f.warnings.map((t) => ({ level: 'warn', text: t }))) : ''}`;
}

export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-btype]');
    if (b) {
      const bt = b.dataset.btype;
      ctx.store.update((d) => {
        if (d.buildingType === bt) return;
        d.buildingType = bt;
        d.design.selectedAlt = null; d.design.groundMix = null;
        if (bt === 'ticari') { d.design.typicalMix = ['Ofis-M', 'Ofis-M']; d.design.groundUse = 'ticari'; d.design.shopCount = 2; }
        if (bt === 'apartman') { d.design.typicalMix = ['2+1', '2+1']; }
      }, { label: 'yapı türü' });
    }
  });
  if (ctx.p.buildingType === 'villa') { Villa.mount(ctx, el); return; }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button,[data-alt]');
    if (!t) return;
    if (t.dataset.mixadd) {
      const [id, type] = t.dataset.mixadd.split(':');
      ctx.store.update((d) => { const m = (getMix(d, id) || []).slice(); if (m.length >= 8) { toast('Bir katta en fazla 8 daire planlanabilir.', 'warn'); return; } m.push(type); setMix(d, id, m); d.design.selectedAlt = null; }, { label: 'daire ekle' });
    }
    if (t.dataset.mixdec) {
      const [id, type] = t.dataset.mixdec.split(':');
      ctx.store.update((d) => { const m = (getMix(d, id) || []).slice(); if (id.startsWith('fm') && m.length <= 1) { toast('Kata özel dağılımda en az bir daire olmalı; özel dağılımı kaldırmak için kutunun işaretini kaldırın.', 'warn', 5000); return; } const i = m.lastIndexOf(type); if (i >= 0) m.splice(i, 1); setMix(d, id, m); d.design.selectedAlt = null; }, { label: 'daire azalt' });
    }
    if (t.dataset.mixdel) {
      const [id, i] = t.dataset.mixdel.split(':');
      ctx.store.update((d) => { const m = (getMix(d, id) || []).slice(); if (id.startsWith('fm') && m.length <= 1) { toast('Kata özel dağılımda en az bir daire olmalı; özel dağılımı kaldırmak için kutunun işaretini kaldırın.', 'warn', 5000); return; } m.splice(+i, 1); setMix(d, id, m); d.design.selectedAlt = null; }, { label: 'daire sil' });
    }
    if (t.id === 'tmApply') {
      const z = computeZoning(ctx.p).results; const rules = rulesFor(ctx.p);
      ctx.store.update((d) => {
        const tm = d.design.targetMix || { perc: { '1+1': 30, '2+1': 50, '3+1': 20 }, perFloor: 2 };
        d.design.targetMix = tm;
        const off = d.design.groundUse === 'ticari' ? 1 : 0;
        const { mixes } = distributeTargetMix(tm.perc, tm.perFloor, z.floors - off, rules);
        if (!mixes.length) return;
        // En sık görülen kat karışımı normal kat (tipik) olur; diğerleri kata özel dağılım
        const key = (m) => m.slice().sort().join(',');
        const freq = {}; mixes.forEach((m) => { freq[key(m)] = (freq[key(m)] || 0) + 1; });
        const typ = mixes.find((m) => freq[key(m)] === Math.max(...Object.values(freq)));
        d.design.typicalMix = typ.slice();
        d.design.groundMix = null;
        d.design.floorMixes = {};
        mixes.forEach((m, i) => { const fi = i + off; if (key(m) !== key(typ)) { if (fi === 0) d.design.groundMix = m.slice(); else d.design.floorMixes[fi] = m.slice(); } });
        d.design.selectedAlt = null;
      }, { label: 'hedef karışım' });
      toast('Hedef karışım katlara dağıtıldı.', 'ok');
      return;
    }
    if (t.dataset.party) {
      const v = t.dataset.party;
      ctx.store.update((d) => { d.design.party = { asked: true, left: v !== 'right', right: v !== 'left' }; d.design.selectedAlt = null; }, { label: 'bitişik cephe' });
      return;
    }
    if (t.dataset.advice) {
      const [id, kind, from, type] = t.dataset.advice.split('|');
      ctx.store.update((d) => {
        const m = (getMix(d, id) || d.design.typicalMix).slice();
        if (kind === 'add') { if (m.length >= 8) { toast('Bir katta en fazla 8 daire planlanabilir.', 'warn'); return; } m.push(type); }
        else if (kind === 'remove') { const i = m.lastIndexOf(type); if (i >= 0 && m.length > 1) m.splice(i, 1); }
        else { const i = m.lastIndexOf(from); if (i >= 0) m[i] = type; }
        setMix(d, id, m); d.design.selectedAlt = null;
      }, { label: 'tavsiye' });
      return;
    }
    if (t.id === 'floorMixReset') ctx.store.update((d) => { d.design.floorMixes = null; d.design.selectedAlt = null; }, { label: 'kat karışım' });
    if (t.dataset.utreset) ctx.store.update((d) => { const u = { ...(d.design.unitTargets || {}) }; delete u[t.dataset.utreset]; d.design.unitTargets = u; d.design.selectedAlt = null; }, { label: 'daire m²' });
    if (t.dataset.preset) ctx.store.update((d) => { d.design.typicalMix = t.dataset.preset.split(','); d.design.selectedAlt = null; }, { label: 'karışım' });
    if (t.dataset.alt) ctx.store.update((d) => { d.design.selectedAlt = t.dataset.alt; }, { label: 'alternatif' });
    if (t.dataset.floor !== undefined) ctx.go('kurgu', { kat: t.dataset.floor });
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.d) ctx.store.update((d) => { d.design[t.dataset.d] = t.type === 'number' ? Math.max(1, Math.min(12, Number(t.value) || 1)) : t.value; d.design.selectedAlt = null; }, { label: 'kurgu' });
    if (t.dataset.altsort) { ctx.store.update((d) => { d.design.altSort = t.value; }, { label: 'sıralama' }); return; }
    if (t.dataset.tmp || t.dataset.tmn) {
      ctx.store.update((d) => {
        const tm = d.design.targetMix ? { ...d.design.targetMix, perc: { ...d.design.targetMix.perc } } : { perc: { '1+1': 30, '2+1': 50, '3+1': 20 }, perFloor: Math.max(1, (d.design.typicalMix || []).length || 2) };
        if (t.dataset.tmp) tm.perc[t.dataset.tmp] = Math.max(0, Math.min(100, Number(t.value) || 0));
        else tm.perFloor = Math.max(1, Math.min(8, Math.round(Number(t.value) || 1)));
        d.design.targetMix = tm;
      }, { label: 'hedef karışım' });
      return;
    }
    if (t.dataset.utarget) {
      const v = Math.round(Number(String(t.value).replace(',', '.')));
      if (!(v >= 20 && v <= 1000)) { toast('Daire alanı 20–1000 m² arasında olmalıdır.', 'warn'); ctx.rerender(); return; }
      ctx.store.update((d) => { d.design.unitTargets = { ...(d.design.unitTargets || {}), [t.dataset.utarget]: v }; d.design.selectedAlt = null; }, { label: 'daire m²' });
    }
    if (t.id === 'phOn') { ctx.store.update((d) => { d.design.penthouse = t.checked; d.design.selectedAlt = null; }, { label: 'çekme kat' }); return; }
    if (t.id === 'floorDiff') { const f = t.dataset.fidx; ctx.store.update((d) => { setMix(d, 'fm' + f, t.checked ? d.design.typicalMix.slice() : null); d.design.selectedAlt = null; }, { label: 'kat karışım' }); }
    if (t.id === 'groundDiff') ctx.store.update((d) => { d.design.groundMix = t.checked ? d.design.typicalMix.slice() : null; }, { label: 'zemin karışım' });
  });
  el.addEventListener('keydown', (e) => { const a = e.target.closest('[data-alt]'); if (a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); a.click(); } });
}

export function draw(ctx, v) {
  const p = ctx.p;
  if (p.buildingType === 'villa') return Villa.draw(ctx, v);
  const alt = selectedAlternative(p);
  if (!alt) { v.clear(); return { bounds: { minX: 0, minY: 0, maxX: 20, maxY: 15 }, title: 'Kat planı' }; }
  const z = computeZoning(p).results;
  const idx = Math.min(Number(ctx.route.params.kat || (z.floors > 1 ? 1 : 0)), alt.floors.length - 1);
  const f = alt.floors[idx];
  const res = drawFloor(v, f, alt.core, { selectedUnit: ctx.ui.selectedUnit, rooms: f.commercial ? null : floorRooms(p, alt, idx) });
  return { bounds: res.bounds, title: `${f.name} – ${STRATEGY_LABEL[alt.id]} (${res.doors} kapı, ${res.windows} pencere)`, fitKey: `floor:${f.W}x${f.D}` };
}

export function onClick(ctx, e) {
  if (ctx.p.buildingType === 'villa') return;
  const u = e.target.closest && e.target.closest('[data-unit]');
  ctx.ui.selectedUnit = u ? u.dataset.unit : null;
  ctx.redraw();
}

export function typeSwitch(p) {
  return `<div class="seg">
    <button class="seg-b ${p.buildingType === 'apartman' ? 'active' : ''}" data-btype="apartman">Apartman / konut</button>
    <button class="seg-b ${p.buildingType === 'villa' ? 'active' : ''}" data-btype="villa">Villa</button>
    <button class="seg-b ${p.buildingType === 'ticari' ? 'active' : ''}" data-btype="ticari">Ticari yapı (ofis / iş merkezi)</button>
  </div>`;
}
