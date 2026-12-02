<?php
declare(strict_types=1);

namespace Ayaz;

/**
 * API eylemleri. Her eylem açıkça listelenir; listede olmayan eylem çalıştırılamaz.
 */
final class Api
{
    private const PUBLIC_GET = ['health', 'auth.me'];

    public static function dispatch(string $action, string $method): array
    {
        $routes = [
            'health' => ['GET', fn () => self::health()],
            'auth.me' => ['GET', fn () => self::me()],
            'auth.register' => ['POST', fn () => self::register()],
            'auth.login' => ['POST', fn () => self::login()],
            'auth.logout' => ['POST', fn () => self::logout()],
            'projects.list' => ['GET', fn () => Projects::list(Auth::require())],
            'projects.get' => ['GET', fn () => Projects::get(Auth::require(), V::id($_GET['id'] ?? null))],
            'projects.save' => ['POST', fn () => Projects::save(Auth::require(), Http::body())],
            'projects.delete' => ['POST', fn () => Projects::delete(Auth::require(), V::id(Http::body()['id'] ?? null))],
            'projects.versions' => ['GET', fn () => Projects::versions(Auth::require(), V::id($_GET['id'] ?? null))],
            'documents.upload' => ['POST', fn () => Documents::upload(Auth::require())],
            'firm.get' => ['GET', fn () => Firms::get(Auth::require())],
            'firm.create' => ['POST', fn () => Firms::create(Auth::require(), Http::body())],
            'firm.invite' => ['POST', fn () => Firms::invite(Auth::require(), Http::body())],
            'firm.join' => ['POST', fn () => Firms::join(Auth::require(), Http::body())],
            'firm.leave' => ['POST', fn () => Firms::leave(Auth::require())],
            'jobs.list' => ['GET', fn () => Jobs::list(Auth::require())],
            'jobs.backup' => ['POST', fn () => ['ok' => true, 'id' => Jobs::enqueue(Auth::require(), 'backup')]],
            'jobs.read' => ['POST', fn () => Jobs::markRead(Auth::require())],
            'jobs.download' => ['GET', fn () => Jobs::download(Auth::require(), V::id($_GET['id'] ?? null))],
        ];
        if (!isset($routes[$action])) throw new HttpError(404, 'Bilinmeyen işlem.');
        [$m, $fn] = $routes[$action];
        if ($method !== $m) throw new HttpError(405, 'Yöntem desteklenmiyor.');
        if ($action !== 'health' && !Config::dbConfigured()) throw new HttpError(503, 'Sunucu veritabanı yapılandırılmamış; uygulama yerel modda çalışır.');
        if ($m === 'POST') Security::checkCsrf();
        return $fn();
    }

    private static function health(): array
    {
        $db = false;
        if (Config::dbConfigured()) {
            try { Db::one('SELECT 1 AS ok'); $db = true; } catch (\Throwable) { $db = false; }
        }
        return ['ok' => true, 'app' => 'ayaz-studio', 'version' => '0.2.0', 'db' => $db, 'php' => PHP_VERSION];
    }

    private static function me(): array
    {
        $u = Auth::user();
        return ['ok' => true, 'user' => $u ? Auth::publicUser($u) : null];
    }

    private static function register(): array
    {
        if (!Config::get('app.allow_registration', true)) throw new HttpError(403, 'Yeni kayıt kapalı.');
        $b = Http::body();
        $email = V::email($b['email'] ?? null);
        $name = V::str($b['name'] ?? '', 120, false, 'Ad');
        $pass = (string) ($b['password'] ?? '');
        if (strlen($pass) < 10) throw new HttpError(422, 'Şifre en az 10 karakter olmalıdır.');
        if (strlen($pass) > 200) throw new HttpError(422, 'Şifre çok uzun.');
        $since = gmdate('Y-m-d H:i:s', time() - 3600);
        $recent = Db::one("SELECT COUNT(*) AS c FROM login_attempts WHERE ip = ? AND email = '#register' AND attempted_at > ?", [Http::clientIp(), $since]);
        if ((int) ($recent['c'] ?? 0) >= (int) Config::get('app.register_per_hour', 5)) throw new HttpError(429, 'Bu bağlantıdan çok fazla kayıt denendi. Daha sonra tekrar deneyin.');
        Db::exec("INSERT INTO login_attempts (ip, email, success, attempted_at) VALUES (?, '#register', 1, ?)", [Http::clientIp(), Db::now()]);
        if (Db::one('SELECT id FROM users WHERE email = ?', [$email])) throw new HttpError(409, 'Bu e-posta ile kayıtlı bir hesap var.');
        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
        $hash = password_hash($pass, $algo);
        $id = Db::insert('INSERT INTO users (email, password_hash, name, role, status, created_at) VALUES (?, ?, ?, ?, ?, ?)', [$email, $hash, $name, 'user', 'active', Db::now()]);
        $u = Db::one('SELECT id, email, name, role, status, firm_id, firm_role FROM users WHERE id = ?', [$id]);
        Auth::login($u);
        return ['ok' => true, 'user' => Auth::publicUser($u), 'csrf' => $_SESSION['csrf']];
    }

    private static function login(): array
    {
        $b = Http::body();
        $email = V::email($b['email'] ?? null);
        $pass = (string) ($b['password'] ?? '');
        if (Auth::tooManyAttempts($email)) throw new HttpError(429, 'Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.');
        $u = Db::one('SELECT id, email, name, role, status, firm_id, firm_role, password_hash FROM users WHERE email = ?', [$email]);
        // Zamanlama saldırısına karşı kullanıcı yoksa da hash doğrulaması yapılır
        $hash = $u['password_hash'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';
        $ok = password_verify($pass, $hash) && $u && $u['status'] === 'active';
        Auth::logAttempt($email, $ok);
        if (!$ok) throw new HttpError(401, 'E-posta veya şifre hatalı.');
        if (password_needs_rehash($u['password_hash'], defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT)) {
            Db::exec('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($pass, defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT), $u['id']]);
        }
        Auth::login($u);
        return ['ok' => true, 'user' => Auth::publicUser($u), 'csrf' => $_SESSION['csrf']];
    }

    private static function logout(): array
    {
        $_SESSION = [];
        session_regenerate_id(true);
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
        return ['ok' => true, 'csrf' => $_SESSION['csrf']];
    }
}
