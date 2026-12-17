# RepoVille

Uma cidade 3D aberta onde cada repositório público do GitHub vira uma construção. Cole a URL de um repo, o servidor lê o GitHub, escolhe o tipo de construção e o prédio sobe no próximo lote livre. Quem entrar depois vê o mesmo prédio.

## Rodar

```bash
npm install
cp .env.example .env.local   # opcional, veja abaixo
npm run dev                  # http://localhost:3000
npm test                     # regras de classificação e leitura da URL
```

## Variáveis

| Variável | Para quê |
|---|---|
| `GITHUB_TOKEN` | Opcional. Sem token o GitHub dá 60 consultas por hora por IP; cada repo novo gasta 3. Um token sem nenhum escopo já sobe para 5000. |
| `FIREBASE_SERVICE_ACCOUNT` | JSON da conta de serviço em uma linha. Com ele a cidade fica no Firestore (coleções `repos` e `meta`). Sem ele, fica em `data/repos.json`. |

Na Vercel o disco é só leitura, então lá o `FIREBASE_SERVICE_ACCOUNT` é obrigatório.

## Como o tipo é escolhido

Primeira regra que bater vence (`lib/classify.mjs`). Tamanho não é nota de segurança.

| Construção | Quando |
|---|---|
| Arranha-céu | 5000+ estrelas ou 1000+ forks: projeto de que muitos dependem |
| Condomínio | monorepo: `workspaces`, `pnpm-workspace.yaml`, `turbo.json`, `nx.json`, `lerna.json`, `go.work`, `packages/` |
| Sobrado | banco, login ou pagamento nas dependências (npm, requirements.txt, pyproject, go.mod) |
| Prédio | 5+ contribuidores |
| Casa | o resto: projeto solo |

## Estrutura

- `app/page.tsx`: a página única, com busca, painel do prédio e dia/noite.
- `components/cityEngine.js`: a cidade em Three.js, câmera livre e as 5 construções Concreto.
- `app/api/repos/route.ts`: `GET` lista a cidade, `POST { url }` adiciona um repo.
- `lib/github.ts`: lê o repo, os contribuidores, os arquivos da raiz e as dependências.
- `lib/store.ts`: Firestore ou arquivo local, com lote atribuído sem corrida.

## Ainda não tem

Login do dono, camada de segurança e checagem de falhas (OSV). A segurança está em aberto de propósito.
