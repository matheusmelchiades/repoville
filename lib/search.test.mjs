import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchRepos } from './search.mjs';

const R = [
  { name: 'vercel/next.js', description: 'The React Framework', language: 'JavaScript', kind: 'arranha', stars: 130000 },
  { name: 'gitleaks/gitleaks', description: 'Find secrets with Gitleaks', language: 'Go', kind: 'arranha', stars: 31903 },
  { name: 'juice-shop/juice-shop', description: 'OWASP Juice Shop: insecure web application', language: 'TypeScript', kind: 'arranha', stars: 14802 },
  { name: 'tj/n', description: 'Node version management', language: 'Shell', kind: 'arranha', stars: 19521 },
  { name: 'tj/git-extras', description: 'GIT utilities', language: 'Shell', kind: 'arranha', stars: 18127 },
  { name: 'defunkt/gist', description: 'command line gister', language: 'Ruby', kind: 'predio', stars: 3811 },
];
const names = (q) => searchRepos(q, R).map((r) => r.name);

test('exact and prefix names come first', () => {
  assert.equal(names('gist')[0], 'defunkt/gist');
  assert.equal(names('next')[0], 'vercel/next.js');
  assert.equal(names('next js')[0], 'vercel/next.js');
  assert.equal(names('vercel/next.js')[0], 'vercel/next.js');
});
test('owner finds all of their repos', () => {
  assert.deepEqual(names('tj').slice(0, 2).sort(), ['tj/git-extras', 'tj/n']);
});
test('description, language and building type match', () => {
  assert.equal(names('secrets')[0], 'gitleaks/gitleaks');
  assert.ok(names('ruby').includes('defunkt/gist'));
  assert.ok(names('owasp').includes('juice-shop/juice-shop'));
  assert.ok(names('skyscraper').length >= 4);
});
test('small typos still match', () => {
  assert.equal(names('gitleak')[0], 'gitleaks/gitleaks');
  assert.equal(names('juise shop')[0], 'juice-shop/juice-shop');
});
test('nothing for nonsense', () => {
  assert.deepEqual(names('zzzqqq'), []);
});
test('a full list of real matches needs no typos, a short one still gets them', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ name: `team${i}/parser`, kind: 'casa', stars: 1 }));
  const city = [...many, { name: 'solo/parsec', kind: 'casa', stars: 9 }, { name: 'a1b2/kubernetes9', kind: 'casa', stars: 9 }];
  assert.ok(searchRepos('parser', city, 7).every((r) => r.name.endsWith('/parser')));
  assert.ok(searchRepos('parser', city, 10).some((r) => r.name === 'solo/parsec'));
  assert.equal(searchRepos('kubernites', city)[0].name, 'a1b2/kubernetes9');
});
