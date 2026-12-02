<?php
declare(strict_types=1);
/**
 * AYAZ STUDIO görev işçisi – yalnızca komut satırından (cPanel Cron) çalışır.
 * cPanel > Cron Jobs: her 5 dakikada bir
 *   /usr/local/bin/php /home/KULLANICI/public_html/app/cron/worker.php >/dev/null 2>&1
 */
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require __DIR__ . '/../lib/bootstrap.php';
$lock = fopen(sys_get_temp_dir() . '/ayazstudio-worker.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0); // aynı anda tek işçi
$n = Ayaz\Jobs::work(50);
echo date('c') . " $n görev işlendi\n";
