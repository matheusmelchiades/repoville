// Decide the building type from what the repo does. Size is never a security score.
// First matching rule wins:
//   skyscraper : a project many people depend on (>= 5000 stars or >= 1000 forks)
//   condo      : monorepo or microservices (workspaces, pnpm-workspace, lerna, nx, turbo, several services)
//   townhouse  : an app with a database, login or payments in its dependencies
//   tower      : a team and several modules (>= 5 contributors)
//   house      : a solo project
// Kind ids stay as they are stored in the database.

export const TYPES = {
  casa: 'House',
  sobrado: 'Townhouse',
  predio: 'Apartment block',
  condominio: 'Condo',
  arranha: 'Skyscraper',
};

export const KIND_TEXT = {
  casa: 'A solo project',
  sobrado: 'An app with a database, login or payments',
  predio: 'A team and several modules',
  condominio: 'A monorepo or microservices',
  arranha: 'A project many people depend on',
};

const DB = ['prisma', '@prisma/client', 'mongoose', 'mongodb', 'pg', 'mysql', 'mysql2', 'sqlite3', 'better-sqlite3', 'typeorm', 'sequelize', 'drizzle-orm', 'knex', 'redis', 'ioredis', 'firebase', 'firebase-admin', '@supabase/supabase-js',
  'sqlalchemy', 'psycopg2', 'psycopg2-binary', 'psycopg', 'pymongo', 'django', 'peewee', 'redis-py', 'gorm.io/gorm', 'github.com/lib/pq', 'github.com/jackc/pgx'];
const AUTH = ['next-auth', '@auth/core', 'passport', 'jsonwebtoken', 'bcrypt', 'bcryptjs', '@clerk/nextjs', 'lucia', 'better-auth', 'django-allauth', 'flask-login', 'pyjwt', 'authlib', 'github.com/golang-jwt/jwt'];
const PAY = ['stripe', '@stripe/stripe-js', 'paypal-rest-sdk', '@paypal/checkout-server-sdk', 'mercadopago', 'braintree', 'github.com/stripe/stripe-go'];

const MONO_FILES = ['pnpm-workspace.yaml', 'lerna.json', 'nx.json', 'turbo.json', 'rush.json', 'go.work'];

export function classify({ stars = 0, forks = 0, contributors = 0, rootFiles = [], packageJson = null, deps = [] }) {
  if (stars >= 5000 || forks >= 1000) {
    return { kind: 'arranha', reasons: [stars >= 5000 ? `${stars.toLocaleString('en-US')} stars` : `${forks.toLocaleString('en-US')} forks`] };
  }
  const files = new Set(rootFiles.map((f) => f.toLowerCase()));
  const mono = MONO_FILES.find((f) => files.has(f));
  if (mono) return { kind: 'condominio', reasons: [mono] };
  if (packageJson && packageJson.workspaces) return { kind: 'condominio', reasons: ['workspaces in package.json'] };
  if ((files.has('packages') && files.has('package.json')) || (files.has('services') && (files.has('docker-compose.yml') || files.has('compose.yaml')))) {
    return { kind: 'condominio', reasons: [files.has('packages') ? 'packages/ folder' : 'services/ folder with compose'] };
  }
  const set = new Set(deps.map((d) => d.toLowerCase()));
  const hit = (list) => list.find((d) => set.has(d));
  const found = [hit(DB), hit(AUTH), hit(PAY)].filter(Boolean);
  if (found.length) return { kind: 'sobrado', reasons: found };
  if (contributors >= 5) return { kind: 'predio', reasons: [`${contributors}+ contributors`] };
  return { kind: 'casa', reasons: ['solo project'] };
}

// Accepts github.com/owner/repo, https://github.com/owner/repo(.git)(/tree/...), git@github.com:owner/repo or owner/repo.
export function parseRepo(input) {
  if (typeof input !== 'string') return null;
  let v = input.trim().replace(/^git\+/, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  v = v.replace(/^github\.com\//i, '').replace(/^git@github\.com:/i, '');
  const m = v.match(/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:[/#?].*)?$/);
  if (!m) return null;
  const repo = m[2].replace(/\.git$/i, '');
  if (!repo || repo === '.' || repo === '..') return null;
  return `${m[1]}/${repo}`.toLowerCase();
}

export function depsFromRequirements(text) {
  return text.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)
    .map((l) => l.split(/[<>=!~\[; ]/)[0].toLowerCase()).filter(Boolean);
}

export function depsFromGoMod(text) {
  return [...text.matchAll(/^\s*(?:require\s+)?([a-z0-9.-]+\.[a-z]+\/[^\s]+)\s+v/gim)].map((m) => m[1].toLowerCase());
}
