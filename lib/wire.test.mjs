import test from 'node:test';
import assert from 'node:assert/strict';
import { packCity, packText, unpackCity, unpackText } from './wire.mjs';

const b = { name: 'vercel/next.js', displayName: 'vercel/next.js', description: 'The React Framework', language: 'JavaScript', stars: 5, forks: 2, contributors: 3, size: 10, code: 9, packages: 4, kind: 'condominio', reasons: ['turbo.json'], url: 'https://github.com/vercel/next.js', addedAt: '2026-01-01', lot: 0 };
const wire = (x) => JSON.parse(JSON.stringify(x));

test('the city survives the trip, without its text', () => {
  assert.deepEqual(unpackCity(wire(packCity([b]))), [{ ...b, description: null, reasons: [], addedAt: '' }]);
});
test('names are lower case, urls keep the case GitHub uses', () => {
  const [r] = unpackCity(packCity([{ ...b, name: 'a/repo', displayName: 'A/Repo' }]));
  assert.equal(r.name, 'a/repo');
  assert.equal(r.url, 'https://github.com/A/Repo');
});
test('text comes back by name', () => {
  assert.deepEqual(unpackText(wire(packText([b]))).get('vercel/next.js'), { description: b.description, reasons: b.reasons });
});
test('buildings saved before a field existed travel as null', () => {
  const { packages, ...old } = b;
  assert.equal(unpackCity(wire(packCity([old])))[0].packages, null);
});
