// 環境変数 → 設定
import {randomBytes} from 'node:crypto';

const url = (s, name) => {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol)) throw new Error(`${name} は http か https の URL にしてください`);
    return u.origin;
};

/** Scratch の各ホスト。中継する先はここにあるものだけ */
export const SCRATCH = {
    api: 'https://api.scratch.mit.edu',
    site: 'https://scratch.mit.edu',
    projects: 'https://projects.scratch.mit.edu',
    assets: 'https://assets.scratch.mit.edu',
    images: 'https://cdn2.scratch.mit.edu'
};

export const readConfig = (env = {}) => {
    const port = Number(env.PORT || 8787);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT が正しくありません');
    let secret = env.SESSION_SECRET || '', temporary = false;
    if (!secret) { secret = randomBytes(32).toString('base64url'); temporary = true; }
    if (secret.length < 32) throw new Error('SESSION_SECRET は32文字以上にしてください');
    const origin = env.PUBLIC_ORIGIN ? url(env.PUBLIC_ORIGIN, 'PUBLIC_ORIGIN') : null;
    return {
        port, host: env.HOST || '127.0.0.1', origin, secure: !!origin?.startsWith('https:'), secret, temporary,
        passwordLogin: env.PASSWORD_LOGIN === '1',
        trustProxy: env.TRUST_PROXY === '1',
        demo: env.TONEWARP_DEMO === '1',
        userAgent: env.SCRATCH_USER_AGENT || 'tonewarp/0.1',
        // 差し替えはデモとテスト用
        hosts: Object.fromEntries(Object.entries(SCRATCH).map(([k, v]) => [k, env[`SCRATCH_${k.toUpperCase()}`] ? url(env[`SCRATCH_${k.toUpperCase()}`], k) : v]))
    };
};
