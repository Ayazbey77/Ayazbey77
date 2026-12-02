/** Küçük DOM yardımcıları – çerçevesiz (framework'süz) */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/** Olay delegasyonu */
export function on(root, type, selector, handler) {
  root.addEventListener(type, (e) => {
    const el = e.target.closest(selector);
    if (el && root.contains(el)) handler(e, el);
  });
}

export function fmt(v, d = 2) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—';
  return Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export const fmt0 = (v) => fmt(v, 0);

export function toast(msg, type = 'info', ms = 3500) {
  let host = $('#toasts');
  if (!host) { host = h('<div id="toasts" class="toasts" role="status" aria-live="polite"></div>'); document.body.appendChild(host); }
  const el = h(`<div class="toast toast-${type}">${esc(msg)}</div>`);
  host.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms);
}

/** Modal pencere. actions: [{label, value, primary, danger}] → Promise<value> */
export function modal({ title, body, actions = [{ label: 'Tamam', value: true, primary: true }], wide = false }) {
  return new Promise((resolve) => {
    const el = h(`<div class="modal-back" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal ${wide ? 'modal-wide' : ''}">
        <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Kapat">✕</button></div>
        <div class="modal-body"></div>
        <div class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.primary ? 'btn-primary' : ''} ${a.danger ? 'btn-danger' : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>
      </div></div>`);
    const b = el.querySelector('.modal-body');
    if (typeof body === 'string') b.innerHTML = body; else if (body) b.appendChild(body);
    const close = (v) => { el.remove(); document.removeEventListener('keydown', key); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') close(null); };
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-close]')) close(null);
      const btn = e.target.closest('[data-i]');
      if (btn) {
        const a = actions[+btn.dataset.i];
        close(a.collect ? a.collect(b) : a.value);
      }
    });
    document.addEventListener('keydown', key);
    document.body.appendChild(el);
    const first = el.querySelector('input,select,textarea,button.btn-primary');
    if (first) first.focus();
  });
}

export function download(filename, content, mime = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function slug(s) {
  return String(s || 'proje').toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c])).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'proje';
}
