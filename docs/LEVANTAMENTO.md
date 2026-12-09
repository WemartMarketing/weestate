# Levantamento das referências — 09/12/2026

## 1. Tabelão Online (fonte de conteúdo) — https://tabelao-online.web.app/

**Tecnologia:** app Flutter Web (renderizado em canvas) com dados no Firebase/Firestore. Não há API pública documentada.
O conteúdo foi lido pela **interface pública**, através da árvore de acessibilidade do Flutter (o mesmo texto que um leitor de tela recebe), com navegador automatizado (Playwright + Edge). Nenhuma credencial, chave ou acesso direto ao banco do app foi usado.

`robots.txt`: `Allow: /`. Descrição do próprio site: *"consulta de empreendimentos e frentes de parceria para corretores parceiros. Ferramenta independente de apoio"*.

### Páginas e funções encontradas
| Área | O que existe |
|---|---|
| Cabeçalho | Logo "Plano & House Parcerias", botão WhatsApp, botão "Ver Tabelão", modo escuro |
| Busca | Campo "Buscar empreendimento" |
| Filtros | Região (Todas, ZL, ZN, ZO, ZS, Centro, Grande SP) · Status (Novidade, Lançamento, Lançado, Em Obras, Entregue, Esgotado) · Preço (faixa R$ 0 a R$ 1,5 mi) · Dormitórios (1, 2, 3+) · Vagas (com/sem) · Faixa de renda (FAIXA1, HIS1, HIS2, HMP, R2V, SFH) · Área externa (Varanda, Sacada) · contador de filtros e "Limpar" |
| Ordenação | Nome A-Z, Mais recentes, Menor preço, Maior preço, Entrega mais próxima, Mais unidades |
| Promoções | Botão "Promoções" (não exibiu conteúdo adicional na coleta) |
| Card | Foto (todas falharam: "Erro ao carregar — Verifique a URL"), status, região, nome, endereço, "A partir de" (valor abreviado), área, dorms, vagas, área externa, entrega, unidades, faixas de renda, "Atualizado: dd/mm/aaaa", botão Tabela/Book |
| Ficha (diálogo) | Endereço (abre Google Maps), **valor mínimo exato**, área, dorms, vagas, área externa, entrega, unidades, **faixas de renda com teto de renda** e botão "Tabela/Book" |
| Tabela/Book | Link para uma pasta do Google Drive por empreendimento (tabelas de preço, books, plantas, materiais) |
| Outras rotas no sitemap | `/links`, `/para-corretores` (landing de apresentação) |

### Dados coletados (66 empreendimentos)
- Por região: ZL 20 · ZS 22 · ZN 9 · ZO 7 · Centro 5 · Grande SP 3
- Por status: Em Obras 27 · Lançado 20 · Entregue 9 · Lançamento 8 · Esgotado 2 · Novidade 0
- Campos por empreendimento: nome, status, região, endereço, bairro, valor mínimo, área, dormitórios, vagas, área externa, entrega, unidades disponíveis, faixas de renda (código + teto), link Tabela/Book, data de atualização da fonte.
- 9 empreendimentos aparecem sem valor (a fonte mostra R$ 0,00 ou "-"); 1 sem link de Tabela/Book (Campos Elísios). Esses vazios foram preservados como "não informado" — nada foi preenchido por estimativa.
- Teto "R$ 999.999.999,00" na faixa R2V é o valor da fonte; a interface o apresenta como "sem teto de renda".

### O que NÃO está disponível publicamente na fonte
Fotografias (as URLs não carregam na própria fonte), perspectivas, plantas, tabelas de unidade a unidade, condições comerciais detalhadas, estágio de obra percentual e coordenadas. Esses materiais estão (quando existem) dentro das pastas do Google Drive de cada empreendimento. A plataforma guarda o link e oferece campos e upload no painel para que sejam cadastrados por quem tem autorização sobre eles.

## 2. Órulo (referência de UX) — https://www.orulo.com.br/empreendimentos

Usada só como referência de experiência; marca, cores e textos não foram reproduzidos.

- **Listagem:** mapa à esquerda e lista à direita; barra de filtros em "pílulas" (Mapa, Bairros, Oportunidades, Mais); contador "Exibindo 1-10 de N"; ordenação; alternância lista/cards.
- **Cards:** foto grande dominante, selos ("Destaque"), nome, bairro/cidade, preço "a partir de", ícones de quartos e área; ao passar o mouse mostra entrega, preço por m², suítes e vagas.
- **Mais filtros (painel lateral):** portfólio, preço de/até, tipo, quartos/suítes/vagas em botões 0–5+, área privativa, data de entrega, estágio, características do empreendimento e da unidade.
- **Página do empreendimento:** mosaico de fotos (1 grande + 4), "Ver fotos (N)", tour virtual, selos de estágio/tipo, nome · incorporadora, endereço com link para mapa, código, compartilhar; seções: Características, Tipologias disponíveis (com "Tabela digital"), Descrição, Vídeos, Plantas, Características condominiais e da unidade, Outras informações, Informações legais, Localização.

## 3. Decisões de produto derivadas
- Listagem com 3 modos (cards, lista, mapa) + filtros em pílulas e painel "Mais filtros", busca instantânea no cliente.
- Ficha com abas: Visão geral · Disponibilidade e valores · Plantas e tipologias · Galeria · Localização · Materiais de vendas · Informações comerciais.
- Data da última atualização comercial sempre visível (da fonte e da última sincronização).
- Sincronização automatizada pela interface pública + importação de planilhas, com histórico de alterações campo a campo.

## 4. Material das pastas do Google Drive (importado em 09/12/2026, com autorização do responsável)
- 43 pastas públicas lidas pela visualização incorporada do Drive (sem chave de API); 4 pastas estavam vazias (Penha Parque – Gabriela Mistral, Plano Laguna, Plano Mogeiro, Plano Visconde de Parnaíba) e o link de Parque Pirituba – Arbore aponta para uma imagem, não para uma pasta.
- 929 imagens copiadas (fotos, plantas, implantação, fichas), 342 tabelas/books/memoriais/vídeos vinculados ao Drive (abrem sempre a versão vigente), 39 capas.
- Pastas compartilhadas por vários empreendimentos foram distribuídas pelo nome do arquivo: material que cita um empreendimento irmão não aparece nos outros; material geral aparece em todos. Por isso alguns empreendimentos (ex.: Sphera Panamby Club/Urban, Essência Life, Mundo Park Alvorada/Aurora) ficaram sem galeria — as fotos da pasta são de outro empreendimento do mesmo conjunto.
