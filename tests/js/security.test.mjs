import test from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../app/assets/js/state/store.js';

const P = '<img src=x onerror=alert(1)>';
test('Güvenilmez proje dosyası temizlenir (XSS savunması)', () => {
  const p = migrate({ id: 'a" onmouseover="x', name: 'n', buildingType: '<b>', parcel: {}, zoning: {}, documents: [{ id: '"><svg>', name: 'd', method: P, thumb: 'x" onerror="alert(1)' }, { id: 'ok', thumb: 'data:image/png;base64,AAAA' }], design: { typicalMix: ['2+1', P, '3+1'], selectedAlt: P, facade: { wall: 'red;x', accent: '#aabbcc', style: P } }, extraction: { fields: { taks: { status: '" onclick="x' } } } });
  assert.notEqual(p.id, 'a" onmouseover="x');
  assert.equal(p.buildingType, 'apartman');
  assert.equal(p.documents[0].thumb, null);
  assert.equal(p.documents[1].thumb, 'data:image/png;base64,AAAA');
  assert.ok(!p.documents[0].id.includes('<'));
  assert.equal(p.documents[0].method, 'manual-text');
  assert.deepEqual(p.design.typicalMix, ['2+1', '3+1']);
  assert.equal(p.design.selectedAlt, null);
  assert.equal(p.design.facade.wall, undefined);
  assert.equal(p.design.facade.accent, '#aabbcc');
  assert.equal(p.design.facade.style, undefined);
  assert.equal(p.extraction.fields.taks.status, 'unverified');
});
