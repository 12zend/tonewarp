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

/** @param {{edge?: boolean}} [opt] edge: Cloudflare Pages で動かすとき。設定が足りなければ、代わりを作らずに断る */
export const readConfig = (env = {}, {edge = false} = {}) => {
    const port = Number(env.PORT || 8787);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT が正しくありません');
    let secret = env.SESSION_SECRET || '', temporary = false;
    if (!secret) {
        // 実行環境がいくつもある場所で適当な鍵を作ると、ログインが切れたり切れなかったりする
        if (edge) throw new Error('環境変数 SESSION_SECRET が設定されていません。32文字以上のランダムな文字列を入れて、もう一度デプロイしてください');
        secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join(''); temporary = true;
    }
    if (secret.length < 32) throw new Error('SESSION_SECRET は32文字以上にしてください');
    // Cloudflare では、届いた URL がそのままこのサイトの場所。プレビューや独自ドメインでも動くように、設定では決めない
    const origin = !edge && env.PUBLIC_ORIGIN ? url(env.PUBLIC_ORIGIN, 'PUBLIC_ORIGIN') : null;
    return {
        port, host: env.HOST || '127.0.0.1', origin, secure: !!origin?.startsWith('https:'), secret, temporary, edge,
        passwordLogin: env.PASSWORD_LOGIN === '1',
        trustProxy: env.TRUST_PROXY === '1',
        demo: env.TONEWARP_DEMO === '1',
        userAgent: env.SCRATCH_USER_AGENT || 'tonewarp/0.1',
        // 差し替えはデモとテスト用
        hosts: Object.fromEntries(Object.entries(SCRATCH).map(([k, v]) => [k, env[`SCRATCH_${k.toUpperCase()}`] ? url(env[`SCRATCH_${k.toUpperCase()}`], k) : v]))
    };
};
