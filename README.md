# Vitrine de Empreendimentos

Plataforma de consulta imobiliária com o conteúdo público do Tabelão Online e experiência inspirada na Órulo.
Levantamento das referências: [docs/LEVANTAMENTO.md](docs/LEVANTAMENTO.md) · Arquitetura: [docs/ARQUITETURA.md](docs/ARQUITETURA.md)

## Rodar
Requer Node.js 22.5+ (usa o SQLite embutido) e Edge ou Chrome instalado (para a sincronização).

```powershell
npm install
npm run build
npm start                 # http://localhost:3001  (site + API + painel em /admin)
```
Desenvolvimento com recarga: `npm run dev:api` e `npm run dev:web` (http://localhost:5173).

## Acesso ao painel
O acesso inicial local está em `data/ACESSO_INICIAL.txt`. Troque a senha em Painel › Usuários, ou:
```powershell
npm run create-admin -- "Seu Nome" voce@empresa.com "senha-forte"
```

## Atualizar os dados
- `npm run sync` — coleta a fonte (≈3 min) e grava o diff no banco (também pelo painel › Sincronização). `-- --dry` só coleta.
- `npm run import -- arquivo.xlsx` — importa planilha (modelo em Painel › Importar).
- `npm run import-drive` — importa fotos/plantas (1600 px + capas de 640 px) e vincula tabelas, books e vídeos das pastas do Drive (também pelo painel › Sincronização). `-- --dry` mostra a distribuição sem baixar.
- `npm run geocode` — preenche coordenadas faltantes (OpenStreetMap/Nominatim).

Agendamento: a tarefa **"Vitrine - Sincronizacao diaria"** do Agendador de Tarefas do Windows roda `scripts/sync-diario.cmd` todo dia às 7h
(sincroniza a fonte, importa o material do Drive e geocodifica novos endereços). Logs em `data/logs/`. Se o computador estiver desligado às 7h,
roda assim que for ligado. Para executar agora ou remover:
```powershell
Start-ScheduledTask -TaskName "Vitrine - Sincronizacao diaria"
```
```powershell
Unregister-ScheduledTask -TaskName "Vitrine - Sincronizacao diaria" -Confirm:$false
```
