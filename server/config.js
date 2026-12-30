// 環境変数 → 設定。Node と Cloudflare Pages の両方で使う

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

/** @param {{edge?: boolean}} [opt] edge: Cloudflare Pages で動かすとき */
export const readConfig = (env = {}, {edge = false} = {}) => {
    const port = Number(env.PORT || 8787);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT が正しくありません');
    // Cloudflare では、届いた URL がそのままこのサイトの場所。プレビューや独自ドメインでも動くように、設定では決めない
    const origin = !edge && env.PUBLIC_ORIGIN ? url(env.PUBLIC_ORIGIN, 'PUBLIC_ORIGIN') : null;
    return {
        port, host: env.HOST || '127.0.0.1', origin, secure: !!origin?.startsWith('https:'), edge,
        trustProxy: env.TRUST_PROXY === '1',
        demo: env.TONEWARP_DEMO === '1',
        userAgent: env.SCRATCH_USER_AGENT || 'tonewarp/0.1',
        // 差し替えはデモとテスト用
        hosts: Object.fromEntries(Object.entries(SCRATCH).map(([k, v]) => [k, env[`SCRATCH_${k.toUpperCase()}`] ? url(env[`SCRATCH_${k.toUpperCase()}`], k) : v]))
    };
};
