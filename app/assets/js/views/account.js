import { esc, toast } from '../ui/dom.js';
import { api } from '../services/api.js';
import { sectionHead } from './common.js';

export const requiresProject = false;
let mode = 'login';
let firmData = null, jobsData = null;
async function loadAccount(ctx) {
  try { firmData = await api.firm(); } catch (e) { firmData = { firm: null, limits: { plan: '—', projects: null } }; }
  try { jobsData = await api.jobs(); } catch { jobsData = { jobs: [], notifications: [] }; }
  if (ctx.route.view === 'hesap') ctx.rerender();
}

export function render(ctx) {
  if (!ctx.server.available || !ctx.server.configured) {
    return `${sectionHead('Hesap')}
    <div class="alert alert-info"><b>Yerel mod.</b> ${ctx.server.available ? 'Sunucu çalışıyor ancak veritabanı yapılandırılmamış' : 'Sunucu API\'sine ulaşılamadı'}; uygulama tamamen tarayıcıda çalışıyor. Projeleriniz bu tarayıcıda saklanır ve “Dışa aktar” ile yedeklenebilir.</div>
    <p class="hint">Kurulum: <code>config/config.sample.php</code> dosyasını <code>config/config.php</code> olarak kopyalayıp MySQL bilgilerinizi girin ve <code>sql/schema.mysql.sql</code> şemasını phpMyAdmin ile içe aktarın (ayrıntılar: README).</p>`;
  }
  if (ctx.user) {
    const f = firmData;
    return `${sectionHead('Hesap')}
    <div class="box"><b>${esc(ctx.user.name || '')}</b><div class="muted">${esc(ctx.user.email)}</div>
    <p>Projeleriniz hesabınıza bağlı olarak sunucuda saklanır.</p>
    <div class="row-end"><button class="btn" id="btnLogout">Çıkış yap</button></div></div>
    <h3 class="h3">Firma / ekip</h3>
    ${!f ? '<div class="muted">Yükleniyor…</div>' : f.firm ? `<div class="box"><b>${esc(f.firm.name)}</b> <span class="badge">${f.firm.role === 'owner' ? 'Yönetici' : 'Üye'}</span> <span class="badge">Plan: ${esc(f.limits.plan)}</span>
      <table class="tbl compact"><thead><tr><th>Üye</th><th>E-posta</th><th>Rol</th></tr></thead><tbody>${f.members.map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${m.firm_role === 'owner' ? 'Yönetici' : 'Üye'}</td></tr>`).join('')}</tbody></table>
      ${f.firm.role === 'owner' ? `<div class="row-between"><input class="inp" id="invEmail" type="email" placeholder="Davet edilecek e-posta (isteğe bağlı)" style="max-width:320px"><button class="btn btn-sm" id="btnInvite">Davet kodu oluştur</button></div>${f.invites.length ? `<div class="hint">Kullanılmamış davet kodları: ${f.invites.map((i) => `<code>${esc(i.code)}</code>${i.email ? ' (' + esc(i.email) + ')' : ''}`).join(', ')}</div>` : ''}` : ''}
      <p class="hint">Projeyi firmayla paylaşmak için proje açıkken "Kaydet" yanındaki seçeneği kullanın (Projeler ekranında da görünür). Paylaşılan projeleri tüm üyeler görüp düzenleyebilir; silme yalnızca sahibine aittir.</p>
      <div class="row-end"><button class="btn btn-sm btn-danger-ghost" id="btnLeave">Firmadan ayrıl</button></div></div>`
      : `<div class="grid2"><div class="box"><b>Firma oluştur</b><input class="inp" id="firmName" placeholder="Firma adı" maxlength="160"><div class="row-end"><button class="btn btn-sm btn-primary" id="btnFirm">Oluştur</button></div></div>
        <div class="box"><b>Davet koduyla katıl</b><input class="inp mono" id="joinCode" placeholder="16 karakterli kod" maxlength="16"><div class="row-end"><button class="btn btn-sm" id="btnJoin">Katıl</button></div></div></div>
        <p class="hint">Proje kotası: ${f.limits.projects === null ? 'sınırsız' : f.limits.projects} (plan: ${esc(f.limits.plan)}). Abonelik ödemesi harici ücretli servis gerektirdiğinden uygulamada yoktur; plan yönetici tarafından atanır.</p>`}
    <h3 class="h3">Arka plan görevleri ve bildirimler</h3>
    <div class="box"><div class="row-between"><span>Sunucudaki tüm projelerinizin yedeğini arka planda oluşturur (tarayıcıyı kapatsanız da devam eder; cPanel Cron ile çalışır).</span><button class="btn btn-sm" id="btnBackup">Yedek oluştur</button></div>
    ${jobsData ? `<table class="tbl compact"><thead><tr><th>#</th><th>Görev</th><th>Durum</th><th>Tarih</th><th></th></tr></thead><tbody>${jobsData.jobs.map((j) => `<tr><td>${j.id}</td><td>${j.type === 'backup' ? 'Proje yedeği' : 'E-posta'}</td><td>${{ queued: 'Sırada', running: 'Çalışıyor', done: '<span class="ok-t">Tamamlandı</span>', failed: '<span class="bad-t">Başarısız</span>' }[j.status] || esc(j.status)}${j.error ? ' – ' + esc(j.error) : ''}</td><td>${esc(j.created_at)}</td><td>${j.type === 'backup' && j.status === 'done' ? `<a class="btn btn-xs" href="${api.downloadUrl(j.id)}">İndir</a>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Görev yok.</td></tr>'}</tbody></table>
    ${jobsData.notifications.length ? `<h4 class="h4">Bildirimler</h4><ul class="notes">${jobsData.notifications.map((n) => `<li class="note ${n.read_at ? 'note-info' : 'note-warn'}"><span class="note-ic">${n.read_at ? '✓' : '●'}</span><span><b>${esc(n.title)}</b> – ${esc(n.body || '')} <span class="muted">${esc(n.created_at)}</span></span></li>`).join('')}</ul><div class="row-end"><button class="btn btn-xs" id="btnRead">Okundu işaretle</button></div>` : ''}` : '<div class="muted">Yükleniyor…</div>'}</div>`;
  }
  return `${sectionHead(mode === 'login' ? 'Giriş yap' : 'Hesap oluştur', 'Hesap, projelerinizi sunucuda saklamak ve farklı cihazlardan erişmek için gereklidir. Hesap olmadan da tüm hesaplama modülleri çalışır.')}
  <form class="auth box" id="authForm" autocomplete="on">
    ${mode === 'register' ? '<label class="lbl">Ad soyad<input class="inp" name="name" maxlength="120" autocomplete="name"></label>' : ''}
    <label class="lbl">E-posta<input class="inp" name="email" type="email" required autocomplete="email"></label>
    <label class="lbl">Şifre<input class="inp" name="password" type="password" required minlength="${mode === 'register' ? 10 : 1}" autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}"></label>
    ${mode === 'register' ? '<div class="hint">En az 10 karakter. Şifreniz sunucuda güvenli hash (bcrypt/argon2) ile saklanır.</div>' : ''}
    <div class="row-between"><button type="button" class="link" id="btnMode">${mode === 'login' ? 'Hesabınız yok mu? Kayıt olun' : 'Zaten hesabınız var mı? Giriş yapın'}</button>
    <button class="btn btn-primary" type="submit">${mode === 'login' ? 'Giriş yap' : 'Kayıt ol'}</button></div>
  </form>`;
}

export function mount(ctx, el) {
  const f = el.querySelector('#authForm');
  if (f) f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    try {
      const res = mode === 'login' ? await api.login(fd.get('email'), fd.get('password')) : await api.register(fd.get('email'), fd.get('password'), fd.get('name'));
      ctx.user = res.user;
      toast(mode === 'login' ? 'Giriş yapıldı.' : 'Hesap oluşturuldu.', 'ok');
      ctx.go(ctx.p ? 'projeler' : 'projeler');
    } catch (err) { toast(err.message, 'error'); }
  });
  const m = el.querySelector('#btnMode');
  if (m) m.addEventListener('click', () => { mode = mode === 'login' ? 'register' : 'login'; ctx.rerender(); });
  if (ctx.user && !firmData) loadAccount(ctx);
  const act = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg, 'ok'); firmData = null; jobsData = null; loadAccount(ctx); } catch (err) { toast(err.message, 'error'); } };
  const q = (id) => el.querySelector(id);
  if (q('#btnFirm')) q('#btnFirm').addEventListener('click', () => act(() => api.firmCreate(q('#firmName').value), 'Firma oluşturuldu.'));
  if (q('#btnJoin')) q('#btnJoin').addEventListener('click', () => act(() => api.firmJoin(q('#joinCode').value.trim()), 'Firmaya katıldınız.'));
  if (q('#btnInvite')) q('#btnInvite').addEventListener('click', () => act(async () => { const r = await api.firmInvite(q('#invEmail').value.trim()); toast('Davet kodu: ' + r.code, 'ok', 12000); }));
  if (q('#btnLeave')) q('#btnLeave').addEventListener('click', () => act(() => api.firmLeave(), 'Firmadan ayrıldınız.'));
  if (q('#btnBackup')) q('#btnBackup').addEventListener('click', () => act(() => api.backup(), 'Yedek görevi sıraya alındı.'));
  if (q('#btnRead')) q('#btnRead').addEventListener('click', () => act(() => api.readNotes()));
  const lo = el.querySelector('#btnLogout');
  if (lo) lo.addEventListener('click', async () => { try { await api.logout(); } catch { /* */ } ctx.user = null; firmData = null; jobsData = null; toast('Çıkış yapıldı.', 'ok'); ctx.rerender(); });
}
