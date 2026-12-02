<?php
declare(strict_types=1);
/**
 * AYAZ STUDIO – sunucu çekirdeği
 * PHP 8+, PDO (MySQL; testlerde SQLite). Ana siteden bağımsızdır; yalnızca /app klasöründe çalışır.
 */
namespace Ayaz;

const APP_ROOT = __DIR__ . '/..';

// Üretimde hata ayrıntıları kullanıcıya gösterilmez, yalnızca sunucu günlüğüne yazılır
ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('expose_php', '0');

final class Config
{
    private static ?array $cfg = null;

    public static function all(): array
    {
        if (self::$cfg === null) {
            $file = getenv('AYAZ_CONFIG') ?: APP_ROOT . '/config/config.php';
            $cfg = is_file($file) ? require $file : [];
            self::$cfg = is_array($cfg) ? $cfg : [];
        }
        return self::$cfg;
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        $v = self::all();
        foreach (explode('.', $key) as $k) {
            if (!is_array($v) || !array_key_exists($k, $v)) return $default;
            $v = $v[$k];
        }
        return $v;
    }

    public static function dbConfigured(): bool
    {
        return (bool) self::get('db.dsn');
    }
}

final class Db
{
    private static ?\PDO $pdo = null;

    public static function pdo(): \PDO
    {
        if (self::$pdo === null) {
            $dsn = Config::get('db.dsn');
            if (!$dsn) throw new HttpError(503, 'Veritabanı yapılandırılmamış.');
            self::$pdo = new \PDO($dsn, Config::get('db.user'), Config::get('db.pass'), [
                \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
                \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
                \PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            if (str_starts_with($dsn, 'mysql:')) self::$pdo->exec("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
            if (str_starts_with($dsn, 'sqlite:')) self::$pdo->exec('PRAGMA foreign_keys = ON');
        }
        return self::$pdo;
    }

    public static function one(string $sql, array $p = []): ?array
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($p);
        $r = $st->fetch();
        return $r === false ? null : $r;
    }

    public static function all(string $sql, array $p = []): array
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($p);
        return $st->fetchAll();
    }

    public static function exec(string $sql, array $p = []): int
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($p);
        return $st->rowCount();
    }

    public static function insert(string $sql, array $p = []): int
    {
        self::exec($sql, $p);
        return (int) self::pdo()->lastInsertId();
    }

    public static function now(): string
    {
        return gmdate('Y-m-d H:i:s');
    }
}

final class HttpError extends \RuntimeException
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

final class Http
{
    public static function basePath(): string
    {
        $configured = Config::get('app.base_path');
        if (is_string($configured) && $configured !== '') return rtrim($configured, '/') . '/';
        $dir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
        if (str_ends_with($dir, '/api')) $dir = substr($dir, 0, -4);
        return rtrim($dir, '/') . '/';
    }

    public static function securityHeaders(bool $html = false): void
    {
        if (headers_sent()) return;
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: same-origin');
        header('X-Frame-Options: SAMEORIGIN');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
        header('Cross-Origin-Opener-Policy: same-origin');
        if ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')) {
            header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
        }
        header_remove('X-Powered-By');
        if ($html) {
            // wasm-unsafe-eval: yerel OCR (Tesseract WebAssembly) için gereklidir
            header("Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'");
        }
    }

    public static function json(array $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        self::securityHeaders();
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function body(): array
    {
        $ct = $_SERVER['CONTENT_TYPE'] ?? '';
        if (str_contains($ct, 'application/json')) {
            $raw = file_get_contents('php://input', false, null, 0, 8 * 1024 * 1024 + 1);
            if ($raw !== false && strlen($raw) > 8 * 1024 * 1024) throw new HttpError(413, 'İstek çok büyük.');
            $d = json_decode($raw ?: '[]', true);
            if (!is_array($d)) throw new HttpError(400, 'Geçersiz JSON.');
            return $d;
        }
        return $_POST;
    }

    public static function clientIp(): string
    {
        return substr((string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 45);
    }
}

final class Security
{
    public static function startSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) return;
        if (headers_sent()) return;
        $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
        session_name('AYAZSTUDIO');
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => Http::basePath(),
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        $savePath = Config::get('app.session_path');
        if ($savePath && is_dir($savePath)) session_save_path($savePath);
        @session_start();
        // Boşta kalma süresi
        $idle = (int) Config::get('app.session_idle', 7200);
        if (isset($_SESSION['last']) && time() - $_SESSION['last'] > $idle) {
            $_SESSION = [];
            session_regenerate_id(true);
        }
        $_SESSION['last'] = time();
    }

    public static function csrfToken(): string
    {
        self::startSession();
        if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
        return (string) $_SESSION['csrf'];
    }

    public static function checkCsrf(): void
    {
        $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['_csrf'] ?? '');
        $valid = $_SESSION['csrf'] ?? '';
        if (!is_string($sent) || $valid === '' || !hash_equals($valid, $sent)) {
            throw new HttpError(403, 'Güvenlik doğrulaması (CSRF) başarısız. Sayfayı yenileyip tekrar deneyin.');
        }
        // Aynı köken kontrolü (savunma derinliği)
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $host = $_SERVER['HTTP_HOST'] ?? '';
        if ($origin !== '' && $host !== '' && parse_url($origin, PHP_URL_HOST) !== explode(':', $host)[0]) {
            throw new HttpError(403, 'Kaynak doğrulanamadı.');
        }
    }
}

final class Auth
{
    public static function user(): ?array
    {
        $id = $_SESSION['uid'] ?? null;
        if (!$id) return null;
        $u = Db::one('SELECT id, email, name, role, status, firm_id, firm_role FROM users WHERE id = ?', [$id]);
        if (!$u || $u['status'] !== 'active') return null;
        return $u;
    }

    public static function require(): array
    {
        $u = self::user();
        if (!$u) throw new HttpError(401, 'Bu işlem için giriş yapmalısınız.');
        return $u;
    }

    public static function publicUser(array $u): array
    {
        return ['id' => (int) $u['id'], 'email' => $u['email'], 'name' => $u['name'], 'role' => $u['role'], 'firm_id' => isset($u['firm_id']) ? (int) $u['firm_id'] ?: null : null, 'firm_role' => $u['firm_role'] ?? null];
    }

    public static function tooManyAttempts(string $email): bool
    {
        $since = gmdate('Y-m-d H:i:s', time() - 15 * 60);
        // IP + e-posta çifti için 8, tek IP için 30 hatalı deneme / 15 dk. Yalnızca e-postaya göre kilitlemek,
        // saldırganın kurbanın hesabını kasıtlı kilitlemesine (DoS) yol açacağından uygulanmaz.
        $pair = Db::one('SELECT COUNT(*) AS c FROM login_attempts WHERE ip = ? AND email = ? AND success = 0 AND attempted_at > ?', [Http::clientIp(), $email, $since]);
        $ip = Db::one('SELECT COUNT(*) AS c FROM login_attempts WHERE ip = ? AND success = 0 AND attempted_at > ?', [Http::clientIp(), $since]);
        return (int) ($pair['c'] ?? 0) >= 8 || (int) ($ip['c'] ?? 0) >= 30;
    }

    public static function logAttempt(string $email, bool $ok): void
    {
        Db::exec('INSERT INTO login_attempts (ip, email, success, attempted_at) VALUES (?, ?, ?, ?)', [Http::clientIp(), $email, $ok ? 1 : 0, Db::now()]);
    }

    public static function login(array $u): void
    {
        session_regenerate_id(true);
        $_SESSION['uid'] = (int) $u['id'];
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
        Db::exec('UPDATE users SET last_login_at = ? WHERE id = ?', [Db::now(), $u['id']]);
    }
}

/** Basit doğrulayıcılar */
final class V
{
    public static function email(mixed $v): string
    {
        $v = is_string($v) ? trim(mb_strtolower($v)) : '';
        if ($v === '' || strlen($v) > 190 || !filter_var($v, FILTER_VALIDATE_EMAIL)) throw new HttpError(422, 'Geçerli bir e-posta adresi giriniz.');
        return $v;
    }

    public static function str(mixed $v, int $max, bool $required = false, string $label = 'Alan'): string
    {
        $v = is_string($v) ? trim($v) : (is_numeric($v) ? (string) $v : '');
        $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $v) ?? '';
        if ($required && $v === '') throw new HttpError(422, "$label gereklidir.");
        if (mb_strlen($v) > $max) throw new HttpError(422, "$label en fazla $max karakter olabilir.");
        return $v;
    }

    public static function id(mixed $v): int
    {
        if (!is_numeric($v) || (int) $v <= 0) throw new HttpError(422, 'Geçersiz kimlik.');
        return (int) $v;
    }
}

spl_autoload_register(static function (string $cls): void {
    if (!str_starts_with($cls, 'Ayaz\\')) return;
    $f = __DIR__ . '/' . str_replace('\\', '/', substr($cls, 5)) . '.php';
    if (is_file($f)) require $f;
});
