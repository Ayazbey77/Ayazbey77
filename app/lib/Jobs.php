<?php
declare(strict_types=1);

namespace Ayaz;

/**
 * Sunucu taraflı görev kuyruğu. İşler cPanel Cron ile çalışan cron/worker.php tarafından yürütülür;
 * kullanıcı tarayıcıyı kapatsa da devam eder. Tamamlanan işler bildirim (ve yapılandırılmışsa e-posta) üretir.
 * Desteklenen türler: backup (kullanıcının tüm projelerinin JSON yedeği), mail (e-posta gönderimi).
 */
final class Jobs
{
    public const TYPES = ['backup', 'mail'];

    public static function enqueue(array $u, string $type, array $payload = [], ?int $projectId = null): int
    {
        if (!in_array($type, self::TYPES, true)) throw new HttpError(422, 'Geçersiz görev türü.');
        $active = (int) (Db::one("SELECT COUNT(*) AS c FROM jobs WHERE user_id = ? AND status IN ('queued','running')", [$u['id']])['c'] ?? 0);
        if ($active >= 10) throw new HttpError(429, 'Bekleyen görev sayısı çok fazla.');
        return Db::insert('INSERT INTO jobs (user_id, project_id, type, status, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)', [$u['id'], $projectId, $type, 'queued', json_encode($payload, JSON_UNESCAPED_UNICODE), Db::now()]);
    }

    public static function list(array $u): array
    {
        $jobs = Db::all('SELECT id, type, status, error, created_at, finished_at FROM jobs WHERE user_id = ? ORDER BY id DESC LIMIT 30', [$u['id']]);
        $notes = Db::all('SELECT id, title, body, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', [$u['id']]);
        return ['ok' => true, 'jobs' => $jobs, 'notifications' => $notes];
    }

    public static function markRead(array $u): array
    {
        Db::exec('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [Db::now(), $u['id']]);
        return ['ok' => true];
    }

    /** Yedek dosyasını indirir (yalnızca sahibine) */
    public static function download(array $u, int $id): never
    {
        $j = Db::one("SELECT id, result FROM jobs WHERE id = ? AND user_id = ? AND type = 'backup' AND status = 'done'", [$id, $u['id']]);
        if (!$j) throw new HttpError(404, 'Yedek bulunamadı.');
        $res = json_decode((string) $j['result'], true);
        $file = self::backupDir() . '/' . (int) $u['id'] . '/' . basename((string) ($res['file'] ?? ''));
        if (!is_file($file)) throw new HttpError(404, 'Yedek dosyası bulunamadı.');
        header('Content-Type: application/json; charset=utf-8');
        header('Content-Disposition: attachment; filename="ayazstudio-yedek-' . $id . '.json"');
        header('X-Content-Type-Options: nosniff');
        readfile($file);
        exit;
    }

    private static function backupDir(): string
    {
        $d = Config::get('app.backup_dir') ?: APP_ROOT . '/storage/backups';
        if (!is_dir($d)) @mkdir($d, 0750, true);
        return rtrim($d, '/');
    }

    /** Kuyruktaki işleri yürütür (cron/worker.php çağırır) */
    public static function work(int $limit = 20): int
    {
        // Günlük temizlik: 30 günden eski giriş denemeleri
        Db::exec('DELETE FROM login_attempts WHERE attempted_at < ?', [gmdate('Y-m-d H:i:s', time() - 30 * 86400)]);
        $n = 0;
        while ($n < $limit) {
            $j = Db::one("SELECT * FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1");
            if (!$j) break;
            // Yarış koşuluna karşı: yalnızca hâlâ 'queued' ise al
            if (!Db::exec("UPDATE jobs SET status = 'running', started_at = ?, attempts = attempts + 1 WHERE id = ? AND status = 'queued'", [Db::now(), $j['id']])) continue;
            try {
                $payload = json_decode((string) $j['payload'], true) ?: [];
                $result = match ($j['type']) {
                    'backup' => self::doBackup((int) $j['user_id']),
                    'mail' => self::doMail($payload),
                    default => throw new \RuntimeException('Bilinmeyen görev'),
                };
                Db::exec("UPDATE jobs SET status = 'done', result = ?, finished_at = ? WHERE id = ?", [json_encode($result, JSON_UNESCAPED_UNICODE), Db::now(), $j['id']]);
                if ($j['type'] === 'backup') self::notify((int) $j['user_id'], 'Proje yedeğiniz hazır', "{$result['count']} proje yedeklendi. Hesap ekranından indirebilirsiniz.", (int) $j['id']);
            } catch (\Throwable $e) {
                $status = ((int) $j['attempts'] + 1) >= 3 ? 'failed' : 'queued';
                Db::exec('UPDATE jobs SET status = ?, error = ?, finished_at = ? WHERE id = ?', [$status, mb_substr($e->getMessage(), 0, 480), Db::now(), $j['id']]);
                if ($status === 'failed') self::notify((int) $j['user_id'], 'Görev başarısız', $e->getMessage());
            }
            $n++;
        }
        return $n;
    }

    private static function doBackup(int $uid): array
    {
        $rows = Db::all('SELECT id, name, building_type, data, updated_at FROM projects WHERE user_id = ? AND deleted_at IS NULL', [$uid]);
        $dir = self::backupDir() . '/' . $uid;
        if (!is_dir($dir) && !@mkdir($dir, 0750, true)) throw new \RuntimeException('Yedek klasörü oluşturulamadı.');
        $file = gmdate('Ymd-His') . '-' . bin2hex(random_bytes(4)) . '.json';
        $out = ['app' => 'ayaz-studio', 'created_at' => Db::now(), 'projects' => array_map(fn ($r) => ['id' => (int) $r['id'], 'name' => $r['name'], 'building_type' => $r['building_type'], 'updated_at' => $r['updated_at'], 'data' => json_decode((string) $r['data'], true)], $rows)];
        if (file_put_contents("$dir/$file", json_encode($out, JSON_UNESCAPED_UNICODE)) === false) throw new \RuntimeException('Yedek yazılamadı.');
        return ['file' => $file, 'count' => count($rows)];
    }

    private static function doMail(array $p): array
    {
        if (!Config::get('mail.enabled', false)) return ['sent' => false, 'reason' => 'E-posta yapılandırılmamış'];
        $to = V::email($p['to'] ?? '');
        $from = (string) Config::get('mail.from', 'noreply@localhost');
        $subject = '=?UTF-8?B?' . base64_encode((string) ($p['subject'] ?? 'AYAZ STUDIO')) . '?=';
        $headers = "From: $from\r\nContent-Type: text/plain; charset=UTF-8\r\n";
        if (!@mail($to, $subject, (string) ($p['body'] ?? ''), $headers)) throw new \RuntimeException('E-posta gönderilemedi.');
        return ['sent' => true];
    }

    private static function notify(int $uid, string $title, string $body, ?int $jobId = null): void
    {
        Db::exec('INSERT INTO notifications (user_id, title, body, created_at) VALUES (?, ?, ?, ?)', [$uid, $title, $body . ($jobId ? " [görev #$jobId]" : ''), Db::now()]);
        if (Config::get('mail.enabled', false) && Config::get('mail.notify', true)) {
            $u = Db::one('SELECT email FROM users WHERE id = ?', [$uid]);
            if ($u) Db::exec('INSERT INTO jobs (user_id, type, status, payload, created_at) VALUES (?, ?, ?, ?, ?)', [$uid, 'mail', 'queued', json_encode(['to' => $u['email'], 'subject' => "AYAZ STUDIO: $title", 'body' => $body], JSON_UNESCAPED_UNICODE), Db::now()]);
        }
    }
}
