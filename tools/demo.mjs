// 偽の Scratch につないで画面を試す: npm run demo
// 本物の Scratch には一切つながないので、コメントなどを送っても誰にも届かない
import {createServer} from '../server/main.js';
import {readConfig} from '../server/config.js';
import {ACCOUNT, createMock} from './mock-scratch.mjs';

const port = Number(process.env.PORT || 8787), mock = createMock();
await new Promise(r => mock.listen(0, '127.0.0.1', r));
const fake = `http://localhost:${mock.address().port}`;
const config = readConfig({PORT: String(port), HOST: process.env.HOST, TONEWARP_DEMO: '1', PASSWORD_LOGIN: '1', SCRATCH_API: fake, SCRATCH_SITE: fake, SCRATCH_PROJECTS: fake, SCRATCH_ASSETS: fake, SCRATCH_IMAGES: fake});
createServer(config).listen(config.port, config.host, () => {
    console.log(`tonewarp (デモ): http://localhost:${config.port}`);
    console.log(`デモのアカウント: ${ACCOUNT.username} / ${ACCOUNT.password}`);
});
