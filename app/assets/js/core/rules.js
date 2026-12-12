/**
 * Mevzuat / proje parametreleri erişimi.
 * Değerler kodun içine gömülmez; rules-tr.json dosyasından okunur ve proje bazında override edilebilir.
 */
export function createRuleSet(base, overrides = {}, opts = {}) {
  // Kullanıcının daire tipi için istediği brüt m² (hedef); asgari/azami aralık hedefe göre genişletilir
  const targets = opts.unitTargets || {};
  const unitTypes = {};
  for (const [t, u] of Object.entries(base.unitTypes)) {
    const v = Number(targets[t]);
    if (Number.isFinite(v) && v >= 20 && v <= 1000 && !u.commercial && t !== 'Villa') {
      unitTypes[t] = { ...u, targetGross: v, minGross: Math.min(u.minGross, Math.round(v * 0.8)), maxGross: Math.max(u.maxGross, Math.round(v * 1.25)), baseTarget: u.targetGross, recMinGross: u.minGross, custom: true };
    } else unitTypes[t] = u;
  }
  const get = (key) => {
    if (overrides && Object.prototype.hasOwnProperty.call(overrides, key) && Number.isFinite(Number(overrides[key]))) return Number(overrides[key]);
    const p = base.params[key];
    if (!p) throw new Error(`Tanımsız mevzuat parametresi: ${key}`);
    return p.value;
  };
  const meta = (key) => ({ ...(base.params[key] || {}), key, value: get(key), overridden: overrides && key in overrides });
  return {
    id: base.id,
    version: base.version,
    disclaimer: base.disclaimer,
    get,
    meta,
    unitType: (t) => unitTypes[t],
    unitTypes,
    room: (r) => base.rooms[r],
    program: (t) => (base.programs || {})[t] || [],
    rooms: base.rooms,
    keys: () => Object.keys(base.params),
    base,
    overrides,
  };
}
