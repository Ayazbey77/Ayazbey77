import { listLocal, loadLocal, deleteLocal, migrate, newProject } from '../state/store.js';
import { esc, toast, modal, download, slug } from '../ui/dom.js';
import { api } from '../services/api.js';
import * as G from '../core/geometry.js';
import { field, SRC } from '../core/fields.js';
import { waContactUrl, waCompany } from '../services/whatsapp.js';

export const requiresProject = false;

let serverList = null;

export function render(ctx) {
  const local = listLocal();
  const fmtDate = (s) => { try { return new Date(s).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return s; } };
  return `
  <div class="hero">
    <div class="hero-txt">
      <div class="eyebrow">AYAZ STUDIO · Mimari ön etüt platformu</div>
      <h1>Parselden mimariye, mimariden metraja.</h1>
      <p>İmar durumunu aktarın, parsel geometrisini doğrulayın, yapılaşma haklarını hesaplayın ve ölçülü kat planı alternatiflerini karşılaştırın. Tüm hesaplar kurallı ve tekrarlanabilirdir; harici servis veya API anahtarı kullanılmaz.</p>
      <div class="hero-actions">
        <button class="btn btn-primary btn-lg" data-act="new">+ Yeni proje</button>
        <button class="btn btn-lg" data-act="demo">Örnek proje ile dene</button>
        ${waContactUrl() ? `<a class="btn btn-lg btn-wa" href="${waContactUrl()}" target="_blank" rel="noopener">WhatsApp ile ${esc(waCompany())}'a yazın</a>` : ''}
        <label class="btn btn-lg btn-ghost">Proje dosyası aç (.json)<input type="file" accept=".json,application/json" data-act="import" hidden></label>
      </div>
    </div>
    <div class="hero-stages">
      ${['Belge aktarımı', 'Parsel geometrisi', 'İmar hesabı', 'Kat & daire kurgusu', 'Plan ve rapor'].map((s, i) => `<div class="hs"><span>${i + 1}</span>${s}</div>`).join('')}
    </div>
  </div>
  <div class="cards-head"><h2>Tarayıcıdaki projeler</h2><span class="muted">${local.length} proje</span></div>
  ${local.length ? `<div class="cards">${local.map((p) => `
    <article class="card proj ${ctx.p && ctx.p.id === p.id ? 'current' : ''}">
      <div class="card-top"><span class="badge">${esc(p.buildingType === 'apartman' ? 'Apartman' : p.buildingType)}</span>${p.serverId ? '<span class="badge badge-ok">Sunucuda</span>' : ''}</div>
      <h3>${esc(p.name)}</h3>
      <div class="muted">Son değişiklik: ${esc(fmtDate(p.updatedAt))}</div>
      <div class="card-actions">
        <button class="btn btn-primary btn-sm" data-open="${esc(p.id)}">Aç</button>
        <button class="btn btn-sm" data-export="${esc(p.id)}">Dışa aktar</button>
        <button class="btn btn-sm" data-dup="${esc(p.id)}">Kopyala</button>
        <button class="btn btn-sm btn-danger-ghost" data-del="${esc(p.id)}">Sil</button>
      </div>
    </article>`).join('')}</div>` : '<div class="empty">Henüz proje yok. “Yeni proje” ile başlayın veya örnek projeyi deneyin.</div>'}
  ${ctx.user ? `<div class="cards-head"><h2>Sunucudaki projeler</h2><button class="btn btn-sm" data-act="refresh-server">Yenile</button></div>
    <div id="serverProjects">${serverList ? serverListHtml(serverList) : '<div class="muted">Yükleniyor…</div>'}</div>` : `<div class="info-band">${ctx.server.configured ? 'Projelerinizi sunucuda saklamak ve farklı cihazlardan erişmek için <a href="#/hesap">giriş yapın</a>.' : 'Sunucu veritabanı yapılandırılmamış: uygulama tamamen tarayıcıda (yerel modda) çalışıyor. Projeler bu tarayıcıda saklanır; dışa aktarma ile yedekleyebilirsiniz.'}</div>`}
  `;
}

function serverListHtml(list) {
  if (!list.length) return '<div class="muted">Sunucuda kayıtlı proje yok.</div>';
  return `<table class="tbl"><thead><tr><th>Proje</th><th>Tür</th><th>Güncelleme</th><th></th></tr></thead><tbody>${list.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.building_type)}</td><td>${esc(p.updated_at)}</td><td class="r"><button class="btn btn-sm" data-sopen="${p.id}">Aç</button> <button class="btn btn-sm btn-danger-ghost" data-sdel="${p.id}">Sil</button></td></tr>`).join('')}</tbody></table>`;
}

export function mount(ctx, el) {
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button,[data-act]');
    if (!t) return;
    if (t.dataset.act === 'new') {
      const name = await modal({ title: 'Yeni proje', body: '<label class="lbl">Proje adı<input class="inp" id="npName" value="Yeni proje" maxlength="120"></label>', actions: [{ label: 'Vazgeç', value: null }, { label: 'Oluştur', primary: true, collect: (b) => b.querySelector('#npName').value.trim() || 'Yeni proje' }] });
      if (name) ctx.createProject(name);
    }
    if (t.dataset.act === 'demo') ctx.openProject(demoProject());
    if (t.dataset.act === 'refresh-server') { serverList = null; loadServer(ctx); }
    if (t.dataset.open) { const p = loadLocal(t.dataset.open); if (p) ctx.openProject(p); else toast('Proje bulunamadı.', 'error'); }
    if (t.dataset.export) { const p = loadLocal(t.dataset.export); if (p) download(`${slug(p.name)}.ayazstudio.json`, JSON.stringify(p, null, 2), 'application/json'); }
    if (t.dataset.dup) { const p = loadLocal(t.dataset.dup); if (p) { const c = migrate({ ...p, id: newProject().id, serverId: null, name: p.name + ' (kopya)' }); ctx.openProject(c); } }
    if (t.dataset.del) {
      const ok = await modal({ title: 'Projeyi sil', body: 'Bu proje tarayıcıdan kalıcı olarak silinecek. Emin misiniz?', actions: [{ label: 'Vazgeç', value: false }, { label: 'Sil', value: true, danger: true }] });
      if (ok) { deleteLocal(t.dataset.del); if (ctx.p && ctx.p.id === t.dataset.del) { ctx.store.project = null; localStorage.removeItem('ayazstudio.last'); } ctx.rerender(); }
    }
    if (t.dataset.sopen) {
      try { const r = await api.getProject(t.dataset.sopen); const p = migrate({ ...r.project.data, serverId: r.project.id }); ctx.openProject(p); }
      catch (err) { toast(err.message, 'error'); }
    }
    if (t.dataset.sdel) {
      const ok = await modal({ title: 'Sunucudaki projeyi sil', body: 'Proje sunucudan silinecek (yerel kopya etkilenmez).', actions: [{ label: 'Vazgeç', value: false }, { label: 'Sil', value: true, danger: true }] });
      if (ok) { try { await api.deleteProject(t.dataset.sdel); serverList = null; loadServer(ctx); } catch (err) { toast(err.message, 'error'); } }
    }
  });
  const imp = el.querySelector('[data-act="import"]');
  if (imp) imp.addEventListener('change', async () => {
    const f = imp.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || typeof data !== 'object' || !data.parcel || !data.zoning) throw new Error('Geçerli bir AYAZ STUDIO proje dosyası değil.');
      ctx.openProject(migrate({ ...data, id: newProject().id, serverId: null }));
      toast('Proje içe aktarıldı.', 'ok');
    } catch (err) { toast('İçe aktarılamadı: ' + err.message, 'error'); }
  });
  if (ctx.user && !serverList) loadServer(ctx);
}

async function loadServer(ctx) {
  try { const r = await api.listProjects(); serverList = r.projects || []; }
  catch (e) { serverList = []; toast('Sunucu projeleri alınamadı: ' + e.message, 'error'); }
  const host = document.getElementById('serverProjects');
  if (host) host.innerHTML = serverListHtml(serverList);
}

/** Örnek proje: 25 × 40 m, belge tarzı değerler elle girilmiş gibi işaretlenir (örnek olduğu açıkça belirtilir) */
export function demoProject() {
  const p = newProject('Örnek – 25×40 m parsel');
  p.parcel.method = 'rect';
  p.parcel.input.rect = { w: 25, d: 40 };
  p.parcel.points = G.rectangle(25, 40);
  p.parcel.frontEdges = [0];
  p.parcel.source = 'Örnek veri (elle)';
  p.location.il = field('Örnek il'); p.location.ada = field(100); p.location.parsel = field(1);
  p.zoning.taks = field(0.3); p.zoning.kaks = field(1.5); p.zoning.maxFloors = field(5); p.zoning.hmax = field(15.5);
  p.zoning.front = field(5); p.zoning.side = field(3); p.zoning.rear = field(3);
  p.zoning.nizam = field('ayrik');
  p.zoning.basementCount = field(1, SRC.USER);
  p.design.typicalMix = ['1+1', '2+1', '2+1'];
  return p;
}
