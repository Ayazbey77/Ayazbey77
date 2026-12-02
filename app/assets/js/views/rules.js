import { esc, fmt, toast } from '../ui/dom.js';
import { getBaseRules } from '../engine.js';
import { sectionHead } from './common.js';

const GROUPS = [
  ['floor', 'Kat yükseklikleri'], ['emsal', 'Emsal'], ['parcel', 'Parsel kontrolleri'], ['traverse', 'Ölçü kontrolleri'],
  ['core', 'Çekirdek: merdiven, asansör, hol'], ['fire', 'Yangın güvenliği'], ['unit', 'Daire duvar ve ışık'],
  ['building', 'Bina oturumu'], ['shop', 'Dükkan'], ['parking', 'Otopark'], ['qty', 'Metraj varsayımları'],
];

export function render(ctx) {
  const base = getBaseRules();
  const ov = ctx.p.ruleOverrides || {};
  const n = Object.keys(ov).length;
  return `
  ${sectionHead('Mevzuat ve proje parametreleri', esc(base.disclaimer))}
  <div class="info-band">Kural seti: <b>${esc(base.title)}</b> · sürüm ${esc(base.version)} · bu projede ${n} parametre değiştirildi ${n ? '<button class="btn btn-xs" id="btnResetAll">Tümünü varsayılana döndür</button>' : ''}</div>
  <p class="hint">Değerler kodun içine gömülü değildir; <code>rules/rules-tr.json</code> dosyasından okunur. Plan notları veya belediye yönetmeliği farklı bir değer öngörüyorsa bu projeye özel olarak değiştirebilirsiniz. Değişiklikler tüm hesaplara anında yansır ve proje ile birlikte saklanır.</p>
  ${GROUPS.map(([g, title]) => {
    const keys = Object.keys(base.params).filter((k) => k.startsWith(g + '.'));
    if (!keys.length) return '';
    return `<h3 class="h3">${esc(title)}</h3><div class="tbl-wrap"><table class="tbl compact rules"><thead><tr><th>Parametre</th><th>Varsayılan</th><th>Bu proje</th><th>Kaynak</th></tr></thead><tbody>
    ${keys.map((k) => { const m = base.params[k]; const o = ov[k]; return `<tr class="${o !== undefined ? 'hl' : ''}"><td>${esc(m.label)}${m.verify ? ' <span class="chip chip-verify" title="İlgili idare ile teyit edilmelidir">teyit</span>' : ''}<div class="muted mono">${esc(k)}</div></td><td>${fmt(m.value, Number.isInteger(m.value) ? 0 : 2)} ${esc(m.unit)}</td><td><input class="inp" type="number" step="any" data-rule="${esc(k)}" value="${o !== undefined ? esc(o) : ''}" placeholder="${esc(m.value)}"></td><td class="muted">${esc(m.source)}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  }).join('')}
  <h3 class="h3">Daire tipleri (hedef alanlar)</h3>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Tip</th><th>Hedef brüt</th><th>Asgari</th><th>Azami</th><th>Asgari dış cephe</th></tr></thead><tbody>
  ${Object.entries(base.unitTypes).map(([t, u]) => `<tr><td>${esc(u.label)}</td><td>${u.targetGross} m²</td><td>${u.minGross} m²</td><td>${u.maxGross} m²</td><td>${fmt(u.minFacade, 1)} m</td></tr>`).join('')}
  </tbody></table></div>
  <h3 class="h3">Oda asgari ölçüleri (Aşama 2 oda motorunda kullanılacak)</h3>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Mekân</th><th>Asgari alan</th><th>Asgari dar kenar</th><th>Kaynak</th></tr></thead><tbody>
  ${Object.values(base.rooms).map((r) => `<tr><td>${esc(r.label)}</td><td>${fmt(r.minArea, 1)} m²</td><td>${fmt(r.minWidth)} m</td><td class="muted">${esc(r.source)}</td></tr>`).join('')}
  </tbody></table></div>`;
}

export function mount(ctx, el) {
  el.addEventListener('change', (e) => {
    const k = e.target.dataset.rule;
    if (!k) return;
    const raw = e.target.value.trim().replace(',', '.');
    ctx.store.update((d) => {
      d.ruleOverrides = d.ruleOverrides || {};
      if (raw === '') delete d.ruleOverrides[k];
      else { const v = Number(raw); if (Number.isFinite(v) && v >= 0) d.ruleOverrides[k] = v; else toast('Geçersiz değer.', 'error'); }
    }, { label: 'parametre' });
  });
  const b = el.querySelector('#btnResetAll');
  if (b) b.addEventListener('click', () => ctx.store.update((d) => { d.ruleOverrides = {}; }, { label: 'parametre sıfırla' }));
}
