/**
 * Mimarlık ve Mühendislik Projelerinin Dijital Olarak Hazırlanması Hakkında Yönetmelik (RG 05.08.2026-33331,
 * yürürlük 01.09.2027) adlandırma kuralları: EK-2 dosya adı, EK-4 katman adı, EK-5 IFC varlık adı.
 */
const TR = { Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U', ç: 'C', ğ: 'G', ı: 'I', i: 'I', ö: 'O', ş: 'S', ü: 'U' };
export const ascii = (s) => String(s ?? '').replace(/[çğıiöşüÇĞİÖŞÜ]/g, (c) => TR[c]).toUpperCase();

/** EK-4 m.4.11, Tablo 4.1: Disiplin(2)-Öge(4)-Malzeme/Tip/Gösterim(≤15); büyük harf, Türkçe karakter yok, ayraç "-" */
export const LAYERS = {
  duvar: 'MM-DUVA-KAGIR', oda: 'MM-DUVA-BOLME', kesit: 'MM-TASI-KESIT', gorunen: 'MM-TASI-GORUNUS-1', kapi: 'MM-DOGR-KAPIPENCERE', acik: 'MM-DOGR-CEPHE',
  cekirdek: 'MM-MERD-CEKIRDEK', dolasim: 'MM-GENL-DOLASIM', daire: 'MM-GENL-DAIRESINIRI', mahal: 'MM-GENL-MAHAL', mobilya: 'MM-TEFR-MOBILYA', 'oda-etiket': 'MM-GENL-MAHALADI', 'mahal-no': 'MM-GENL-MAHALNO',
  etiket: 'MM-GENL-YAZI', olcu: 'MM-GENL-OLCU', aks: 'MM-AKSS-AKSKOLON', 'kesit-cizgi': 'MM-GENL-KESITHATTI', cephe: 'MM-CEPH-GORUNUS-1', cati: 'MM-CATI-PLAN', zemin: 'MM-CVRE-TABIIZEMIN',
  parsel: 'HR-ADPL-PARSEL', cekme: 'HR-CKMS-YAKLASMA', oturum: 'MM-CVRE-BINAOTURUM', kuzey: 'MM-GENL-KUZEY', grid: 'MM-GENL-IZGARA', golge: 'MM-GENL-GOLGE', otopark: 'MM-GENL-OTOPARK', rampa: 'MM-GENL-RAMPA',
};
export const EMSAL_LAYERS = { dahil: 'MM-EMSL-DAHIL', haric: 'MM-EMSL-HARIC' };
export function layerFor(name) {
  if (LAYERS[name]) return LAYERS[name];
  return 'MM-GENL-' + (ascii(name).replace(/[^A-Z0-9]/g, '').slice(0, 15) || 'DIGER');
}

/** EK-2 Tablo 2.1: ProjeKodu_Bina_Disiplin_Öge_Tür_Tip_Kat_Sıra_Revizyon */
export function fileName({ code, bina = '00', el = 'XXXX', tur, tip = 'MMC', kat = 'NNN', sira = 1, rev = 0 }) {
  const c = /^\d{6}$/.test(String(code || '')) ? code : '000000';
  return [c, bina, 'MM', el, tur, tip, kat, String(sira).padStart(2, '0'), String(rev).padStart(3, '0')].join('_');
}

/** EK-5 Tablo 5.1 kategori kodları ve Tablo 5.3 varlık adı: MM-DVR-DIS_25CM (açıklamada "-" kullanılmaz) */
const CAT = { IfcWall: 'DVR', IfcDoor: 'KAP', IfcWindow: 'PNC', IfcSlab: 'DSM', IfcSpace: 'MHL', IfcStair: 'MRD', IfcRamp: 'RMP', IfcRoof: 'CAT', IfcFooting: 'TML', IfcRailing: 'KRK', IfcTransportElement: 'TSM', IfcOpeningElement: 'ACL', IfcBuilding: 'BNA', IfcBuildingStorey: 'BNK', IfcSite: 'SAH', IfcColumn: 'KLN' };
export const entityName = (cls, ...parts) => `MM-${CAT[cls] || 'DGR'}-${parts.filter((x) => x !== undefined && x !== '').map((x) => ascii(x).replace(/[^A-Z0-9.]+/g, '_').replace(/^_|_$/g, '')).join('_')}`;
