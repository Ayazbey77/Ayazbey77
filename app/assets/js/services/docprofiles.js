/**
 * Belediyeye özgü belge etiketleri – kullanıcı düzeltmelerinden öğrenilir, tarayıcıda saklanır.
 * Veri: { labels: { alan: [etiket, ...] }, sources: { etiket: belediye } }
 */
const KEY = 'ayaz.docProfiles.v1';

export function loadLearned() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); return d && typeof d === 'object' && d.labels ? d : { labels: {}, sources: {} }; }
  catch { return { labels: {}, sources: {} }; }
}

export function learnedLabels() { return loadLearned().labels; }

/** Öğrenilen etiketi ekler; döndürür: yeni eklendiyse true */
export function addLearned(key, label, belediye) {
  if (!label || !/^[A-ZÇĞİÖŞÜ0-9 ().\/-]{2,40}$/.test(label)) return false;
  const d = loadLearned();
  const arr = d.labels[key] = d.labels[key] || [];
  if (arr.includes(label)) return false;
  arr.unshift(label);
  d.labels[key] = arr.slice(0, 12);
  d.sources[key + '|' + label] = belediye || 'Genel';
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* depolama dolu */ }
  return true;
}

export function learnedCount() { return Object.values(loadLearned().labels).reduce((a, b) => a + b.length, 0); }
export function clearLearned() { try { localStorage.removeItem(KEY); } catch { /* yok */ } }
export function learnedList() {
  const d = loadLearned();
  return Object.entries(d.labels).flatMap(([k, arr]) => arr.map((l) => ({ key: k, label: l, src: d.sources[k + '|' + l] || 'Genel' })));
}
