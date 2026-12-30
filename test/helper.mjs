import {createServer} from '../server/main.js';
import {readConfig} from '../server/config.js';
import {createMock} from '../tools/mock-scratch.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://localhost:${s.address().port}`)));

/** 偽の Scratch と tonewarp を立てる */
export const boot = async (env = {}) => {
    const mock = createMock(), fake = await listen(mock);
    const config = readConfig({PORT: '0', SESSION_SECRET: 'x'.repeat(40), PASSWORD_LOGIN: '1', SCRATCH_API: fake, SCRATCH_SITE: fake, SCRATCH_PROJECTS: fake, SCRATCH_ASSETS: fake, SCRATCH_IMAGES: fake, ...env});
    const server = createServer(config, {sleep: async () => {}, log: () => {}}), base = await listen(server);
    const jar = {cookie: ''};
    const call = async (method, path, body, headers = {}) => {
        const res = await fetch(`${base}/api${path}`, {method, headers: {...(method === 'GET' ? {} : {origin: base, 'x-tonewarp': '1'}), ...(body === undefined ? {} : {'content-type': 'application/json'}), ...(jar.cookie ? {cookie: jar.cookie} : {}), ...headers}, body: body === undefined ? undefined : JSON.stringify(body)});
        const set = res.headers.getSetCookie();
        if (set.length) jar.cookie = set[0].split(';')[0];
        const text = await res.text();
        return {status: res.status, headers: res.headers, data: text ? JSON.parse(text) : null, set};
    };
    return {mock, fake, config, server, base, jar, call, close: () => { for (const s of [server, mock]) { s.closeAllConnections(); s.close(); } }};
};
