/**
 * WhatsApp iletişimi – yalnızca wa.me bağlantısı açılır; API, anahtar veya harici servis çağrısı yoktur.
 * Numara config.php > contact.whatsapp ile tanımlanır.
 */
const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.content || '';
export const waNumber = () => meta('wa-number').replace(/\D+/g, '');
export const waCompany = () => meta('wa-company') || 'Ayaz İnşaat';
/** Firmaya yazma bağlantısı (numara yoksa null) */
export function waContactUrl(text) {
  const n = waNumber();
  if (!n) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(text || meta('wa-message'))}`;
}
/** Kişi seçerek paylaşma bağlantısı (numarasız) */
export const waShareUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export function initFab() {
  const a = document.getElementById('waFab');
  const url = waContactUrl();
  if (a && url) { a.href = url; a.hidden = false; }
}
