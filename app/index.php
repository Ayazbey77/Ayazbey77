<?php
declare(strict_types=1);
/**
 * AYAZ STUDIO – uygulama kabuğu
 * Ana siteden bağımsız çalışır (https://www.ayaz.org/app/). Veritabanı yapılandırılmamış olsa bile
 * arayüz ve tüm hesaplama modülleri tarayıcıda çalışır.
 */
require __DIR__ . '/lib/bootstrap.php';

$csrf = Ayaz\Security::csrfToken();
$base = Ayaz\Http::basePath();
Ayaz\Http::securityHeaders(true);
$v = '0.2.0';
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
<noscript><div class="fatal">AYAZ STUDIO için JavaScript gereklidir.</div></noscript>
<script type="module" src="<?= htmlspecialchars($base, ENT_QUOTES) ?>assets/js/main.js?v=<?= $v ?>"></script>
</body>
</html>
