import { esc, toast } from '../ui/dom.js';
import { api } from '../services/api.js';
import { sectionHead } from './common.js';

export const requiresProject = false;
let mode = 'login';

export function render(ctx) {
  if (!ctx.server.available || !ctx.server.configured) {
    return `${sectionHead('Hesap')}
    <div class="alert alert-info"><b>Yerel mod.</b> ${ctx.server.available ? 'Sunucu çalışıyor ancak veritabanı yapılandırılmamış' : 'Sunucu API\'sine ulaşılamadı'}; uygulama tamamen tarayıcıda çalışıyor. Projeleriniz bu tarayıcıda saklanır ve “Dışa aktar” ile yedeklenebilir.</div>
    <p class="hint">Kurulum: <code>config/config.sample.php</code> dosyasını <code>config/config.php</code> olarak kopyalayıp MySQL bilgilerinizi girin ve <code>sql/schema.mysql.sql</code> şemasını phpMyAdmin ile içe aktarın (ayrıntılar: README).</p>`;
  }
  if (ctx.user) {
    return `${sectionHead('Hesap')}
    <div class="box"><b>${esc(ctx.user.name || '')}</b><div class="muted">${esc(ctx.user.email)}</div>
    <p>Projeleriniz kullanıcı hesabınıza bağlı olarak sunucuda saklanır; başka kullanıcılar erişemez.</p>
    <div class="row-end"><button class="btn" id="btnLogout">Çıkış yap</button></div></div>`;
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
  const lo = el.querySelector('#btnLogout');
  if (lo) lo.addEventListener('click', async () => { try { await api.logout(); } catch { /* */ } ctx.user = null; toast('Çıkış yapıldı.', 'ok'); ctx.rerender(); });
}
