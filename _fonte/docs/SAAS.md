# WeEstate SaaS multi-tenant

Uma única aplicação (PHP 8.1+ e MySQL na HostGator, React no navegador) atende várias construtoras, organizações e equipes, com dados isolados pela API. A URL (`/vivaz`, `/planoeplano`) só identifica o ambiente visual: quem decide o que cada pessoa vê é o backend.

## Entidades

| Entidade | Tabela | O que é |
|---|---|---|
| Plataforma | `users.platform_role` | Equipe WeEstate: `SUPER_ADMIN` (Master), `PLATFORM_OPERATOR`, `PLATFORM_VIEWER` |
| Construtora | `developers` | Plano&Plano, Vivaz e as que o Master cadastrar (sem mexer no código) |
| Organização contratante | `organizations` + `organization_developers` | Quem assina: imobiliária, gerente ou a própria construtora. Pode ter acesso a várias construtoras |
| Equipe | `teams` | Equipe comercial dentro da organização |
| Usuário | `users` | Uma conta; vários vínculos em `memberships` |
| Vínculo | `memberships` | Papel (`DEVELOPER_ADMIN`, `TEAM_MANAGER`, `BROKER`) + construtora/organização/equipe + status (`pending`, `active`, `suspended`, `rejected`, `removed`) |
| Assinatura | `subscriptions` + `subscription_plans` | Pertence à organização. Status: `trial`, `active`, `pending`, `past_due`, `suspended`, `canceled`. Planos e valores são cadastrados pelo Master (nada fixo no código) |

### Regras de acesso (`_app/tenancy.php`)
- Um vínculo só vale se ele, a construtora e a organização estiverem ativos **e** a assinatura estiver em `trial`, `active` ou `past_due` (tolerância) e não vencida.
- Catálogo: construtoras com `public_catalog = 1` (Plano&Plano) são visíveis a todos; as demais (Vivaz) só a quem tem vínculo válido. Materiais exigem login e vínculo.
- Fora do escopo a API responde **404** (não revela que o registro existe); organização suspensa responde **403** com o motivo.
- Gerente só enxerga a própria organização; corretor só o catálogo das construtoras autorizadas para a organização dele.

## Migrações, backup e rollback
- `_app/migrations.php`: migrações versionadas com `up` e `down`, registradas em `schema_migrations`.
  - `2026_12_14_001_multitenant`: construtoras, planos, organizações, assinaturas, equipes, convites, vínculos; novas colunas em `users`, `developments`, `sessions`, `audit_log`.
  - `2026_12_14_002_materials_integrations`: materiais, versões, extrações, favoritos, notificações, integrações, logs de acesso.
  - `2026_12_14_003_seed_tenants`: cria Plano&Plano (catálogo público) e Vivaz (restrito, com o link do SharePoint como fonte) e associa todos os empreendimentos existentes à Plano&Plano. Nenhum empreendimento ou preço é inventado.
- Antes de aplicar ou desfazer, o site grava um **backup completo** (`_backups/*.sql.gz`, bloqueado pelo `.htaccess`). Um `GET_LOCK` impede execução simultânea.
- As migrações rodam sozinhas no primeiro acesso após o deploy. Para conferir ou desfazer:
  - `instalar.php?chave=INSTALL_KEY` › seção Migrações (botões de backup e de desfazer, com confirmação digitando DESFAZER);
  - ou no terminal do cPanel: `php _app/cli.php status | migrate | rollback [n] | backup | cron`.
- Rollback testado: `rollback 3` devolve as tabelas e colunas originais com os 69 empreendimentos intactos.

## Rotas

### Páginas
| Rota | Quem |
|---|---|
| `/`, `/empreendimentos/:slug`, `/?view=mapa` | Catálogo (existente, agora filtrado por construtora autorizada) |
| `/inicio`, `/favoritos`, `/comparar`, `/materiais`, `/novidades`, `/perfil` | Corretor |
| `/entrar`, `/:construtora/entrar` | Login geral e com a marca da construtora |
| `/:construtora` | Ambiente da construtora (`/vivaz`, `/planoeplano`) |
| `/:construtora/convite/:token` | Cadastro por convite |
| `/gestor/*` | Painel do gerente: visão geral, minha equipe, corretores, convites, relatórios, minha assinatura |
| `/master/*` | Master WeEstate (e administrador de construtora, com escopo reduzido) |
| `/admin/*` | Painel do catálogo já existente (empreendimentos, importação, sincronização) |
| `/termos`, `/privacidade` | Textos legais editados em Master › Configurações |

### API (todas em `/api`)
- Públicas: `GET /tenants/{slug}`, `GET /legal/{termos|privacidade}`, `GET|POST /invites/{token}[/accept]`, `GET /cron?key=`.
- Usuário: `/me/profile`, `/me/password`, `/me/export` (LGPD), `/me/delete` (anonimização), `/me/favorites`, `/me/notifications`, `/me/materials`, `/home`, `/materials/{id}/download`.
- Gerente: `/manager/context|overview|teams|members|invites|reports`.
- Master: `/master/overview|lookups|developers|developer-admins|organizations|subscriptions|finance|plans|members|managers|teams|memberships|users|support|materials|extractions|integrations|reports|audit|settings|announcements`.

## Segurança
- Senhas com hash, mínimo de 8 caracteres com letras e números; sessão rotacionada no login e revogada ao desativar a conta ou trocar a senha.
- CSRF: toda escrita exige o cabeçalho `X-Requested-With: weestate`, além da checagem de origem que já existia.
- Limite de tentativas: login (10 tentativas a cada 15 min por IP) e aceite de convite.
- Convites: token aleatório de 192 bits; o banco guarda o hash (busca) e uma cópia cifrada (para copiar o link e gerar o QR). Validade, limite de usos e revogação.
- Segredos (segredo do aplicativo Microsoft, links de convite) cifrados com AES-256-GCM usando `APP_KEY`. Nunca voltam para o navegador.
- Materiais ficam em `_privado/materiais` (fora do acesso direto) e só saem pela API, depois de conferir o vínculo; download e visualização são registrados.
- Modo suporte do Master: exige motivo, dura no máximo 2 h, mostra faixa de aviso e marca cada ação na auditoria.
- Auditoria (`audit_log`) com usuário, IP, construtora, organização e suporte; histórico de acesso (`access_logs`).

## Integração SharePoint (Vivaz)
O link informado (`https://cyrela.sharepoint.com/sites/MktVivazSP/...`) **não é público**: sem credenciais da Microsoft não há como ler os arquivos. Já está pronto:
- Cadastro em Master › Integrações (URL do site, biblioteca, pasta, tenant, client id e segredo).
- Testar conexão, importação inicial, sincronização manual e automática (a cada 6 h pelo cron), detecção de arquivos novos e alterados (cTag), versões, sem duplicidade (sha256), histórico de execuções e erros, notificação aos administradores quando surge uma tabela nova.
- Tudo entra como **rascunho**. Planilhas geram uma prévia que precisa ser validada antes de publicar; nenhum preço do catálogo é alterado automaticamente.

O que a Vivaz/Cyrela precisa fazer (TI da construtora):
1. Microsoft Entra ID › Registros de aplicativo › Novo registro (ex.: "WeEstate materiais").
2. Permissões de API › Microsoft Graph › **Permissões de aplicativo** › `Sites.Selected` (preferível) ou `Sites.Read.All`; conceder consentimento de administrador.
3. Com `Sites.Selected`, liberar o site `MktVivazSP` para o aplicativo com permissão `read` (via Graph `POST /sites/{site-id}/permissions` ou PnP PowerShell `Grant-PnPAzureADAppSitePermission`).
4. Criar um segredo do cliente e informar à WeEstate: ID do locatário (tenant), ID do aplicativo (client) e o segredo.
Enquanto isso, use Master › Materiais › Enviar arquivos, Adicionar link ou **Importar ZIP** (estrutura `Empreendimento/Categoria/arquivo`).

## Cadastro pelo site
- `/cadastro`: o corretor se cadastra sozinho e fica **pendente**; os SUPER_ADMIN recebem notificação e aprovam ou recusam em `/admin/usuarios`. Pendentes e recusados não entram.
- Visitantes não logados veem o catálogo, mas sem preços, unidades, plantas e materiais.
- Corretores que entram por convite (`/:construtora/convite/TOKEN`) são aprovados pelo gerente da organização.

## Configuração e deploy
1. **Antes do pull, copie o `.env` do servidor** (ele saiu do repositório; o pull não deve apagá-lo, mas guarde uma cópia). Depois `git pull` (ou Deploy HEAD Commit) como de costume. No primeiro acesso, o site faz o backup e aplica as migrações.
2. **Chaves automáticas:** no primeiro acesso o próprio site gera `APP_KEY` e `CRON_KEY` aleatórias e grava no fim do `.env` do servidor (ninguém precisa editar). A `APP_KEY` só é criada se ainda não houver segredo cifrado, para não invalidar nada. **Não apague nem troque a `APP_KEY` depois de criada** (segredos e convites ativos param de funcionar). Master › Configurações mostra se as duas existem.
3. **Tarefas agendadas automáticas:** a sincronização, os avisos de assinaturas que vencem em 7 dias e de convites expirados rodam sozinhos no máximo uma vez por hora, logo depois de alguma visita ao site. Não é preciso configurar cron. Opcional, para rodar mesmo sem visitas: cPanel › Cron Jobs, a cada hora, `php /home/USUARIO/public_html/_app/cli.php cron`. Para desligar o modo automático: `CRON_AUTO=0` no `.env`.
4. `instalar.php?chave=INSTALL_KEY`: confira PHP, extensões (`zip`, `curl`, `openssl`), pasta de materiais gravável e migrações.
5. Master › Configurações: textos legais, e-mail e WhatsApp de suporte. Master › Assinaturas: crie os planos (valores definidos pela WeEstate). Master › Organizações: cadastre as contratantes e os gerentes.
6. Limites do PHP para uploads grandes (books, vídeos): ajuste `upload_max_filesize` e `post_max_size` em cPanel › MultiPHP INI Editor.

## Testes
- `node --test tests/saas-api.test.mjs` (16 cenários: cadastro pelo site com aprovação e valores ocultos para visitantes, isolamento entre organizações e construtoras, IDOR, escalonamento de privilégio, convites, aprovação, suspensão, assinatura, limites do plano, CSRF, SQLi/XSS, modo suporte, limite de tentativas).
- `node --test tests/sharepoint-sync.test.mjs` com `php -S 127.0.0.1:8098 tests/graph-mock.php` e `GRAPH_BASE_URL`/`GRAPH_LOGIN_URL` apontando para o mock **apenas no ambiente de teste**.
- Rodam contra um site de teste (`TEST_URL`, padrão `http://localhost:8099`) com banco próprio. Nunca contra produção.

## Pendências
- **Credenciais Microsoft da Vivaz**: sem elas a sincronização automática não roda (o restante funciona e está testado contra um Graph simulado).
- **Textos legais**: a WeEstate (jurídico) precisa escrever os Termos de uso e a Política de privacidade em Master › Configurações; até lá as páginas avisam que o documento não foi publicado.
- **Gateway de pagamento**: ativação manual pelo Master. A estrutura (`subscriptions.gateway`, `gateway_ref`) está pronta para integrar.
- **Empreendimentos Vivaz**: não foram cadastrados (não há fonte oficial disponível aqui; nada foi inventado). Cadastre pelo painel, por planilha ou pelos materiais.
- **E-mail transacional**: avisos são notificações dentro da plataforma; envio por e-mail depende de configurar SMTP.
- O servidor de desenvolvimento em Node (`_fonte`) não implementa as rotas novas; use o PHP local.
