/** Dosyayı kullanıcıya verir: claude.ai içinde downloads yeteneği, normal sitede indirme bağlantısı, destekleyen telefonda paylaşım. */
let izin = null;
export const hazirla = () => (izin ??= (async () => { try { return (await window.claude?.use?.('downloads')) || null; } catch { return null; } })());
export async function indir(filename, data) {
  const d = await hazirla();
  if (d) { try { await d.save({ filename, data }); return { tamam: true }; } catch (e) { return { tamam: false, mesaj: e?.name === 'AbortError' ? 'Kaydetme iptal edildi.' : `Kaydedilemedi: ${e?.message || 'izin verilmedi'}` }; } }
  try {
    const u = URL.createObjectURL(data), a = document.createElement('a'); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    return { tamam: true };
  } catch (e) { return { tamam: false, mesaj: `İndirilemedi: ${e?.message || e}` }; }
}
export const paylasilir = (filename, data) => { try { return !!navigator.canShare?.({ files: [new File([data], filename, { type: data.type })] }); } catch { return false; } };
export async function paylas(filename, data) {
  try { await navigator.share({ files: [new File([data], filename, { type: data.type })], title: filename }); return { tamam: true }; } catch (e) { return e?.name === 'AbortError' ? { tamam: false } : { tamam: false, mesaj: 'Paylaşılamadı. İndirip gönderin.' }; }
}
