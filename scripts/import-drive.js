// Uso: npm run import-drive            -> importa fotos/plantas e vincula documentos das pastas do Drive
//      npm run import-drive -- --dry   -> só mostra a distribuição por empreendimento
import { importDrive } from '../server/drive/import.js';
import { setSetting } from '../server/db.js';
const stats = await importDrive({ id: null, name: 'importação Drive (CLI)' }, { dry: process.argv.includes('--dry') });
if (!process.argv.includes('--dry')) setSetting('last_drive_stats', JSON.stringify(stats));
console.log(stats);
