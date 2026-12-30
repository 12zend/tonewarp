// Cloudflare Pages が画面のファイルに付けるヘッダー (public/_headers) を、Node のサーバーと同じ決まりから作る
import fs from 'node:fs';
import {SCRATCH} from '../server/config.js';
import {securityHeaders} from '../server/headers.js';

export const headersFile = () => `# 自動生成 (npm run headers)。直接書き換えないこと\n/*\n${Object.entries(securityHeaders({hosts: SCRATCH, secure: true})).map(([k, v]) => `  ${k}: ${v}\n`).join('')}`;
if (process.argv[1] === import.meta.filename) fs.writeFileSync(new URL('../public/_headers', import.meta.url), headersFile());
