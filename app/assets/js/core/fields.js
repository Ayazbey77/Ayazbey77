/**
 * Veri kaynağı ve doğrulama durumu modeli.
 * src: 'doc'  – belgeden aktarılan
 *      'user' – kullanıcının elle girdiği
 *      'calc' – sistem tarafından hesaplanan
 * st:  'verified' | 'unverified' | 'conflict' | 'missing'
 */
export const SRC = { DOC: 'doc', USER: 'user', CALC: 'calc' };
export const ST = { VERIFIED: 'verified', UNVERIFIED: 'unverified', CONFLICT: 'conflict', MISSING: 'missing' };

export const SRC_LABEL = { doc: 'Belgeden', user: 'Elle girildi', calc: 'Hesaplandı' };
export const ST_LABEL = { verified: 'Teyitli', unverified: 'Teyit bekliyor', conflict: 'Çelişkili', missing: 'Eksik' };

export function field(v, src = SRC.USER, extra = {}) {
  const empty = v === null || v === undefined || v === '';
  return {
    v: empty ? null : v,
    src,
    st: empty ? ST.MISSING : src === SRC.USER ? ST.VERIFIED : src === SRC.CALC ? ST.VERIFIED : ST.UNVERIFIED,
    ...extra,
  };
}

/** Kullanıcı bir değeri elle değiştirdiğinde */
export function userEdit(f, v) {
  const empty = v === null || v === undefined || v === '';
  return { ...(f || {}), v: empty ? null : v, src: SRC.USER, st: empty ? ST.MISSING : ST.VERIFIED, alternatives: undefined, prevDoc: f && f.src === SRC.DOC ? f.v : f?.prevDoc };
}

/** Kullanıcı belgeden gelen değeri teyit ettiğinde */
export function confirm(f) { return f && f.v !== null ? { ...f, st: ST.VERIFIED, verifiedAt: new Date().toISOString() } : f; }

export const val = (f) => (f && typeof f === 'object' && 'v' in f ? f.v : f);
export const num = (f) => { const v = val(f); if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
