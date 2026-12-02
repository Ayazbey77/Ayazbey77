// Farklı belediye belge biçimleri – ayrıştırıcı biçimden bağımsız çalışmalı
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseZoningText, learnLabel, parseCoordinateBlock } from '../../app/assets/js/core/docparse.js';

const v = (r, k) => r.fields[k].value;

test('Biçim 1: tablo – etiketler üst satırda, değerler alt satırda', () => {
  const t = `T.C.
KARTAL BELEDİYE BAŞKANLIĞI
İMAR DURUMU
ADA          PARSEL        PAFTA          ALAN (m²)
1254         17            F22D-14B       1.000,00
TAKS         KAKS          HMAX           KAT ADEDİ
0,30         1,50          15,50          5
ÖN BAHÇE     YAN BAHÇE     ARKA BAHÇE
5,00         3,00          3,00`;
  const r = parseZoningText(t);
  assert.equal(v(r, 'ada'), 1254); assert.equal(v(r, 'parsel'), 17);
  assert.equal(v(r, 'parcelArea'), 1000);
  assert.equal(v(r, 'taks'), 0.3); assert.equal(v(r, 'kaks'), 1.5);
  assert.equal(v(r, 'hmax'), 15.5); assert.equal(v(r, 'maxFloors'), 5);
  assert.equal(v(r, 'front'), 5); assert.equal(v(r, 'side'), 3); assert.equal(v(r, 'rear'), 3);
  assert.equal(v(r, 'belediye'), 'Kartal Belediyesi');
});

test('Biçim 2: e-İmar / satır içi farklı etiketler', () => {
  const t = `İMAR DURUM BELGESİ
İli : ANKARA    İlçesi : ÇANKAYA    Mahallesi : BALGAT
Ada/Parsel : 4512/8
Tapu Alanı : 742,35 m2
Plan Fonksiyonu : Konut Alanı
Yapılaşma Düzeni : Bitişik
Emsal (E) : 2.00
Taban Alanı Katsayısı : 0.40
Yençok : 21.50 m
Yola Çekme Mesafesi : 5 m
Komşuya Çekme : 3 m`;
  const r = parseZoningText(t);
  assert.equal(v(r, 'il'), 'Ankara'); assert.equal(v(r, 'ilce'), 'Çankaya'); assert.equal(v(r, 'mahalle'), 'Balgat');
  assert.equal(v(r, 'ada'), 4512); assert.equal(v(r, 'parsel'), 8);
  assert.equal(v(r, 'parcelArea'), 742.35);
  assert.equal(v(r, 'kaks'), 2); assert.equal(v(r, 'taks'), 0.4);
  assert.equal(v(r, 'hmax'), 21.5); assert.equal(v(r, 'front'), 5); assert.equal(v(r, 'side'), 3);
  assert.equal(v(r, 'nizam'), 'bitisik');
  assert.match(v(r, 'use'), /Konut Alanı/);
});

test('Biçim 3: plan lejantı ve birleşik yazımlar', () => {
  const t = `1254 ada 17 parsel sayılı taşınmaz
Plan lekesi: A-4   TAKS/KAKS: 0,25/1,00
Ön/Yan/Arka bahçe : 5/3/3 m
Bodrum+Zemin+3 normal kat`;
  const r = parseZoningText(t);
  assert.equal(v(r, 'ada'), 1254); assert.equal(v(r, 'parsel'), 17);
  assert.equal(v(r, 'taks'), 0.25); assert.equal(v(r, 'kaks'), 1);
  assert.equal(v(r, 'front'), 5); assert.equal(v(r, 'side'), 3); assert.equal(v(r, 'rear'), 3);
  assert.equal(v(r, 'nizam'), 'ayrik');
  assert.equal(r.fields.maxFloors.status, 'unverified');
  assert.equal(v(r, 'maxFloors'), 4);
});

test('Biçim 4: OCR hataları (O yerine 0, ayrık ondalık, yüzde)', () => {
  const t = `TAKS : %3O
EMSAL : 1 ,5O
Hmax= 12.5O m
Parsel alanı 1.25O,OO m²`;
  const r = parseZoningText(t, { method: 'ocr' });
  assert.equal(v(r, 'taks'), 0.3); assert.equal(v(r, 'kaks'), 1.5);
  assert.equal(v(r, 'hmax'), 12.5); assert.equal(v(r, 'parcelArea'), 1250);
});

test('Biçim 5: değer etiketin alt satırında', () => {
  const t = `Kat Alanı Katsayısı (KAKS)
1,80
Maksimum Bina Yüksekliği
18,50 m`;
  const r = parseZoningText(t);
  assert.equal(v(r, 'kaks'), 1.8); assert.equal(v(r, 'hmax'), 18.5);
});

test('Terk alanı ve net alan notu', () => {
  const r = parseZoningText('Tapu Alanı: 1.200 m2\nYola Terk Alanı: 85,40 m2\nEMSAL: 1,50');
  assert.equal(v(r, 'parcelArea'), 1200); assert.equal(v(r, 'terkArea'), 85.4);
  assert.ok(r.notes.some((n) => /net imar parseli/.test(n)));
});

test('Koordinat: X önce yazılmış, Türkçe binlik ayraç', () => {
  const t = `Nokta  X               Y
P1  4.520.000,00   412.000,00
P2  4.520.000,00   412.025,00
P3  4.520.040,00   412.025,00
P4  4.520.040,00   412.000,00
ITRF96 DOM:30`;
  const c = parseCoordinateBlock(t);
  assert.equal(c.points.length, 4);
  assert.equal(c.points[1].y, 412025); assert.equal(c.points[0].id, 'P1');
  assert.match(c.crs, /ITRF96/); assert.match(c.crs, /DOM 30/);
});

test('Koordinat: coğrafi enlem/boylam', () => {
  const t = 'Nokta Enlem Boylam\n1 40.9876543 29.1234567\n2 40.9876543 29.1237567\n3 40.9879543 29.1237567\n4 40.9879543 29.1234567';
  const c = parseCoordinateBlock(t);
  assert.equal(c.geo.length, 4); assert.ok(Math.abs(c.geo[0].lat - 40.9876543) < 1e-9);
});

test('Öğrenme: belediyeye özgü etiket bulunur ve sonraki ayrıştırmada kullanılır', () => {
  const t = 'YAPILAŞMA KATSAYISI ......... 1,75\nOTURUM ORANI ...... 0,35';
  assert.equal(parseZoningText(t).fields.kaks.value, null);
  const lab = learnLabel(t, 'kaks', 1.75);
  assert.equal(lab, 'YAPILAŞMA KATSAYISI');
  const lab2 = learnLabel(t, 'taks', 0.35);
  const r = parseZoningText(t, { learned: { kaks: [lab], taks: [lab2] } });
  assert.equal(v(r, 'kaks'), 1.75); assert.equal(v(r, 'taks'), 0.35);
});
