/**
 * Mevzuat / proje parametreleri erişimi.
 * Değerler kodun içine gömülmez; rules-tr.json dosyasından okunur ve proje bazında override edilebilir.
 */
export function createRuleSet(base, overrides = {}) {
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
    unitType: (t) => base.unitTypes[t],
    unitTypes: base.unitTypes,
    room: (r) => base.rooms[r],
    program: (t) => (base.programs || {})[t] || [],
    rooms: base.rooms,
    keys: () => Object.keys(base.params),
    base,
    overrides,
  };
}
