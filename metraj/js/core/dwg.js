/** DWG -> DXF çevirici (LibreDWG, WebAssembly). Dosya cihazdan dışarı çıkmaz. */
export async function dwgToDxf(bytes, { createModule, locateFile } = {}) {
  if (!createModule) { const v = await import('../../vendor/libredwg/libredwg-web.js'); createModule = v.createModule || v.default; }
  const mod = await createModule(locateFile ? { locateFile } : {});
  mod.FS.writeFile('in.dwg', bytes);
  const code = mod.dwg_write_dxf('in.dwg', 'out.dxf');
  let out = null;
  try { out = mod.FS.readFile('out.dxf'); } catch { /* çıktı yok */ }
  mod.FS.unlink('in.dwg');
  // LibreDWG: 128 ve üzeri kritik hata; altı okunabilen küçük uyumsuzluk
  if (!out || !out.length || code >= 128) throw new Error(`DWG çevrilemedi (kod ${code}). Dosyayı CAD programında "Farklı Kaydet → DXF" ile kaydedip yeniden deneyin.`);
  return { dxf: out, warningCode: code };
}
export const isDwg = (b) => b.length > 6 && b[0] === 65 && b[1] === 67 && b[2] === 49 && b[3] === 48; // "AC10.."
