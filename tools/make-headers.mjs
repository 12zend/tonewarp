// Cloudflare Pages が画面のファイルに付けるヘッダー (public/_headers) を、Node のサーバーと同じ決まりから作る
import fs from 'node:fs';
import {SCRATCH} from '../server/config.js';
import {securityHeaders} from '../server/headers.js';

const config = {hosts: SCRATCH, secure: true}, page = securityHeaders(config), editor = securityHeaders(config, 'editor');
const lines = o => Object.entries(o).map(([k, v]) => `  ${k}: ${v}\n`).join('');
/** 同じ名前のヘッダーは足し合わされるので、違うものだけ、先に「!」で外す */
const changed = Object.fromEntries(Object.entries(editor).filter(([k, v]) => page[k] !== v));
export const headersFile = () => `# 自動生成 (npm run headers)。直接書き換えないこと\n/*\n${lines(page)}/vendor/editor/*\n${Object.keys(changed).map(k => `  ! ${k}\n`).join('')}${lines(changed)}`;
if (process.argv[1] === import.meta.filename) fs.writeFileSync(new URL('../public/_headers', import.meta.url), headersFile());
