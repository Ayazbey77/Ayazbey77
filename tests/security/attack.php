<?php
// AYAZ STUDIO saldırı simülasyonu – yalnızca yerel test sunucusuna karşı
// Kullanım (YALNIZCA test/hazırlık ortamında; sahte hesaplar oluşturur):
//   AYAZ_URL=https://test.ornek.com/app AYAZ_ROOT=/yol/app php tests/security/attack.php
$B = rtrim(getenv('AYAZ_URL') ?: 'http://127.0.0.1:8095/app', '/') . '/api/?r=';
$pass = 0; $fail = 0;
function ok($c, $n) { global $pass, $fail; echo ($c ? "  ✓ " : "  ✗ ") . "$n\n"; $c ? $pass++ : $fail++; }
class C {
  public $ck = []; public $csrf = ''; public $hdr = [];
  function req($a, $m = 'GET', $body = null, $extra = [], $raw = null, $ctype = 'application/json') {
    global $B;
    $h = ['X-Forwarded-Proto: https', 'Accept: application/json'];
    if ($this->ck) $h[] = 'Cookie: ' . implode('; ', array_map(fn($k, $v) => "$k=$v", array_keys($this->ck), $this->ck));
    if ($m === 'POST') { $h[] = "Content-Type: $ctype"; if (!isset($extra['nocsrf'])) $h[] = 'X-CSRF-Token: ' . $this->csrf; }
    foreach ($extra['headers'] ?? [] as $x) $h[] = $x;
    $ctx = stream_context_create(['http' => ['method' => $m, 'header' => implode("\r\n", $h), 'content' => $raw ?? ($body !== null ? json_encode($body) : ''), 'ignore_errors' => true, 'follow_location' => 0]]);
    $res = @file_get_contents($B . $a, false, $ctx);
    $st = 0; $this->hdr = $http_response_header ?? [];
    foreach ($this->hdr as $l) { if (preg_match('#^HTTP/\S+ (\d+)#', $l, $mm)) $st = (int)$mm[1]; if (preg_match('/^Set-Cookie: ([^=]+)=([^;]*)/i', $l, $mm)) $this->ck[$mm[1]] = $mm[2]; }
    $d = json_decode((string)$res, true) ?? []; if (!empty($d['csrf'])) $this->csrf = $d['csrf'];
    return [$st, $d, (string)$res];
  }
}
$ts = time();
echo "1) Kimlik doğrulama ve oturum\n";
$a = new C; $a->req('health');
[$s] = $a->req('projects.list'); ok($s === 401, 'Giriş yapmadan proje listesi alınamaz');
[$s, $d] = $a->req('auth.register', 'POST', ['email' => "kurban$ts@ornek.com", 'password' => 'GucluSifre123!', 'name' => 'Kurban']);
ok($s === 200, 'Kayıt');
$sidBefore = $a->ck['AYAZSTUDIO'] ?? '';
$a2 = new C; $a2->req('health'); $fixed = $a2->ck['AYAZSTUDIO'];
[$s] = $a2->req('auth.login', 'POST', ['email' => "kurban$ts@ornek.com", 'password' => 'GucluSifre123!']);
ok($s === 200 && $a2->ck['AYAZSTUDIO'] !== $fixed, 'Oturum sabitleme (session fixation) engelli: girişte oturum kimliği yenilenir');
$cookieLine = implode(' ', array_filter($a2->hdr, fn($l) => stripos($l, 'Set-Cookie: AYAZSTUDIO') === 0));
ok(stripos($cookieLine, 'HttpOnly') !== false && stripos($cookieLine, 'SameSite=Lax') !== false && stripos($cookieLine, 'secure') !== false, 'Oturum çerezi HttpOnly + Secure + SameSite');
[$s] = $a->req('auth.register', 'POST', ['email' => "x$ts@ornek.com", 'password' => '123'], []);
ok($s === 422, 'Zayıf şifre reddedilir');

echo "2) SQL enjeksiyonu\n";
foreach (["' OR '1'='1", "admin'--", "x\" OR 1=1 --", "'; DROP TABLE users; --"] as $inj) {
  [$s] = (new C)->req('auth.login', 'POST', ['email' => $inj, 'password' => $inj], ['nocsrf' => 1]);
}
$c = new C; $c->req('health');
[$s] = $c->req('auth.login', 'POST', ['email' => "kurban$ts@ornek.com' OR '1'='1", 'password' => "' OR '1'='1"]);
ok($s === 422 || $s === 401, 'Girişte SQL enjeksiyonu başarısız');
[$s] = $a->req("projects.get&id=1%20OR%201=1");
ok($s === 422, 'ID parametresinde SQL enjeksiyonu reddedilir');
[$s] = $a->req("projects.get&id[]=1");
ok($s === 422, 'Dizi parametre (tür karışıklığı) reddedilir');
[$s, $d] = $a->req('projects.save', 'POST', ['name' => "P'); DELETE FROM users;--", 'building_type' => 'apartman', 'data' => ['parcel' => [], 'zoning' => []]]);
[$s2, $d2] = $a->req('projects.list');
ok($s === 200 && count($d2['projects']) >= 1, 'Proje adında SQL ifadesi veri olarak saklanır (çalıştırılmaz)');

echo "3) CSRF ve kaynak doğrulama\n";
[$s] = $a->req('projects.save', 'POST', ['name' => 'x', 'building_type' => 'apartman', 'data' => ['parcel' => [], 'zoning' => []]], ['nocsrf' => 1]);
ok($s === 403, 'CSRF belirteci olmadan istek reddedilir');
$saved = $a->csrf; $a->csrf = str_repeat('a', 64);
[$s] = $a->req('projects.save', 'POST', ['name' => 'x', 'building_type' => 'apartman', 'data' => ['parcel' => [], 'zoning' => []]]);
ok($s === 403, 'Sahte CSRF belirteci reddedilir'); $a->csrf = $saved;
[$s] = $a->req('projects.save', 'POST', ['name' => 'x', 'building_type' => 'apartman', 'data' => ['parcel' => [], 'zoning' => []]], ['headers' => ['Origin: https://kotu-site.example']]);
ok($s === 403, 'Yabancı kaynaktan (Origin) gelen istek reddedilir');
[$s, , $raw] = $a->req('projects.list', 'GET', null, ['headers' => ['Origin: https://kotu-site.example']]);
ok(!preg_grep('/^Access-Control-Allow-Origin/i', $a->hdr), 'CORS izni yok: başka site API yanıtını okuyamaz');
[$s] = $a->req('projects.save', 'POST', null, [], 'name=x&building_type=apartman', 'application/x-www-form-urlencoded');
ok($s >= 400, 'Form tabanlı sahte istek kabul edilmez');

echo "4) Yetkisiz erişim (IDOR)\n";
$pid = $d['id'];
$e = new C; $e->req('health'); $e->req('auth.register', 'POST', ['email' => "saldirgan$ts@ornek.com", 'password' => 'SaldirganSifre1']);
[$s] = $e->req("projects.get&id=$pid"); ok($s === 404, 'Başkasının projesi okunamaz');
[$s] = $e->req('projects.save', 'POST', ['id' => $pid, 'name' => 'ele geçirildi', 'building_type' => 'apartman', 'data' => ['parcel' => [], 'zoning' => []]]); ok($s === 404, 'Başkasının projesi değiştirilemez');
[$s] = $e->req('projects.delete', 'POST', ['id' => $pid]); ok($s === 404, 'Başkasının projesi silinemez');
[$s] = $e->req("projects.versions&id=$pid"); ok($s === 404, 'Başkasının sürüm geçmişi görülemez');
[$s] = $e->req("jobs.download&id=1"); ok($s === 404, 'Başkasının yedeği indirilemez');
[$s] = $e->req('firm.join', 'POST', ['code' => 'AAAAAAAAAAAAAAAA']); ok($s === 404, 'Tahmini davet koduyla firmaya girilemez');

echo "5) Kaba kuvvet / hesap kilitleme\n";
$x = new C; $x->req('health');
for ($i = 0; $i < 9; $i++) $x->req('auth.login', 'POST', ['email' => "kurban$ts@ornek.com", 'password' => "yanlis$i"]);
[$s] = $x->req('auth.login', 'POST', ['email' => "kurban$ts@ornek.com", 'password' => 'GucluSifre123!']);
ok($s === 429, 'Çok sayıda hatalı denemeden sonra saldırgan engellenir');

echo "6) Dosya yükleme\n";
function upload($cl, $name, $content, $type) {
  global $B; $bd = '----X' . bin2hex(random_bytes(6));
  $body = "--$bd\r\nContent-Disposition: form-data; name=\"file\"; filename=\"$name\"\r\nContent-Type: $type\r\n\r\n$content\r\n--$bd--\r\n";
  return $cl->req('documents.upload', 'POST', null, [], $body, "multipart/form-data; boundary=$bd");
}
[$s] = upload($a, 'shell.php', '<?php system($_GET["c"]); ?>', 'application/pdf'); ok($s === 415, '.php dosyası reddedilir');
[$s] = upload($a, 'imar.pdf', '<?php system($_GET["c"]); ?>', 'application/pdf'); ok($s === 415, 'PDF uzantılı PHP kodu reddedilir');
[$s] = upload($a, 'imar.pdf.php', "%PDF-1.4\n<?php echo 1; ?>", 'application/pdf'); ok($s === 415, 'Çift uzantı (imar.pdf.php) reddedilir');
[$s] = upload($a, 'foto.jpg', "\xFF\xD8\xFF\xE0<?php echo 1; ?>", 'image/jpeg'); ok($s === 415, 'Sahte JPEG (PHP gömülü) reddedilir');
[$s, $d] = upload($a, '../../../etc/passwd.pdf', "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF", 'application/pdf');
ok($s === 200, 'Geçerli PDF kabul edilir');
$root = getenv('AYAZ_ROOT') ?: '/var/www/html/app'; $files = glob("$root/storage/uploads/*/*");
ok($files && !preg_grep('#passwd|\.\.#', $files) && preg_match('/^[0-9a-f]{40}\.pdf$/', basename($files[0])), 'Dosya adı rastgele: yol geçişi (../) etkisiz');
$rel = str_replace("$root/", '', $files[0]);
$code = trim(shell_exec("curl -s -o /dev/null -w '%{http_code}' -H 'X-Forwarded-Proto: https' " . rtrim(getenv('AYAZ_URL') ?: 'http://127.0.0.1:8095/app', '/') . "/$rel"));
ok($code === '403', "Yüklenen dosya web'den doğrudan açılamaz ($code)");

echo "7) Hatalı / aşırı girdi\n";
[$s] = $a->req('projects.save', 'POST', null, [], '{"name":', 'application/json'); ok($s === 400, 'Bozuk JSON 400 döner (ayrıntı sızdırmaz)');
[$s, , $raw] = $a->req('bilinmeyen.islem'); ok($s === 404 && !str_contains($raw, '/var/www'), 'Bilinmeyen işlem; sunucu yolu sızmaz');
[$s] = $a->req("../../config/config"); ok($s === 404, 'İşlem adıyla dosya yolu denemesi reddedilir');
$big = str_repeat('A', 9 * 1024 * 1024);
[$s] = $a->req('projects.save', 'POST', null, [], json_encode(['name' => 'x', 'data' => $big])); ok($s === 413 || $s === 400, 'Aşırı büyük istek reddedilir');
[$s] = $a->req('auth.register', 'POST', ['email' => str_repeat('a', 300) . '@x.com', 'password' => 'GucluSifre123!']); ok($s === 422, 'Aşırı uzun e-posta reddedilir');

echo "\n$pass geçti, $fail başarısız\n";
