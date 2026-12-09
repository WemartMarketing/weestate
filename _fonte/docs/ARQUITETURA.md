# Arquitetura

```
tabelao-imoveis/
├─ server/                    API Node.js (Express) + banco SQLite
│  ├─ index.js                servidor, sessão, CSRF por origem, cabeçalhos de segurança, serve o build
│  ├─ db.js                   SQLite embutido (node:sqlite), migrações, data/app.db
│  ├─ auth.js                 senhas scrypt, sessão em cookie httpOnly, papéis e permissões
│  ├─ audit.js                histórico campo a campo (antes → depois)
│  ├─ developments.js         criação/edição/upsert com diff e regras de sincronização
│  ├─ importer.js             XLSX/CSV/JSON → empreendimentos e unidades; modelo e exportação
│  ├─ routes/public.js        /api/meta, /api/developments, /api/developments/:slug
│  ├─ routes/admin.js         /api/admin/* (CRUD, unidades, mídia, importação, sync, usuários, histórico)
│  └─ tabelao/
│     ├─ collector.browser.js leitura da interface pública (árvore de acessibilidade do Flutter)
│     ├─ parse.js             normalização (valores, faixas, metragens, datas)
│     └─ sync.js              Playwright + Edge/Chrome local; grava data/raw/*.json e o diff no banco
├─ scripts/                   CLI: sync, import, geocode, create-admin
├─ web/                       React (Vite) — site público e painel
│  └─ src/
│     ├─ components/          SiteLayout, Filters, DevCard/DevRow, MapView (Leaflet, lazy), ui
│     ├─ pages/Explore.jsx    cards / lista / mapa + filtros + busca instantânea (estado na URL)
│     ├─ pages/Development.jsx ficha com 7 abas
│     └─ pages/admin/         login, visão geral, empreendimentos, edição (dados, tipologias,
│                             unidades, mídia, histórico), importação, sincronização, usuários, histórico
├─ data/                      banco, uploads, coletas brutas (fora do git)
└─ docs/                      LEVANTAMENTO.md, ARQUITETURA.md
```

## Modelo de dados
`developments` (1) ─ (N) `income_bands`, `typologies`, `units`, `media` · `users`, `sessions`, `audit_log`, `sync_runs`, `settings`.

## Decisões
- **Sem dados fictícios.** Campos não publicados pela fonte ficam vazios e a interface diz "não informado"/"sob consulta". As artes nos cards sem foto são neutras e rotuladas "Imagem não disponível".
- **Integração com a fonte.** Não há API autorizada; a sincronização lê apenas o que a página pública mostra, sem credenciais e sem acessar o Firestore do app diretamente. Campos editoriais nunca são sobrescritos; ausentes na fonte são ocultados (não apagados) somente se a coleta estiver completa.
- **Segurança.** Nenhuma credencial no frontend; sessão httpOnly + SameSite=Lax; mutações exigem mesma origem; limite de tentativas de login; uploads com lista de extensões e CSP própria; papéis `admin`, `editor`, `leitor` verificados no servidor.
- **Desempenho móvel.** Catálogo inteiro (~66 itens, ~40 KB) carregado uma vez e filtrado no cliente (busca instantânea); mapa e páginas do painel em chunks separados; imagens `loading=lazy`; fonte Inter self-hosted.
- **Banco.** SQLite em arquivo (WAL) — zero dependências nativas. Para múltiplas instâncias, trocar `db.js` por PostgreSQL mantendo o SQL (padrão).
