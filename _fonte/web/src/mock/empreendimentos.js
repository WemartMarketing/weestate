// Gerador de empreendimentos FICTÍCIOS para testar o modo mapa (?mock=1).
// Determinístico (semente fixa): a mesma URL mostra sempre os mesmos pontos.
// Nomes de construtoras e empreendimentos são inventados.

// [bairro, cidade, região, lat, lng, peso]
const AREAS = [
  ['Pinheiros', 'São Paulo', 'ZO', -23.5664, -46.6916, 6], ['Vila Madalena', 'São Paulo', 'ZO', -23.5534, -46.6911, 4],
  ['Perdizes', 'São Paulo', 'ZO', -23.5365, -46.6789, 5], ['Lapa', 'São Paulo', 'ZO', -23.5226, -46.7036, 4],
  ['Butantã', 'São Paulo', 'ZO', -23.5718, -46.7085, 4], ['Barra Funda', 'São Paulo', 'ZO', -23.5257, -46.6649, 4],
  ['Vila Leopoldina', 'São Paulo', 'ZO', -23.5285, -46.7317, 3], ['Jaguaré', 'São Paulo', 'ZO', -23.5470, -46.7480, 2],
  ['Moema', 'São Paulo', 'ZS', -23.6010, -46.6650, 5], ['Vila Mariana', 'São Paulo', 'ZS', -23.5892, -46.6346, 6],
  ['Campo Belo', 'São Paulo', 'ZS', -23.6205, -46.6700, 4], ['Brooklin', 'São Paulo', 'ZS', -23.6129, -46.6889, 5],
  ['Saúde', 'São Paulo', 'ZS', -23.6166, -46.6380, 4], ['Ipiranga', 'São Paulo', 'ZS', -23.5911, -46.6067, 5],
  ['Santo Amaro', 'São Paulo', 'ZS', -23.6545, -46.7108, 4], ['Jabaquara', 'São Paulo', 'ZS', -23.6460, -46.6413, 3],
  ['Morumbi', 'São Paulo', 'ZS', -23.6000, -46.7216, 3], ['Campo Limpo', 'São Paulo', 'ZS', -23.6481, -46.7604, 3],
  ['Capão Redondo', 'São Paulo', 'ZS', -23.6716, -46.7792, 2], ['Interlagos', 'São Paulo', 'ZS', -23.6994, -46.6970, 2],
  ['Tatuapé', 'São Paulo', 'ZL', -23.5403, -46.5763, 6], ['Mooca', 'São Paulo', 'ZL', -23.5604, -46.5980, 5],
  ['Penha', 'São Paulo', 'ZL', -23.5246, -46.5450, 4], ['Vila Formosa', 'São Paulo', 'ZL', -23.5650, -46.5450, 3],
  ['Belém', 'São Paulo', 'ZL', -23.5420, -46.5930, 3], ['Itaquera', 'São Paulo', 'ZL', -23.5410, -46.4570, 4],
  ['Vila Prudente', 'São Paulo', 'ZL', -23.5830, -46.5820, 3], ['Aricanduva', 'São Paulo', 'ZL', -23.5650, -46.5100, 3],
  ['Guaianases', 'São Paulo', 'ZL', -23.5420, -46.4130, 2], ['São Mateus', 'São Paulo', 'ZL', -23.6000, -46.4790, 2],
  ['Santana', 'São Paulo', 'ZN', -23.5020, -46.6280, 5], ['Tucuruvi', 'São Paulo', 'ZN', -23.4800, -46.6040, 3],
  ['Casa Verde', 'São Paulo', 'ZN', -23.5100, -46.6600, 3], ['Freguesia do Ó', 'São Paulo', 'ZN', -23.4990, -46.6970, 3],
  ['Vila Maria', 'São Paulo', 'ZN', -23.5130, -46.5830, 3], ['Tremembé', 'São Paulo', 'ZN', -23.4620, -46.6150, 2],
  ['Pirituba', 'São Paulo', 'ZN', -23.4880, -46.7270, 3], ['Brasilândia', 'São Paulo', 'ZN', -23.4720, -46.6910, 2],
  ['República', 'São Paulo', 'Centro', -23.5440, -46.6430, 4], ['Bela Vista', 'São Paulo', 'Centro', -23.5610, -46.6470, 5],
  ['Consolação', 'São Paulo', 'Centro', -23.5530, -46.6610, 4], ['Liberdade', 'São Paulo', 'Centro', -23.5580, -46.6330, 3],
  ['Cambuci', 'São Paulo', 'Centro', -23.5680, -46.6190, 3], ['Brás', 'São Paulo', 'Centro', -23.5440, -46.6150, 3],
  ['Centro', 'Osasco', 'Grande SP', -23.5320, -46.7920, 4], ['Centro', 'Guarulhos', 'Grande SP', -23.4630, -46.5330, 4],
  ['Centro', 'Santo André', 'Grande SP', -23.6630, -46.5330, 4], ['Rudge Ramos', 'São Bernardo do Campo', 'Grande SP', -23.6510, -46.5720, 3],
  ['Centro', 'São Caetano do Sul', 'Grande SP', -23.6200, -46.5650, 3], ['Centro', 'Diadema', 'Grande SP', -23.6860, -46.6230, 2],
  ['Centro', 'Taboão da Serra', 'Grande SP', -23.6190, -46.7920, 2], ['Centro', 'Barueri', 'Grande SP', -23.5110, -46.8760, 2],
];

const DEVELOPERS = [
  'Alvorada Incorporadora', 'Horizonte Urbano', 'Ponto Alto Construtora', 'Vértice Empreendimentos', 'Terra Nova Realty',
  'Arco Residencial', 'Cidade Viva Incorporações', 'Pátio Construtora', 'Quadra Urbanismo', 'Raiz Engenharia',
  'Solar Incorporadora', 'Trilha Empreendimentos', 'Vila Bela Construções', 'Linha Reta Engenharia', 'Bosque Incorporadora',
];
const PREFIX = ['Residencial', 'Edifício', 'Vista', 'Parque', 'Jardins', 'Praça', 'Alto', 'Reserva', 'Mirante', 'Up'];
const SUFFIX = ['Aurora', 'Ipê', 'Jatobá', 'Horizonte', 'Central', 'Prime', 'Garden', 'Life', 'Square', 'Vida', 'Plaza', 'Paulista', 'Sol', 'Bosque', 'Nobre', 'Living'];
const STATUSES = [['Lançamento', 3], ['Lançado', 4], ['Em Obras', 5], ['Entregue', 2], ['Novidade', 1], ['Esgotado', 1]];
const TYPOS = [['Studio', 0, 24, 32], ['1 dorm', 1, 30, 42], ['2 dorms', 2, 38, 62], ['3 dorms', 3, 62, 98], ['4 dorms', 4, 110, 180]];
const EXTRAS = ['Cobertura', 'Garden', 'Duplex'];
const BANDS = ['HIS1', 'HIS2', 'HMP', 'SFH', 'R2V'];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function generateMockDevelopments({ count = 4078, seed = 20261209, covers = [] } = {}) {
  const r = rng(seed);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const weighted = (arr, w = (x) => x[x.length - 1]) => {
    const total = arr.reduce((s, x) => s + w(x), 0);
    let k = r() * total;
    for (const x of arr) if ((k -= w(x)) < 0) return x;
    return arr[arr.length - 1];
  };
  const gauss = () => (r() + r() + r() - 1.5) / 1.5; // aproximação simples, ~[-1, 1]
  const items = [];
  for (let i = 1; i <= count; i++) {
    const [bairro, cidade, region, lat, lng] = weighted(AREAS);
    const status = weighted(STATUSES)[0];
    // Tipologias: 1 a 3 consecutivas (ex.: 1 e 2 dorms), às vezes com cobertura/garden.
    const start = Math.floor(r() * 4);
    const span = 1 + Math.floor(r() * 3);
    const tps = TYPOS.slice(start, Math.min(TYPOS.length, start + span));
    const typologies = tps.map((t) => t[0]);
    if (r() < 0.15) typologies.push(pick(EXTRAS));
    const dMin = tps[0][1], dMax = tps[tps.length - 1][1];
    const aMin = tps[0][2] + Math.floor(r() * 4), aMax = tps[tps.length - 1][3] - Math.floor(r() * 4);
    const perM2 = region === 'Centro' || ['Pinheiros', 'Moema', 'Vila Madalena', 'Brooklin', 'Perdizes'].includes(bairro) ? 11000 + r() * 9000 : 6000 + r() * 5000;
    const sold = status === 'Esgotado';
    const minPrice = sold || r() < 0.06 ? null : Math.round((aMin * perM2) / 1000) * 1000;
    const maxPrice = minPrice ? Math.round((aMax * perM2 * (1.05 + r() * 0.2)) / 1000) * 1000 : null;
    const name = `${pick(PREFIX)} ${pick(SUFFIX)} ${bairro === 'Centro' ? cidade : bairro}`;
    const noCoords = r() < 0.012; // alguns sem geolocalização, como acontece nos dados reais
    const year = 2026 + Math.floor(r() * 4);
    items.push({
      id: -i, // negativo: nunca colide com IDs reais
      mock: true,
      slug: `teste-${slugify(name)}-${i}`,
      name,
      developer: pick(DEVELOPERS),
      status,
      region,
      address: `Rua Exemplo, ${100 + Math.floor(r() * 2900)} - ${bairro}`,
      neighborhood: bairro,
      city: cidade,
      lat: noCoords ? null : +(lat + gauss() * 0.022).toFixed(6),
      lng: noCoords ? null : +(lng + gauss() * 0.026).toFixed(6),
      min_price: minPrice,
      max_price: maxPrice,
      area_label: aMin === aMax ? `${aMin}m²` : `${aMin}-${aMax}m²`,
      area_min: aMin,
      area_max: aMax,
      dorms_label: dMin === dMax ? String(dMin) : `${dMin}-${dMax}`,
      parking_label: r() < 0.35 ? '0' : r() < 0.8 ? '1' : '1-2',
      parking_max: 1,
      outdoor_area: r() < 0.5 ? 'Varanda' : null,
      delivery_label: status === 'Entregue' ? 'Pronto' : `${year}`,
      delivery_date: status === 'Entregue' ? null : `${year}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}`,
      units_available: sold ? 0 : Math.floor(r() * 180),
      promotion: r() < 0.07 ? 'Condição especial' : null,
      typologies,
      bands: r() < 0.4 ? [pick(BANDS)] : [],
      cover_url: covers.length && r() < 0.85 ? covers[Math.floor(r() * covers.length)] : null,
    });
  }
  return items;
}
