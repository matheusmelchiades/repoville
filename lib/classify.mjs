// Decide the building type from what the repo does. Size is never a security score.
// Rules, first match wins:
//   arranha    : projeto de que muitos dependem (>= 5000 estrelas ou >= 1000 forks)
//   condominio : monorepo ou microserviços (workspaces, pnpm-workspace, lerna, nx, turbo, vários serviços)
//   sobrado    : app com banco, login ou pagamento nas dependências
//   predio     : time e vários módulos (>= 5 contribuidores)
//   casa       : projeto solo

export const TYPES = {
  casa: 'Casa',
  sobrado: 'Sobrado',
  predio: 'Prédio',
  condominio: 'Condomínio',
  arranha: 'Arranha-céu',
};

const DB = ['prisma', '@prisma/client', 'mongoose', 'mongodb', 'pg', 'mysql', 'mysql2', 'sqlite3', 'better-sqlite3', 'typeorm', 'sequelize', 'drizzle-orm', 'knex', 'redis', 'ioredis', 'firebase', 'firebase-admin', '@supabase/supabase-js',
  'sqlalchemy', 'psycopg2', 'psycopg2-binary', 'psycopg', 'pymongo', 'django', 'peewee', 'redis-py', 'gorm.io/gorm', 'github.com/lib/pq', 'github.com/jackc/pgx'];
const AUTH = ['next-auth', '@auth/core', 'passport', 'jsonwebtoken', 'bcrypt', 'bcryptjs', '@clerk/nextjs', 'lucia', 'better-auth', 'django-allauth', 'flask-login', 'pyjwt', 'authlib', 'github.com/golang-jwt/jwt'];
const PAY = ['stripe', '@stripe/stripe-js', 'paypal-rest-sdk', '@paypal/checkout-server-sdk', 'mercadopago', 'braintree', 'github.com/stripe/stripe-go'];

const MONO_FILES = ['pnpm-workspace.yaml', 'lerna.json', 'nx.json', 'turbo.json', 'rush.json', 'go.work'];

export function classify({ stars = 0, forks = 0, contributors = 0, rootFiles = [], packageJson = null, deps = [] }) {
  const reasons = [];
  if (stars >= 5000 || forks >= 1000) {
    reasons.push(stars >= 5000 ? `${stars.toLocaleString('pt-BR')} estrelas` : `${forks.toLocaleString('pt-BR')} forks`);
    return { kind: 'arranha', reasons };
  }
  const files = new Set(rootFiles.map((f) => f.toLowerCase()));
  const mono = MONO_FILES.find((f) => files.has(f));
  if (mono) return { kind: 'condominio', reasons: [mono] };
  if (packageJson && packageJson.workspaces) return { kind: 'condominio', reasons: ['workspaces no package.json'] };
  if ((files.has('packages') && files.has('package.json')) || (files.has('services') && (files.has('docker-compose.yml') || files.has('compose.yaml')))) {
    return { kind: 'condominio', reasons: [files.has('packages') ? 'pasta packages/' : 'pasta services/ com compose'] };
  }
  const set = new Set(deps.map((d) => d.toLowerCase()));
  const hit = (list) => list.find((d) => set.has(d));
  const found = [hit(DB), hit(AUTH), hit(PAY)].filter(Boolean);
  if (found.length) return { kind: 'sobrado', reasons: found };
  if (contributors >= 5) return { kind: 'predio', reasons: [`${contributors}+ contribuidores`] };
  return { kind: 'casa', reasons: ['projeto solo'] };
}

// Accepts github.com/owner/repo, https://github.com/owner/repo(.git)(/tree/...), or owner/repo.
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
