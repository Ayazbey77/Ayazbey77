<?php
declare(strict_types=1);
/**
 * AYAZ STUDIO – PHP arka uç testleri
 * SQLite ile geçici veritabanı kurar, PHP yerleşik sunucusunu başlatır ve API'yi HTTP üzerinden sınar.
 * Çalıştırma: php tests/php/run.php
 */
const ROOT = __DIR__ . '/../..';
$tmp = sys_get_temp_dir() . '/ayaz-test-' . bin2hex(random_bytes(4));
mkdir($tmp);
$db = "$tmp/test.sqlite";
$pdo = new PDO("sqlite:$db");
$sql = preg_replace('/^--.*$/m', '', file_get_contents(ROOT . '/app/sql/schema.sqlite.sql'));
foreach (array_filter(array_map('trim', explode(';', $sql))) as $q) $pdo->exec($q);
file_put_contents("$tmp/config.php", "<?php return ['db' => ['dsn' => 'sqlite:$db', 'user' => null, 'pass' => null], 'app' => ['base_path' => '/app/', 'upload_dir' => '$tmp/uploads', 'backup_dir' => '$tmp/backups', 'register_per_hour' => 100], 'plans' => ['bireysel' => ['projects' => 3], 'standart' => ['projects' => 100, 'members' => 3]]];");

$port = 18000 + random_int(0, 999);
$proc = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", '-t', ROOT], [1 => ['file', "$tmp/server.log", 'a'], 2 => ['file', "$tmp/server.log", 'a']], $pipes, null, ['AYAZ_CONFIG' => "$tmp/config.php"] + getenv());
usleep(400000);

$pass = 0; $fail = 0;
function ok(bool $c, string $name): void { global $pass, $fail; if ($c) { $pass++; echo "  ✓ $name\n"; } else { $fail++; echo "  ✗ $name\n"; } }

final class Client {
    public array $cookies = [];
    public string $csrf = '';
    public function __construct(private int $port) {}
    public function req(string $action, string $method = 'GET', ?array $body = null, bool $withCsrf = true): array {
        $headers = ['Accept: application/json'];
        if ($this->cookies) $headers[] = 'Cookie: ' . implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($this->cookies), $this->cookies));
        if ($method === 'POST') { $headers[] = 'Content-Type: application/json'; if ($withCsrf) $headers[] = 'X-CSRF-Token: ' . $this->csrf; }
        $ctx = stream_context_create(['http' => ['method' => $method, 'header' => implode("\r\n", $headers), 'content' => $body !== null ? json_encode($body) : '', 'ignore_errors' => true]]);
        $res = file_get_contents("http://127.0.0.1:{$this->port}/app/api/?r=$action", false, $ctx);
        $status = 0;
        foreach ($http_response_header as $h) {
            if (preg_match('#^HTTP/\S+ (\d+)#', $h, $m)) $status = (int) $m[1];
            if (preg_match('/^Set-Cookie: ([^=]+)=([^;]*)/i', $h, $m)) $this->cookies[$m[1]] = $m[2];
        }
        $data = json_decode((string) $res, true) ?? [];
        if (!empty($data['csrf'])) $this->csrf = $data['csrf'];
        return [$status, $data];
    }
}

try {
    echo "API\n";
    $a = new Client($port);
    [$s, $d] = $a->req('health');
    ok($s === 200 && $d['db'] === true, 'health: veritabanı bağlı');
    [$s] = $a->req('auth.register', 'POST', ['email' => 'a@ornek.com', 'password' => 'cokgizlisifre1'], false);
    ok($s === 403, 'CSRF belirteci olmadan POST reddedilir');
    [$s, $d] = $a->req('auth.register', 'POST', ['email' => 'a@ornek.com', 'password' => 'kisa']);
    ok($s === 422, 'Kısa şifre reddedilir');
    [$s, $d] = $a->req('auth.register', 'POST', ['email' => 'gecersiz', 'password' => 'cokgizlisifre1']);
    ok($s === 422, 'Geçersiz e-posta reddedilir');
    [$s, $d] = $a->req('auth.register', 'POST', ['email' => 'A@Ornek.com', 'password' => 'cokgizlisifre1', 'name' => 'Test Kullanıcı']);
    ok($s === 200 && $d['user']['email'] === 'a@ornek.com', 'Kayıt + otomatik giriş (e-posta küçük harfe çevrilir)');
    $hash = $pdo->query("SELECT password_hash FROM users WHERE email='a@ornek.com'")->fetchColumn();
    ok(str_starts_with($hash, '$argon2id$') || str_starts_with($hash, '$2y$'), 'Şifre güvenli hash ile saklanır');
    [$s] = $a->req('auth.register', 'POST', ['email' => 'a@ornek.com', 'password' => 'cokgizlisifre1']);
    ok($s === 409, 'Aynı e-posta ile ikinci kayıt engellenir');
    $proj = ['schema' => 1, 'name' => 'P1', 'parcel' => ['points' => [[0, 0], [20, 0], [20, 30], [0, 30]]], 'zoning' => ['taks' => ['v' => 0.3, 'src' => 'doc', 'st' => 'unverified']]];
    [$s, $d] = $a->req('projects.save', 'POST', ['name' => 'P1', 'building_type' => 'apartman', 'data' => $proj]);
    ok($s === 200 && $d['id'] > 0, 'Proje kaydedilir');
    $pid = $d['id'];
    [$s, $d] = $a->req('projects.save', 'POST', ['id' => $pid, 'name' => 'P1 güncel', 'building_type' => 'apartman', 'data' => $proj]);
    ok($s === 200 && $d['id'] === $pid, 'Proje güncellenir');
    [$s, $d] = $a->req('projects.list');
    ok($s === 200 && count($d['projects']) === 1 && $d['projects'][0]['name'] === 'P1 güncel', 'Proje listesi');
    [$s, $d] = $a->req("projects.get&id=$pid");
    ok($s === 200 && $d['project']['data']['zoning']['taks']['src'] === 'doc', 'Kaynak/teyit bilgisi saklanır');
    [$s, $d] = $a->req("projects.versions&id=$pid");
    ok($s === 200 && count($d['versions']) === 2, 'Sürüm geçmişi tutulur');
    [$s] = $a->req('projects.save', 'POST', ['name' => 'X', 'building_type' => 'apartman', 'data' => ['foo' => 1]]);
    ok($s === 422, 'Geçersiz proje verisi reddedilir');
    [$s] = $a->req('projects.save', 'POST', ['name' => "x'); DROP TABLE users; --", 'building_type' => 'apartman', 'data' => $proj]);
    ok($s === 200 && (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() === 1, 'SQL enjeksiyonu etkisiz (hazırlanmış ifadeler)');

    $b = new Client($port);
    $b->req('health');
    $b->req('auth.register', 'POST', ['email' => 'b@ornek.com', 'password' => 'baskasifre123']);
    [$s] = $b->req("projects.get&id=$pid");
    ok($s === 404, 'Başka kullanıcının projesine erişilemez');
    [$s] = $b->req('projects.delete', 'POST', ['id' => $pid]);
    ok($s === 404, 'Başka kullanıcının projesi silinemez');
    [$s, $d] = $b->req('auth.logout', 'POST', []);
    ok($s === 200, 'Çıkış');
    [$s] = $b->req('projects.list');
    ok($s === 401, 'Çıkıştan sonra yetkisiz');
    for ($i = 0; $i < 8; $i++) $b->req('auth.login', 'POST', ['email' => 'a@ornek.com', 'password' => 'yanlis-sifre']);
    [$s] = $b->req('auth.login', 'POST', ['email' => 'a@ornek.com', 'password' => 'cokgizlisifre1']);
    ok($s === 429, 'Kaba kuvvet denemesi sınırlanır');
    [$s] = $a->req('projects.delete', 'POST', ['id' => $pid]);
    ok($s === 200, 'Sahibi projeyi silebilir');
    [$s] = $a->req('bilinmeyen.islem');
    ok($s === 404, 'Tanımsız işlem reddedilir');

    echo "Firma ve paylaşım\n";
    $o = new Client($port); $o->req('health'); $o->req('auth.register', 'POST', ['email' => 'sahip@ornek.com', 'password' => 'sahipsifre123']);
    [$s, $d] = $o->req('firm.create', 'POST', ['name' => 'Ayaz İnşaat']);
    ok($s === 200 && $d['firm']['role'] === 'owner', 'Firma oluşturulur, oluşturan yönetici olur');
    [$s, $d] = $o->req('firm.invite', 'POST', []);
    $code = $d['code'] ?? '';
    ok($s === 200 && strlen($code) === 16, 'Davet kodu üretilir');
    $m = new Client($port); $m->req('health'); $m->req('auth.register', 'POST', ['email' => 'uye@ornek.com', 'password' => 'uyesifre1234']);
    [$s, $d] = $m->req('firm.join', 'POST', ['code' => $code]);
    ok($s === 200 && count($d['members']) === 2, 'Üye davet koduyla katılır');
    [$s] = $m->req('firm.join', 'POST', ['code' => $code]);
    ok($s === 409, 'Kod tekrar kullanılamaz / zaten üye');
    [$s, $d] = $o->req('projects.save', 'POST', ['name' => 'Firma projesi', 'building_type' => 'apartman', 'data' => $proj, 'share_with_firm' => true]);
    $fp = $d['id'];
    [$s, $d] = $o->req('projects.save', 'POST', ['name' => 'Özel proje', 'building_type' => 'apartman', 'data' => $proj]);
    $pp = $d['id'];
    [$s, $d] = $m->req('projects.list');
    $names = array_column($d['projects'], 'name');
    ok(in_array('Firma projesi', $names, true) && !in_array('Özel proje', $names, true), 'Üye yalnızca paylaşılan firma projesini görür');
    [$s] = $m->req("projects.get&id=$pp");
    ok($s === 404, 'Paylaşılmayan projeye üye erişemez');
    [$s] = $m->req('projects.save', 'POST', ['id' => $fp, 'name' => 'Firma projesi (üye düzenledi)', 'building_type' => 'apartman', 'data' => $proj]);
    ok($s === 200, 'Üye paylaşılan projeyi düzenleyebilir');
    [$s] = $m->req('projects.delete', 'POST', ['id' => $fp]);
    ok($s === 404, 'Üye başkasının projesini silemez');
    [$s] = $b->req('projects.list'); // b çıkış yapmıştı
    $q = new Client($port); $q->req('health'); $q->req('auth.register', 'POST', ['email' => 'kota@ornek.com', 'password' => 'kotasifre123']);
    for ($i = 0; $i < 3; $i++) $q->req('projects.save', 'POST', ['name' => "K$i", 'building_type' => 'apartman', 'data' => $proj]);
    [$s] = $q->req('projects.save', 'POST', ['name' => 'K4', 'building_type' => 'apartman', 'data' => $proj]);
    ok($s === 402, 'Plan proje kotası uygulanır');

    echo "Görev kuyruğu\n";
    [$s, $d] = $o->req('jobs.backup', 'POST', []);
    ok($s === 200 && $d['id'] > 0, 'Yedek görevi kuyruğa eklenir');
    $out = shell_exec('AYAZ_CONFIG=' . escapeshellarg("$tmp/config.php") . ' ' . escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(ROOT . '/app/cron/worker.php'));
    ok(str_contains((string) $out, 'görev işlendi'), 'Cron işçisi komut satırından çalışır');
    [$s, $d] = $o->req('jobs.list');
    ok($d['jobs'][0]['status'] === 'done' && str_contains($d['notifications'][0]['title'], 'yedeğiniz hazır'), 'Görev tamamlanır ve bildirim oluşur');
    $ctx = stream_context_create(['http' => ['header' => 'Cookie: ' . implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($o->cookies), $o->cookies)), 'ignore_errors' => true]]);
    $dl = json_decode((string) file_get_contents("http://127.0.0.1:$port/app/api/?r=jobs.download&id={$d['jobs'][0]['id']}", false, $ctx), true);
    ok(isset($dl['projects']) && count($dl['projects']) === 2, 'Yedek dosyası sahibine indirilir');
    [$s] = $m->req("jobs.download&id={$d['jobs'][0]['id']}");
    ok($s === 404, 'Başkasının yedeği indirilemez');
    $code403 = @file_get_contents("http://127.0.0.1:$port/app/cron/worker.php", false, stream_context_create(['http' => ['ignore_errors' => true]]));
    ok(!str_contains((string) $code403, 'görev işlendi'), 'İşçi web üzerinden çalışmaz');

    echo "Belge doğrulama\n";
    putenv("AYAZ_CONFIG=$tmp/config.php");
    define('AYAZ_TESTING', true);
    require ROOT . '/app/lib/bootstrap.php';
    $f = "$tmp/a.pdf"; file_put_contents($f, "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    try { $r = Ayaz\Documents::validate($f, 'imar.pdf', filesize($f)); ok($r[0] === 'pdf', 'Geçerli PDF kabul edilir'); } catch (Throwable $e) { ok(false, 'Geçerli PDF kabul edilir: ' . $e->getMessage()); }
    $f2 = "$tmp/b.pdf"; file_put_contents($f2, "<?php echo 'x'; ?>");
    try { Ayaz\Documents::validate($f2, 'imar.pdf', filesize($f2)); ok(false, 'Sahte PDF reddedilir'); } catch (Ayaz\HttpError $e) { ok($e->status === 415, 'Sahte PDF (PHP içerikli) reddedilir'); }
    $f3 = "$tmp/c.php"; file_put_contents($f3, "%PDF-1.4");
    try { Ayaz\Documents::validate($f3, 'x.php', filesize($f3)); ok(false, 'PHP uzantısı reddedilir'); } catch (Ayaz\HttpError $e) { ok($e->status === 415, 'PHP uzantılı dosya reddedilir'); }
    $png = "$tmp/d.png"; $im = imagecreatetruecolor(4, 4); imagepng($im, $png);
    if (function_exists('imagecreatetruecolor')) { try { $r = Ayaz\Documents::validate($png, 'kroki.png', filesize($png)); ok($r[0] === 'png', 'Geçerli PNG kabul edilir'); } catch (Throwable $e) { ok(false, 'PNG: ' . $e->getMessage()); } }
    try { Ayaz\Documents::validate($f, 'imar.pdf', 25 * 1024 * 1024); ok(false, 'Büyük dosya'); } catch (Ayaz\HttpError $e) { ok($e->status === 413, 'Boyut sınırı uygulanır'); }
} finally {
    proc_terminate($proc);
    echo "\n$pass geçti, $fail başarısız\n";
    if ($fail) { echo file_get_contents("$tmp/server.log"); }
    exit($fail ? 1 : 0);
}
