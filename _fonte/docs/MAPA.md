# Modo Mapa: arquitetura

Página de empreendimentos com três visualizações: **Cards**, **Lista** e **Mapa**. A escolhida fica na URL (`?view=mapa`).
O mapa busca os empreendimentos pela área visível e agrupa os pins próximos.

```
Navegador (React + Leaflet + supercluster)                Servidor (PHP 8 + MySQL na HostGator)
┌──────────────────────────────────────────┐              ┌──────────────────────────────────────┐
│ Explore.jsx  (filtros na URL)             │              │ api.php → _app/routes.php            │
│   └ MapExplorer.jsx                       │  GET /api/map│   └ mapSearch()  _app/developments.php│
│       ├ useMapSearch  (atraso 220 ms,     │ ───────────► │       devFilters()  filtros → SQL     │
│       │   cancela a busca anterior)       │  bbox+filtros│       1 consulta de totais/enquadr.   │
│       ├ ClusterMap.jsx (Leaflet +         │ ◄─────────── │       1 consulta dos pins (LIMIT 500) │
│       │   supercluster, controles)        │   JSON       └──────────────────────────────────────┘
│       ├ PinCard / GroupCard (card do pin) │
│       └ MapListItem (lista lateral)       │   ?mock=1: mesma interface, ~4 mil itens gerados
│ lib/mapSource.js  httpSource | mock       │   no navegador (mock/empreendimentos.js), sem banco
│ lib/mapSearch.js  contrato + referência   │
└──────────────────────────────────────────┘
```

## Contrato da API

`GET /api/map?bbox=oeste,sul,leste,norte&limit=500&<filtros>`

| Filtro    | Exemplo                 | Regra                                              |
|-----------|-------------------------|----------------------------------------------------|
| `q`       | `q=horto zona sul`      | cada palavra em nome/endereço/bairro/região/status/construtora/faixa |
| `dev`     | `dev=Construtora A,B`   | construtora (lista)                                |
| `bairro`  | `bairro=Mooca,Tatuapé`  | bairro (lista)                                     |
| `cidade`  | `cidade=São Paulo`      | cidade (lista)                                     |
| `region`  | `region=ZS,ZO`          | zona/região (lista)                                |
| `status`  | `status=Em Obras`       | status (lista)                                     |
| `tipo`    | `tipo=Studio,2 dorms`   | nome da tipologia cadastrada (lista)               |
| `dorms`   | `dorms=2,3`             | 3 = 3 ou mais                                      |
| `amin`/`amax` | `amin=40&amax=70`   | metragem: o intervalo do empreendimento cruza o pedido |
| `min`/`max` | `min=300000`          | preço inicial                                      |
| `band`, `parking`, `outdoor`, `until`, `sort` | | iguais aos da lista                 |

Resposta:

```json
{
  "total": 4033,        // resultados do filtro com coordenadas: o "de 4.033"
  "inView": 3704,       // dentro da área visível
  "shown": 500,         // pins enviados (≤ limit): o "Exibindo 500"
  "limit": 500,
  "noCoords": 45,       // sem latitude/longitude (fora do mapa)
  "extent": { "s": -23.7, "w": -46.8, "n": -23.4, "e": -46.4 },  // enquadra todos (botão ⌖)
  "items": [{ "id": 1, "slug": "...", "name": "...", "lat": -23.5, "lng": -46.6,
              "developer": "...", "neighborhood": "...", "city": "...", "status": "...",
              "min_price": 300000, "max_price": 450000, "typologies": ["2 dorms"],
              "dorms_label": "1-2", "area_label": "35-60m²", "cover_url": "/uploads/..." }]
}
```

Sem `bbox`, considera todos os resultados. Isso é usado na primeira carga para enquadrar o mapa.

## Comportamento

- **Contador** no canto do mapa: "Exibindo 500 de 4.033 resultados. Ajuste zoom/filtragem para ver todos."
- **Mover ou dar zoom** refaz a busca 220 ms depois de o mapa parar. A busca anterior é cancelada.
- **Clusters**: o supercluster agrupa os pins recebidos (raio de 72 px). Clicar num cluster aproxima o mapa.
  Se os pontos ficam no mesmo endereço, abre a lista deles.
- **Pin**: mostra o preço inicial. O clique abre o card com foto, nome, construtora, bairro/cidade, faixa de preço,
  tipologias e "Ver detalhes". No desktop o card abre como popup sobre o pin; no celular, como cartão no rodapé.
- **Lista lateral** (desktop): mostra os empreendimentos da área visível. Passar o mouse destaca o pin, e o ícone ⌖ centraliza o mapa nele.
- **Celular**: mapa em tela cheia. Só o botão "Filtros" fica visível, e os filtros abrem na gaveta. O botão
  "Ver lista" abre uma folha com os resultados.
- A última vista do mapa fica guardada na aba do navegador: quem volta da página de detalhes cai no mesmo lugar.

## Dados de teste

Abra `https://weestate.com.br/?view=mapa&mock=1`. São 4.078 empreendimentos fictícios na Grande SP, gerados
no navegador com semente fixa. Os itens têm construtora, tipologias e faixa de preço, e as fotos são sorteadas do acervo real.
Nada vai para o banco. Para gerar os dados no Node: `generateMockDevelopments()` em `web/src/mock/empreendimentos.js`.

## Integrar com outros dados reais

1. A tabela `developments` já tem tudo o que o mapa usa: `lat`, `lng`, `developer`, `neighborhood`, `city`,
   `region`, `status`, `min_price`, `area_min/area_max`, `dorms_min/dorms_max` e `cover_url`.
   O preço final sai do maior `typologies.price_from` ou do maior `units.price` disponível.
   As tipologias vêm de `typologies.name`. Tudo isso é editável no painel /admin.
2. Para outra fonte de dados, troque só a função `mapSearch()` do PHP. Mantenha a resposta acima.
   Do lado do site, `lib/mapSource.js` é o único ponto que chama a API.
3. Com muitos registros (mais de 50 mil), use o índice `idx_dev_geo (lat, lng)`, que já está no `schema.sql` para instalações novas.
   No banco atual, rode: `ALTER TABLE developments ADD INDEX idx_dev_geo (lat, lng);`.
   No PostgreSQL, a mesma consulta funciona trocando `BETWEEN` por `geom && ST_MakeEnvelope(...)` com PostGIS.

## Mapa base (CARTO Positron)

O mapa usa o **CARTO Positron** (`light_all`, tiles `@2x` em telas Retina, zoom até 20) com a atribuição
"© OpenStreetMap © CARTO". A configuração fica no `.env` do servidor e chega ao site por `/api/meta → map`:

| Variável | Uso |
|---|---|
| `CARTO_BASEMAPS_KEY` | chave de basemaps do CARTO (https://carto.com/basemaps/apikey/). Ela é pública: vai na URL de cada tile. Restrinja-a ao domínio no painel do CARTO. |
| `MAP_TILES_URL`, `MAP_TILES_ATTRIBUTION` | opcional: outro provedor (substitui o CARTO) |

Sem chave, o CARTO marca os tiles com "API key required". Por isso, até a chave ser configurada, o site usa o
OpenStreetMap em tons de cinza, com o mesmo visual neutro.

**Licença (README oficial do CARTO, github.com/CartoDB/basemap-styles):** as chaves são gratuitas para uso comercial
até 1 milhão de requisições de tiles por mês. Acima disso, é preciso o plano *Basemaps Commercial*, contratado no
painel do CARTO. Os termos que valem estão em https://carto.com/legal/basemap-terms/. Confira-os antes de publicar.

## Arquivos

| Arquivo | Papel |
|---|---|
| `web/src/components/map/MapExplorer.jsx` | layout desktop/celular, busca por área, contador, lista |
| `web/src/components/map/ClusterMap.jsx`  | Leaflet, mapa base (`mapTiles`), supercluster, pins, controles (zoom, localização, ver todos, tela cheia) |
| `web/src/components/map/PinCard.jsx`     | card do pin, lista de pins no mesmo endereço, item da lista lateral |
| `web/src/lib/mapSearch.js`               | contrato e implementação de referência (mock e Node) |
| `web/src/lib/mapSource.js`               | fonte HTTP e fonte de teste |
| `web/src/lib/filters.js`                 | filtros da URL (os mesmos para cards, lista e mapa) |
| `web/src/components/Filters.jsx`         | barra de filtros e gaveta (construtora, bairro, cidade, tipologia, metragem…) |
| `web/src/mock/empreendimentos.js`        | gerador dos dados de teste |
| `hostgator/_app/developments.php`        | `devFilters()` e `mapSearch()` em SQL (produção) |
| `server/routes/public.js`                | `/api/map` no servidor Node de desenvolvimento |
