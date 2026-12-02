<?php
declare(strict_types=1);
/** AYAZ STUDIO – JSON API giriş noktası: /app/api/?r=<eylem> */
if (PHP_VERSION_ID < 80100) { http_response_code(500); header('Content-Type: application/json'); echo '{"ok":false,"error":"PHP 8.1+ gerekli"}'; exit; }
require __DIR__ . '/../lib/bootstrap.php';

use Ayaz\{Api, Http, HttpError, Security};

try {
    Security::startSession();
    $action = is_string($_GET['r'] ?? null) ? $_GET['r'] : '';
    if (!preg_match('/^[a-z]+(\.[a-z]+)?$/', $action)) throw new HttpError(404, 'Bilinmeyen işlem.');
    $res = Api::dispatch($action, $_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (!isset($res['csrf']) && session_status() === PHP_SESSION_ACTIVE) $res['csrf'] = Security::csrfToken();
    Http::json($res);
} catch (HttpError $e) {
    Http::json(['ok' => false, 'error' => $e->getMessage()], $e->status);
} catch (\Throwable $e) {
    error_log('[ayaz-studio] ' . $e::class . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    Http::json(['ok' => false, 'error' => 'Beklenmeyen sunucu hatası.'], 500);
}
