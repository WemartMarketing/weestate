# WeEstate · Vitrine de Empreendimentos

A raiz deste repositório **é o site** (HTML + PHP + MySQL), pronto para a HostGator. Nada precisa ser compilado no servidor.

| Pasta / arquivo | O que é |
|---|---|
| `index.html`, `index.php`, `assets/` | Site e painel (`/admin`) |
| `api.php`, `_app/` | API em PHP |
| `.env` | Banco MySQL, administrador e chaves |
| `_sql/weestate.sql` | Banco completo para importar no phpMyAdmin |
| `uploads/` | Fotos e plantas |
| `.htaccess` | Rotas e bloqueio de `.env`, `_app`, `_sql`, `_fonte`, `.git` |
| `_fonte/` | Código-fonte (só para o computador do escritório; não roda no servidor) |

## Instalação na HostGator
1. **cPanel › Bancos de dados MySQL**: crie o banco `weestate` e o usuário `weestate` com a senha `DB_PASS` do `.env`;
   adicione o usuário ao banco com **todos os privilégios**. (O cPanel põe o prefixo `usuariocpanel_` — o site já considera isso.)
2. **phpMyAdmin**: selecione o banco e importe `_sql/weestate.sql`.
3. **Selecionar versão do PHP**: 8.2 ou 8.3, com `pdo_mysql`, `mbstring` e `zip`.
4. Arquivos no lugar (`git pull` na pasta do domínio, ou **Deploy HEAD Commit**, que copia para `public_html` via `.cpanel.yml`).
5. Abra `https://SEU-DOMINIO/instalar.php` para conferir tudo, depois `/admin` com `ADMIN_EMAIL` / `ADMIN_PASSWORD` do `.env`.

## Plataforma SaaS (construtoras, organizações, gerentes e corretores)
Painéis em `/master` (WeEstate) e `/gestor` (gerentes); ambientes das construtoras em `/planoeplano` e `/vivaz`; cadastro de corretores por link de convite.
As mudanças no banco são aplicadas sozinhas no primeiro acesso, com backup automático em `_backups/`. Detalhes, rollback, cron e integração SharePoint: `_fonte/docs/SAAS.md`.
