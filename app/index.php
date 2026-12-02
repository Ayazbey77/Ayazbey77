<?php
declare(strict_types=1);
/**
 * AYAZ STUDIO – uygulama kabuğu
 * Ana siteden bağımsız çalışır (https://www.ayaz.org/app/). Veritabanı yapılandırılmamış olsa bile
 * arayüz ve tüm hesaplama modülleri tarayıcıda çalışır.
 */
if (PHP_VERSION_ID < 80100) {
    http_response_code(500);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><meta charset="utf-8"><title>AYAZ STUDIO</title><div style="font-family:sans-serif;max-width:560px;margin:60px auto;line-height:1.5"><h2>PHP sürümü yetersiz</h2><p>AYAZ STUDIO için PHP 8.1 veya üzeri gerekir. Bu sunucuda PHP ' . htmlspecialchars(PHP_VERSION) . ' çalışıyor.</p><p>cPanel → <b>MultiPHP Manager</b> (veya “PHP Sürümünü Seç”) ekranından bu alan adı için PHP 8.1, 8.2 veya 8.3 seçin.</p></div>';
    exit;
}
require __DIR__ . '/lib/bootstrap.php';

// İsteğe bağlı HTTPS zorlaması (config: app.force_https). SSL yoksa site yine açılır.
if (Ayaz\Config::get('app.force_https', false) && empty($_SERVER['HTTPS']) && ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') !== 'https') {
    header('Location: https://' . $_SERVER['HTTP_HOST'] . $_SERVER['REQUEST_URI'], true, 301);
    exit;
}

$csrf = Ayaz\Security::csrfToken();
$base = Ayaz\Http::basePath();
Ayaz\Http::securityHeaders(true);
$v = '0.2.0';
$wa = preg_replace('/\D+/', '', (string) Ayaz\Config::get('contact.whatsapp', ''));
$waMsg = (string) Ayaz\Config::get('contact.whatsapp_message', 'Merhaba, AYAZ STUDIO üzerinden ulaşıyorum.');
$company = (string) Ayaz\Config::get('contact.company', 'Ayaz İnşaat');
?><!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>AYAZ STUDIO – Mimari Ön Etüt ve Yapı Planlama</title>
<meta name="description" content="Parselden mimariye: imar belgesi aktarımı, parsel geometrisi, imar hesabı ve ölçülü kat planı alternatifleri.">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0f1d36">
<meta name="app-base" content="<?= htmlspecialchars($base, ENT_QUOTES) ?>">
<meta name="wa-number" content="<?= htmlspecialchars($wa, ENT_QUOTES) ?>">
<meta name="wa-message" content="<?= htmlspecialchars($waMsg, ENT_QUOTES) ?>">
<meta name="wa-company" content="<?= htmlspecialchars($company, ENT_QUOTES) ?>">
<meta name="csrf-token" content="<?= htmlspecialchars($csrf, ENT_QUOTES) ?>">
<link rel="icon" href="<?= htmlspecialchars($base, ENT_QUOTES) ?>assets/img/icon.svg" type="image/svg+xml">
<link rel="manifest" href="<?= htmlspecialchars($base, ENT_QUOTES) ?>manifest.webmanifest">
<link rel="apple-touch-icon" href="<?= htmlspecialchars($base, ENT_QUOTES) ?>assets/img/icon-192.png">
<link rel="stylesheet" href="<?= htmlspecialchars($base, ENT_QUOTES) ?>assets/css/app.css?v=<?= $v ?>">
</head>
<body>
<div class="app">
  <aside class="sidebar" aria-label="Ana menü">
    <a class="brand" href="#/projeler" aria-label="AYAZ STUDIO ana sayfa">
      <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="9" fill="#c8a25a"/><path d="M9 30 L20 9 L31 30 M14 22 H26" stroke="#0f1d36" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span><b>AYAZ</b> STUDIO<small>Mimari ön etüt</small></span>
    </a>
    <nav id="nav" class="nav"></nav>
    <div class="side-foot">Ön etüt ve karar destek aracıdır.<br>Ruhsat projesi yerine geçmez.</div>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="icon-btn menu-toggle" id="menuToggle" aria-label="Menüyü aç/kapat">☰</button>
      <input id="projectName" class="project-name" aria-label="Proje adı" placeholder="Proje seçilmedi" maxlength="120">
      <span id="saveState" class="save-state" aria-live="polite"></span>
      <div class="top-actions">
        <button class="icon-btn" id="btnUndo" title="Geri al (Ctrl+Z)" aria-label="Geri al">↶</button>
        <button class="icon-btn" id="btnRedo" title="İleri al (Ctrl+Y)" aria-label="İleri al">↷</button>
        <label class="chk share-chk" id="shareWrap" hidden title="Firma üyeleri bu projeyi görüp düzenleyebilir"><input type="checkbox" id="shareFirm"> Firmayla paylaş</label>
        <button class="btn btn-sm btn-primary" id="btnSave" title="Kaydet (Ctrl+S)">Kaydet</button>
      </div>
    </header>
    <div class="workspace">
      <section class="panel" id="panel" aria-live="polite"><div class="loading">AYAZ STUDIO yükleniyor…</div></section>
      <section class="stage" id="stage" hidden>
        <div class="stage-toolbar">
          <div class="stage-title" id="stageTitle">Çizim</div>
          <div class="tools">
            <button class="icon-btn" id="zoomIn" title="Yakınlaştır" aria-label="Yakınlaştır">＋</button>
            <button class="icon-btn" id="zoomOut" title="Uzaklaştır" aria-label="Uzaklaştır">－</button>
            <button class="icon-btn" id="zoomFit" title="Sığdır" aria-label="Çizimi sığdır">⤢</button>
            <button class="icon-btn" id="fullBtn" title="Tam ekran çizim" aria-label="Tam ekran çizim">⛶</button>
            <div class="dropdown"><button class="btn btn-sm" id="layersBtn" aria-haspopup="true">Katmanlar</button><div class="menu" id="layerMenu" role="menu"></div></div>
            <button class="btn btn-sm" id="exportSvg" title="SVG çizim olarak indir (1:100)">SVG</button>
            <button class="btn btn-sm" id="exportPng" title="PNG görsel olarak indir">PNG</button>
            <button class="btn btn-sm" id="exportDxf" title="DXF (AutoCAD/NetCAD) olarak indir – metre birimli">DXF</button>
          </div>
        </div>
        <div class="stage-canvas" id="canvas"></div>
        <div class="stage-status"><span id="coords">x — y —</span><span id="zoomInfo"></span><span class="muted">Fare tekerleği: yakınlaştır · sürükle: kaydır · dokunmatik: iki parmak</span></div>
      </section>
    </div>
    <nav class="bottombar" id="bottombar" hidden aria-label="Sonuç menüsü"></nav>
  </div>
</div>
<a id="waFab" class="wa-fab" hidden target="_blank" rel="noopener" aria-label="WhatsApp ile yazın" title="WhatsApp ile yazın">
  <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><path fill="#fff" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.6c-2 0-3.9-.5-5.6-1.5l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.3 1.4 3.5c.2.2 2.4 3.7 5.8 5.1 2.2.9 3 1 4.1.8.7-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5l-.5-.2z"/></svg>
</a>
<noscript><div class="fatal">AYAZ STUDIO için JavaScript gereklidir.</div></noscript>
<script type="module" src="<?= htmlspecialchars($base, ENT_QUOTES) ?>assets/js/main.js?v=<?= $v ?>"></script>
</body>
</html>
