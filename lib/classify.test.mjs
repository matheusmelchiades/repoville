import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, parseRepo, depsFromRequirements, depsFromGoMod } from './classify.mjs';

test('parseRepo aceita formatos comuns', () => {
  assert.equal(parseRepo('https://github.com/Vercel/Next.js'), 'vercel/next.js');
  assert.equal(parseRepo('github.com/acme/loja-api.git'), 'acme/loja-api');
  assert.equal(parseRepo('acme/loja-api/tree/main/src'), 'acme/loja-api');
  assert.equal(parseRepo('git@github.com:acme/x.git'), 'acme/x');
  assert.equal(parseRepo('https://gitlab.com/a/b'), null);
  assert.equal(parseRepo('só texto'), null);
  assert.equal(parseRepo('a/..'), null);
});

test('classify segue a ordem das regras', () => {
  assert.equal(classify({ stars: 9000, rootFiles: ['pnpm-workspace.yaml'] }).kind, 'arranha');
  assert.equal(classify({ rootFiles: ['turbo.json'] }).kind, 'condominio');
  assert.equal(classify({ packageJson: { workspaces: ['packages/*'] } }).kind, 'condominio');
  assert.equal(classify({ deps: ['react', 'stripe'] }).kind, 'sobrado');
  assert.deepEqual(classify({ deps: ['prisma', 'next-auth', 'stripe'] }).reasons, ['prisma', 'next-auth', 'stripe']);
  assert.equal(classify({ contributors: 7 }).kind, 'predio');
  assert.equal(classify({}).kind, 'casa');
});

test('lê dependências de Python e Go', () => {
  assert.deepEqual(depsFromRequirements('Django>=4\n# x\nstripe==5 ; python_version>"3"\nrequests[socks]'), ['django', 'stripe', 'requests']);
  assert.deepEqual(depsFromGoMod('module x\nrequire (\n\tgithub.com/lib/pq v1.10.0\n)\nrequire gorm.io/gorm v1.25.0'), ['github.com/lib/pq', 'gorm.io/gorm']);
});
