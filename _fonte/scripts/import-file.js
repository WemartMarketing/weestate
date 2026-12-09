// Uso: npm run import -- caminho/arquivo.(xlsx|csv|json)
import fs from 'node:fs';
import path from 'node:path';
import { parseUpload, commitImport } from '../server/importer.js';

const file = process.argv[2];
if (!file) { console.error('Informe o arquivo'); process.exit(1); }
const parsed = await parseUpload(fs.readFileSync(file), path.basename(file));
const stats = commitImport(parsed, { id: null, name: 'importação (CLI)' }, file.endsWith('.json') ? 'tabelao' : 'planilha');
console.log(stats);
