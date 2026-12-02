<?php
declare(strict_types=1);

namespace Ayaz;

/**
 * Belge yükleme – güvenli saklama.
 * - Boyut sınırı, uzantı + gerçek MIME (finfo) + dosya imzası (magic bytes) doğrulaması
 * - Rastgele dosya adı, web'den erişilemeyen depolama klasörü (storage/ .htaccess ile kapalı)
 * - Belge içeriği sunucuda çalıştırılmaz/yorumlanmaz; metin çıkarma tarayıcıda yapılır
 */
final class Documents
{
    private const MAX = 20 * 1024 * 1024;
    private const ALLOWED = [
        'pdf' => ['application/pdf'],
        'jpg' => ['image/jpeg'], 'jpeg' => ['image/jpeg'],
        'png' => ['image/png'],
        'webp' => ['image/webp'],
    ];
    private const TYPES = ['imar', 'cap', 'aplikasyon', 'kadastro', 'diger'];

    public static function storageDir(): string
    {
        $dir = Config::get('app.upload_dir') ?: APP_ROOT . '/storage/uploads';
        if (!is_dir($dir) && !@mkdir($dir, 0750, true)) throw new HttpError(500, 'Yükleme klasörü oluşturulamadı.');
        return rtrim($dir, '/');
    }

    /** Dosyayı doğrular; geçerliyse [ext, mime] döner */
    public static function validate(string $tmp, string $origName, int $size): array
    {
        if ($size <= 0) throw new HttpError(422, 'Dosya boş.');
        if ($size > self::MAX) throw new HttpError(413, 'Dosya 20 MB sınırını aşıyor.');
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        if (!isset(self::ALLOWED[$ext])) throw new HttpError(415, 'Desteklenmeyen dosya türü. PDF, JPG, PNG veya WEBP yükleyiniz.');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($tmp) ?: '';
        if (!in_array($mime, self::ALLOWED[$ext], true)) throw new HttpError(415, 'Dosya içeriği uzantısıyla uyuşmuyor.');
        $head = (string) file_get_contents($tmp, false, null, 0, 16);
        $sigOk = match ($ext) {
            'pdf' => str_starts_with($head, '%PDF-'),
            'jpg', 'jpeg' => str_starts_with($head, "\xFF\xD8\xFF"),
            'png' => str_starts_with($head, "\x89PNG\r\n\x1A\n"),
            'webp' => str_starts_with($head, 'RIFF') && substr($head, 8, 4) === 'WEBP',
            default => false,
        };
        if (!$sigOk) throw new HttpError(415, 'Dosya imzası geçersiz.');
        if ($ext !== 'pdf' && @getimagesize($tmp) === false) throw new HttpError(415, 'Görüntü dosyası okunamadı.');
        return [$ext === 'jpeg' ? 'jpg' : $ext, $mime];
    }

    public static function upload(array $u): array
    {
        $f = $_FILES['file'] ?? null;
        if (!$f || !is_array($f) || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) throw new HttpError(422, 'Dosya yüklenemedi.');
        if (!is_uploaded_file($f['tmp_name']) && !defined('AYAZ_TESTING')) throw new HttpError(400, 'Geçersiz yükleme.');
        [$ext, $mime] = self::validate($f['tmp_name'], (string) $f['name'], (int) $f['size']);
        $docType = in_array($_POST['doc_type'] ?? '', self::TYPES, true) ? $_POST['doc_type'] : 'diger';
        $projectId = null;
        if (!empty($_POST['project_id'])) {
            $projectId = V::id($_POST['project_id']);
            if (!Db::one('SELECT id FROM projects WHERE id = ? AND user_id = ?', [$projectId, $u['id']])) throw new HttpError(404, 'Proje bulunamadı.');
        }
        $stored = bin2hex(random_bytes(20)) . '.' . $ext;
        $dir = self::storageDir() . '/' . (int) $u['id'];
        if (!is_dir($dir) && !@mkdir($dir, 0750, true)) throw new HttpError(500, 'Yükleme klasörü oluşturulamadı.');
        $dest = $dir . '/' . $stored;
        $moved = defined('AYAZ_TESTING') ? rename($f['tmp_name'], $dest) : move_uploaded_file($f['tmp_name'], $dest);
        if (!$moved) throw new HttpError(500, 'Dosya kaydedilemedi.');
        @chmod($dest, 0640);
        $orig = V::str(basename((string) $f['name']), 200, true, 'Dosya adı');
        $id = Db::insert('INSERT INTO documents (user_id, project_id, original_name, stored_name, mime, size, sha256, doc_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
            $u['id'], $projectId, $orig, $stored, $mime, (int) $f['size'], hash_file('sha256', $dest), $docType, Db::now(),
        ]);
        return ['ok' => true, 'document' => ['id' => $id, 'name' => $orig, 'mime' => $mime, 'size' => (int) $f['size']]];
    }
}
