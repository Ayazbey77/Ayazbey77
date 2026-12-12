import { esc, fmt, modal, toast } from '../ui/dom.js';
import { computeZoning, pendingVerifications, computePlan, selectedAlternative, computeVillas, rulesFor } from '../engine.js';
import { suggestMixes, mixLabel } from '../core/advisor.js';
import { drawSite } from '../ui/draw.js';
import { ROLE_LABEL } from '../core/zoning.js';
import { sectionHead, fieldInput, notesHtml, kv, NIZAM_OPTIONS, getPath, setPath } from './common.js';
import { confirm as confirmField } from '../core/fields.js';

export const stageTitle = 'Vaziyet planı';

export function render(ctx) {
  const p = ctx.p;
  if (p.parcel.points.length < 3) return `${sectionHead('İmar hesabı')}<div class="empty">Önce <a href="#/parsel">parsel geometrisini</a> tanımlayın.</div>`;
  const z = computeZoning(p);
  const r = z.results;
  const pend = pendingVerifications(p);
  const L = p.location, Z = p.zoning;
  const lim = (list, gov) => list.map((x) => `<tr class="${x.key === gov.key ? 'gov' : ''}"><td>${esc(x.label)}</td><td class="r">${fmt(x.value)} m²</td><td>${x.key === gov.key ? '<span class="chip chip-gov">Belirleyici</span>' : ''}</td></tr>`).join('');
  const fpCands = r.footprintGovernedBy ? [{ key: 'geom', label: 'Yapı yaklaşma sınırı içi alan (çekmeler)', value: r.geometricFootprint }, ...(r.taksArea !== null && r.taksArea !== undefined ? [{ key: 'taks', label: 'TAKS × parsel alanı', value: r.taksArea }] : [])] : [];
  return `
  ${sectionHead('İmar hesabı', 'Değerler birbirinden bağımsız hesaplanır ve karşılaştırılır; sonucu hangi kısıtın belirlediği açıklanır. Uygulama ön etüt ve karar destek aracıdır; kesin uygunluk beyanı vermez.')}
  ${pend.length ? `<div class="alert alert-warn"><div><b>${pend.length} değer belgeden aktarıldı ve teyit bekliyor.</b> Hesaplar bu değerlerle yapılır ancak sonuçlar teyit edilene kadar ön bilgi niteliğindedir.</div><button class="btn btn-sm" id="btnConfirmAll">Tümünü gözden geçirip teyit et</button></div>` : ''}

  <div class="cols">
    <div>
      <h3 class="h3">Parsel bilgileri</h3>
      <div class="grid2">
        ${fieldInput('location.il', L.il, { label: 'İl', type: 'text' })}
        ${fieldInput('location.ilce', L.ilce, { label: 'İlçe', type: 'text' })}
        ${fieldInput('location.mahalle', L.mahalle, { label: 'Mahalle / köy', type: 'text' })}
        ${fieldInput('location.pafta', L.pafta, { label: 'Pafta', type: 'text' })}
        ${fieldInput('location.ada', L.ada, { label: 'Ada', step: '1' })}
        ${fieldInput('location.parsel', L.parsel, { label: 'Parsel', step: '1' })}
      </div>
      <h3 class="h3">Yapılaşma koşulları</h3>
      <div class="grid2">
        ${fieldInput('zoning.taks', Z.taks, { label: 'TAKS', step: '0.01', min: 0, max: 1, placeholder: 'örn. 0,30' })}
        ${fieldInput('zoning.kaks', Z.kaks, { label: 'KAKS / Emsal', step: '0.01', min: 0, placeholder: 'örn. 1,50' })}
        ${fieldInput('zoning.maxFloors', Z.maxFloors, { label: 'Kat adedi', step: '1', min: 1 })}
        ${fieldInput('zoning.hmax', Z.hmax, { label: 'Yençok (Hmax)', unit: 'm', step: '0.01' })}
        ${fieldInput('zoning.nizam', Z.nizam, { label: 'Yapı nizamı', type: 'select', options: NIZAM_OPTIONS })}
        ${fieldInput('zoning.use', Z.use, { label: 'Kullanım amacı', type: 'text', placeholder: 'örn. Konut alanı' })}
      </div>
      <h3 class="h3">Bahçe (çekme) mesafeleri</h3>
      <div class="grid3">
        ${fieldInput('zoning.front', Z.front, { label: 'Ön bahçe', unit: 'm', step: '0.01', min: 0 })}
        ${fieldInput('zoning.side', Z.side, { label: 'Yan bahçe', unit: 'm', step: '0.01', min: 0 })}
        ${fieldInput('zoning.rear', Z.rear, { label: 'Arka bahçe', unit: 'm', step: '0.01', min: 0 })}
      </div>
      ${r.roles ? `<details class="box"><summary>Kenar bazında çekme (köşe parsel, ikiz/bitişik nizam, plan notu istisnaları)</summary>
        <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kenar</th><th>Rol</th><th>Uygulanan</th><th>Özel değer (m)</th></tr></thead><tbody>
        ${r.roles.map((role, k) => `<tr><td>${k + 1}</td><td>${ROLE_LABEL[role]}</td><td>${fmt(r.edgeSetbacks ? r.edgeSetbacks[k] : null)} m</td><td><input class="inp" type="number" step="0.01" min="0" data-ovr="${k}" value="${p.parcel.edgeOverrides[k] ?? ''}" placeholder="rol değeri"></td></tr>`).join('')}
        </tbody></table></div><p class="hint">Rolü belirlemek için <a href="#/parsel">parsel ekranında</a> ön kenarı seçin.</p></details>` : ''}
      <h3 class="h3">Diğer</h3>
      <div class="grid2">
        ${fieldInput('zoning.basementCount', Z.basementCount, { label: 'Bodrum kat sayısı', step: '1', min: 0 })}
        <div class="field"><label for="groundUse">Zemin kat kullanımı</label><div class="field-row"><select id="groundUse" data-design="groundUse"><option value="konut" ${p.design.groundUse === 'konut' ? 'selected' : ''}>Konut</option><option value="ticari" ${p.design.groundUse === 'ticari' ? 'selected' : ''}>Ticari (dükkan)</option></select></div><div class="hint">Zemin kat yüksekliğini ve kat planını etkiler.</div></div>
      </div>
      ${Z.planNotes && Z.planNotes.length ? `<details class="box"><summary>Belgeden okunan plan notları (${Z.planNotes.length})</summary><ol class="plan-notes">${Z.planNotes.map((n) => `<li>${esc(n)}</li>`).join('')}</ol><p class="hint">Plan notları otomatik yorumlanmaz; hesaba etki edenleri ilgili alanlara veya <a href="#/mevzuat">parametrelere</a> işleyiniz.</p></details>` : ''}
    </div>

    <div>
      ${z.ok ? projectSummary(p, z) : ''}
      <h3 class="h3">Sonuçlar</h3>
      ${r.parcelArea ? `<div class="stats">
        <div class="stat"><span>Parsel alanı</span><b>${fmt(r.parcelArea)} m²</b><small>Geometriden</small></div>
        <div class="stat"><span>Yaklaşma sınırı içi</span><b>${fmt(r.buildableArea)} m²</b><small>Çekmelerden sonra</small></div>
        <div class="stat"><span>Azami taban alanı</span><b>${fmt(r.maxFootprint)} m²</b><small>${esc(r.footprintGovernedBy ? (r.footprintGovernedBy.key === 'taks' ? 'TAKS belirleyici' : 'Çekmeler belirleyici') : '')}</small></div>
        <div class="stat"><span>Emsale dahil toplam</span><b>${fmt(r.totalEmsalArea)} m²</b><small>${r.emsalGovernedBy ? esc(r.emsalGovernedBy.key === 'kaks' ? 'KAKS belirleyici' : r.emsalGovernedBy.key === 'taks-floors' ? 'TAKS × kat belirleyici' : 'Geometri × kat belirleyici') : ''}</small></div>
        <div class="stat"><span>Kat sayısı</span><b>${r.floors ?? '—'}</b><small>${r.basementCount ? '+ ' + r.basementCount + ' bodrum' : ''}</small></div>
        <div class="stat"><span>Bina yüksekliği</span><b>${fmt(r.buildingHeight)} m</b><small>Parametrik</small></div>
      </div>` : ''}
      ${z.ok ? `
      <h4 class="h4">Taban alanı limitleri</h4>
      <table class="tbl compact">${lim(fpCands, r.footprintGovernedBy)}</table>
      <h4 class="h4">Emsale dahil toplam alan limitleri</h4>
      <table class="tbl compact">${lim(r.emsalLimits, r.emsalGovernedBy)}</table>
      <h4 class="h4">Planlamaya esas bina oturumu</h4>
      ${r.footprint ? kv([
        ['Ölçüler (cephe × derinlik)', `${fmt(r.footprint.width)} × ${fmt(r.footprint.depth)} m`],
        ['Oturum alanı', `${fmt(r.footprintArea)} m²`],
        ['Hedef normal kat alanı', `${fmt(r.typicalFloorTarget)} m²`],
        ['Planlanan emsal alanı', `${fmt(r.plannedTotalArea)} m² (%${fmt(r.emsalUsageRatio * 100, 1)} kullanım)`],
        r.coreExcludedPerFloor ? ['Emsal harici çekirdek (merdiven, asansör, şaft)', `${fmt(r.coreExcludedPerFloor)} m²/kat · kat alanına eklendi`] : null,
        r.unusedEmsal > 1 ? ['Kullanılmayan emsal', `<span class="warn-t">${fmt(r.unusedEmsal)} m²</span>`] : null,
        ['Emsal harici alan sınırı', `${fmt(r.emsalExcludedMax)} m²`],
        r.basementCount ? ['Bodrum alanı (tahmini)', `${fmt(r.basementArea)} m²`] : null,
        ['Tahmini brüt inşaat alanı', `<b>${fmt(r.grossConstructionEstimate)} m²</b> <span class="muted">(emsal dahil + bodrum, emsal harici çıkmalar hariç)</span>`],
        ['Asansör', r.elevatorRequired ? (r.elevatorCount > 1 ? 'Gerekli (en az 2)' : 'Gerekli') : r.elevatorReserve ? 'Zorunlu değil – kuyu yeri bırakıldı' : 'Zorunlu değil'],
      ]) : '<div class="muted">Dikdörtgen oturum oluşturulamadı.</div>'}` : ''}
      ${r.emsalAdvice && r.emsalAdvice.length ? `<div class="box advisor"><b>Kalan emsal için öneriler</b><ul class="advice">${r.emsalAdvice.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
      <h4 class="h4">Açıklamalar ve uyarılar</h4>
      ${notesHtml(z.notes)}
      ${z.ok && r.footprint ? '<div class="row-end"><a class="btn btn-primary" href="#/kurgu">Yapı kurgusuna geç →</a></div>' : ''}
    </div>
  </div>`;
}

export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-applymix]');
    if (b) ctx.store.update((d) => { d.design.typicalMix = b.dataset.applymix.split(','); d.design.selectedAlt = null; }, { label: 'önerilen karışım' });
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.ovr !== undefined) {
      const k = t.dataset.ovr;
      const v = t.value === '' ? null : Number(t.value);
      ctx.store.update((d) => { if (v === null || !Number.isFinite(v)) delete d.parcel.edgeOverrides[k]; else d.parcel.edgeOverrides[k] = v; }, { label: 'kenar çekme' });
    }
    if (t.dataset.design) ctx.store.update((d) => { d.design[t.dataset.design] = t.value; }, { label: 'zemin kullanım' });
  });
  const btn = el.querySelector('#btnConfirmAll');
  if (btn) btn.addEventListener('click', async () => {
    const pend = pendingVerifications(ctx.p);
    const body = `<p>Aşağıdaki değerler belgeden okundu. Belgenizle karşılaştırıp doğruysa teyit edin. Hatalı olanları iptal edip ilgili alanda düzeltiniz.</p>
      <table class="tbl compact"><thead><tr><th></th><th>Alan</th><th>Değer</th><th>Belgedeki satır</th></tr></thead><tbody>
      ${pend.map((x, i) => `<tr><td><input type="checkbox" data-i="${i}" ${x.field.st === 'conflict' ? 'disabled' : 'checked'}></td><td>${esc(x.path.split('.').pop())}</td><td><b>${x.field.st === 'conflict' ? 'Çelişkili – seçim gerekli' : esc(x.field.v)}</b></td><td class="snip">${esc(x.field.snippet || '')}</td></tr>`).join('')}</tbody></table>`;
    const sel = await modal({ title: 'Belgeden aktarılan değerleri teyit et', body, wide: true, actions: [{ label: 'Vazgeç', value: null }, { label: 'Seçilenleri teyit et', primary: true, collect: (b) => [...b.querySelectorAll('input[data-i]:checked')].map((c) => +c.dataset.i) }] });
    if (!sel || !sel.length) return;
    ctx.store.update((d) => { for (const i of sel) { const path = pend[i].path; setPath(d, path, confirmField(getPath(d, path))); } }, { label: 'toplu teyit' });
    toast(`${sel.length} değer teyit edildi.`, 'ok');
  });
}

export function draw(ctx, v) {
  const p = ctx.p;
  if (p.parcel.points.length < 3) return drawSite(v, { points: [] });
  const z = computeZoning(p);
  const r = z.results;
  const b = drawSite(v, { points: p.parcel.points, roles: r.roles, edgeSetbacks: r.edgeSetbacks, buildablePolygons: r.buildablePolygons, footprint: r.footprint ? r.footprint.world : null });
  return { bounds: b, title: 'Vaziyet planı – parsel, yaklaşma sınırı ve bina oturumu', fitKey: 'imar:' + JSON.stringify(p.parcel.points) };
}

/** İmar girildiği anda görünen proje özeti: arsa, emsal, çekmeler, kat, toplam daire ve tipleri */
function projectSummary(p, z) {
  const r = z.results;
  const fmtSb = (k) => (p.zoning[k] && p.zoning[k].v !== null && p.zoning[k].v !== undefined ? fmt(p.zoning[k].v) : '—');
  let units = '—', types = '', extra = '', sugg = '';
  if (p.buildingType === 'villa') {
    const V = computeVillas(p);
    if (V && V.site.ok) { units = `${V.site.villas.length} villa`; types = `${V.site.floors} katlı, villa başına ${fmt(V.site.Wv * V.site.Dv * V.site.floors, 0)} m²`; }
  } else {
    const plan = computePlan(p);
    const alt = plan.ok ? selectedAlternative(p) : null;
    if (alt) {
      const t = alt.totals;
      const off = p.buildingType === 'ticari';
      units = `${t.units} ${off ? 'ofis' : 'daire'}${t.shops ? ' + ' + t.shops + ' dükkan' : ''}`;
      types = Object.entries(t.byType).map(([k, n]) => `${n} × ${esc(k)}`).join(', ');
      extra = `Normal katta ${alt.floors.find((f, i) => i > 0 && !f.commercial)?.units.length || alt.floors[0].units.length} ${off ? 'ofis' : 'daire'} · ${esc(alt.label)}`;
      // En verimli karışım önerisi
      if (!off && plan.core && r.footprint) {
        const avail = r.footprint.width * r.footprint.depth - plan.core.width * plan.core.depth - plan.core.width * plan.core.hallDepth;
        const best = suggestMixes(avail, rulesFor(p), { frontage: 2 * (r.footprint.width + r.footprint.depth) - plan.core.width, limit: 1 })[0];
        const cur = (p.design.typicalMix || []).slice().sort().join(',');
        if (best && best.mix.slice().sort().join(',') !== cur) sugg = `<div class="sugg-line">Önerilen en verimli normal kat: <b>${esc(mixLabel(best.mix))}</b> (%${fmt(best.fill * 100, 0)} doluluk) <button class="btn btn-xs btn-primary" data-applymix="${esc(best.mix.join(','))}">Uygula</button></div>`;
      }
    } else if (plan.errors && plan.errors.length) units = '<span class="bad-t">Yerleşim yok</span>';
  }
  return `<div class="summary-card">
    <div class="sc-grid">
      <div><span>Arsa alanı</span><b>${fmt(r.parcelArea)} m²</b></div>
      <div><span>Emsal alanı</span><b>${fmt(r.totalEmsalArea, 0)} m²</b><small>KAKS ${p.zoning.kaks && p.zoning.kaks.v != null ? fmt(p.zoning.kaks.v, 2) : '—'}</small></div>
      <div><span>Çekmeler (ön/yan/arka)</span><b>${fmtSb('front')} / ${fmtSb('side')} / ${fmtSb('rear')} m</b></div>
      <div><span>Kat sayısı</span><b>${r.floors}${r.basementCount ? ' + ' + r.basementCount + ' bodrum' : ''}</b></div>
      <div><span>Taban alanı</span><b>${fmt(r.footprintArea || r.maxFootprint, 0)} m²</b><small>TAKS ${p.zoning.taks && p.zoning.taks.v != null ? fmt(p.zoning.taks.v, 2) : '—'}</small></div>
      <div class="hl"><span>Toplam</span><b>${units}</b><small>${types}</small></div>
    </div>
    ${extra ? `<div class="muted">${extra} – değiştirmek için <a href="#/kurgu">Yapı kurgusu</a></div>` : ''}
    ${sugg}
  </div>`;
}
