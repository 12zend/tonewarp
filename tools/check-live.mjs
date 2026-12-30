// 本物の Scratch につないで、読むだけの確認をする: npm run check:live
// 送信・ログインはしない。数回しか聞かない
import {createApp} from '../server/app.js';
import {readConfig} from '../server/config.js';

const app = createApp(readConfig(process.env));
let bad = 0;
const ask = async (path, ok) => {
    const res = await app.handle(new Request(`http://localhost${path}`)), data = await res.json().catch(() => null);
    let good = false;
    try { good = res.status === 200 && !!ok(data); } catch { /* 形が違う */ }
    if (!good) bad++;
    console.log(`${good ? 'ok' : 'NG'}  ${res.status}  ${path}${good ? '' : `  ${JSON.stringify(data)?.slice(0, 200)}`}`);
    return data;
};
const list = d => d.items.length > 0 && d.items.every(x => x.id && x.title && x.thumb);
const found = await ask('/api/search?q=platformer', d => list(d) && d.items.some(x => x.views && x.author?.name));
await ask('/api/explore?mode=trending', list);
await ask('/api/featured', d => d.featured.length > 0);
const p = found?.items?.[0];
if (p) {
    const full = await ask(`/api/projects/${p.id}`, d => d.author.name && typeof d.instructions === 'string');
    const key = await ask(`/api/projects/${p.id}/token`, d => d.token);
    await ask(`/api/projects/${p.id}/comments`, d => Array.isArray(d.items));
    await ask(`/api/projects/${p.id}/remixes`, d => Array.isArray(d.items));
    if (full?.author) { await ask(`/api/users/${full.author.name}`, d => d.name); await ask(`/api/users/${full.author.name}/projects`, list); }
    if (key?.token) {
        // ブラウザーが直接取りに行くので、CORS が許されていることも見る
        const res = await fetch(`https://projects.scratch.mit.edu/${p.id}?token=${encodeURIComponent(key.token)}`, {headers: {origin: 'http://localhost:8787'}}).catch(e => ({status: e.message, headers: new Headers()}));
        const cors = res.headers.get('access-control-allow-origin'), good = res.status === 200 && !!cors;
        if (!good) bad++;
        console.log(`${good ? 'ok' : 'NG'}  ${res.status}  作品の本体 (CORS: ${cors})`);
    }
}
console.log(bad ? `${bad} 件うまくいきませんでした` : 'すべて通りました');
process.exitCode = bad ? 1 : 0;
