// API の一覧。[メソッド, パス, 処理, 設定]
//   keep:  ブラウザーに覚えさせる秒数。0 は毎回確かめさせる。無ければ覚えさせない (利用者ごとの内容)
//   login: アカウントが要る
import {HttpError} from './errors.js';
import {makeShapes} from './shape.js';
import {validSessionId} from './session.js';

const PAGE = 24;
const MIN = 60e3, HOUR = 60 * MIN;
const ID = '(?<id>[1-9]\\d{0,14})', NAME = '(?<name>[\\w-]{1,30})';
const at = path => new RegExp(`^/api${path.replace(':id', ID).replace(':name', NAME).replace(':cid', '(?<cid>[1-9]\\d{0,14})')}$`);

const MODES = ['trending', 'popular', 'recent'];
const REJECTED = {
    isEmpty: 'コメントが空です。', isFlood: '続けて送るには早すぎます。30秒ほど待ってください。', isBad: 'Scratch の不適切な言葉の検査に引っかかりました。言い回しを変えてみてください。',
    hasChatSite: '監視されていないチャットへのリンクは送れません。', isSpam: '同じ内容を何度も送っているため、Scratch に断られました。', isMuted: 'あなたのアカウントは今、Scratch でコメントを止められています。',
    isUnconstructive: 'Scratch に、相手を傷つけるかもしれないと判断されました。言い回しを変えてみてください。', isDisallowed: 'ここではコメントが閉じられています。', isIPMuted: 'お使いの回線からのコメントが、Scratch で止められています。',
    isTooLong: 'コメントが長すぎます。', isNotPermitted: 'このアカウントではまだコメントできません。Scratch でメールアドレスを確認してください。'
};

export const routes = ({cache, up, sessions, config, now}) => {
    const shape = makeShapes(config);

    const offset = q => {
        const n = Number(q.get('offset') || 0);
        if (!Number.isInteger(n) || n < 0 || n > 9984) throw new HttpError(400, 'offset', 'ページの指定が正しくありません。');
        return n;
    };
    const pick = (q, name, list) => (list.includes(q.get(name)) ? q.get(name) : list[0]);
    const text = (q, name) => (q.get(name) || '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 100);
    const enc = encodeURIComponent;
    /** 公開情報を、整えた後の JSON 文字列で覚える。share: Cloudflare の実行環境どうしで分け合う */
    const keep = (key, fresh, stale, path, make, share = true) => cache.get(key, {fresh, stale}, async () => JSON.stringify(make(await up.get('api', path))), {share});
    const page = (list, from) => ({items: list.items, next: list.raw >= PAGE ? from + PAGE : null});
    /** 1ページ分。続きがあるかは、整える前の件数で決める */
    const pageOf = (make, from) => raw => page({items: make(raw), raw: Array.isArray(raw) ? raw.length : 0}, from);

    const projectOf = async n => JSON.parse(await keep(`p:${n}`, 2 * MIN, 6 * HOUR, `/projects/${n}`, shape.project));

    /**
     * アカウントを使う通信。合言葉 (X-Token) が古ければ、1度だけ取り直してやり直す
     * @param {(s: object) => Promise<{status: number, body: any}>} f
     */
    const act = async (r, f) => {
        let res = await f(r.session);
        if (res.status !== 401 && res.status !== 403) return res;
        const s = await identify(r.session.id);
        if (!s) throw new HttpError(401, 'expired', 'Scratch のログインが切れました。もう一度つないでください。');
        r.setSession(s);
        res = await f(s);
        if (res.status === 401 || res.status === 403) throw new HttpError(403, 'denied', 'Scratch に断られました。このアカウントではできない操作かもしれません。');
        return res;
    };
    /** scratchsessionsid が誰のものかを Scratch に聞く。使えなければ null */
    const identify = async id => {
        const {status, body} = await up.call('site', '/session/', {session: {id, token: ''}});
        const u = body?.user;
        if (status >= 400 || !u?.username || !u.token || !/^[\w-]{1,30}$/.test(u.username) || !/^[\x21-\x7e]{1,500}$/.test(u.token)) return null;
        if (u.banned) throw new HttpError(403, 'banned', 'このアカウントは Scratch で停止されています。');
        return {id, token: u.token, name: u.username, uid: Number(u.id) || null};
    };
    const publicUser = s => ({id: s.uid, name: s.name, avatar: shape.face(s.uid)});
    const start = async (r, id) => {
        const s = await identify(id);
        if (!s) throw new HttpError(401, 'signedout', 'Scratch にログインしていないようです。Scratch でログインしてからもう一度お試しください。');
        r.setSession(s);
        return {user: publicUser(s)};
    };

    const comments = (kind, base) => async ({args, query}) => {
        const from = offset(query), b = await base(args.id);
        return keep(`c:${kind}:${args.id}:${args.cid || ''}:${from}`, 15e3, config.edge ? 0 : 5 * MIN, `${b}/comments${args.cid ? `/${args.cid}/replies` : ''}?limit=${PAGE}&offset=${from}`, pageOf(shape.comments, from), false);
    };
    const projectBase = async id => {
        const p = await projectOf(id);
        if (!p.author) throw new HttpError(404, 'missing', '作者が見つかりませんでした。');
        return `/users/${p.author.name}/projects/${id}`;
    };
    const send = kind => async r => {
        const content = typeof r.body.content === 'string' ? r.body.content.trim() : '';
        if (!content) throw new HttpError(422, 'comment', REJECTED.isEmpty, {reason: 'isEmpty'});
        if ([...content].length > 500) throw new HttpError(422, 'comment', REJECTED.isTooLong, {reason: 'isTooLong'});
        const ref = x => (x === undefined || x === null ? '' : Number.isSafeInteger(x) && x > 0 ? x : (() => { throw new HttpError(400, 'reply', '返信先が正しくありません。'); })());
        const json = {content, parent_id: ref(r.body.parent), commentee_id: ref(r.body.to)};
        const {status, body} = await act(r, session => up.call('api', `/proxy/comments/${kind}/${r.args.id}/`, {method: 'POST', session, json, headers: {referer: `${config.hosts.site}/${kind}s/${r.args.id}/`}}));
        if (!body?.id) {
            const reason = typeof body?.rejected === 'string' ? body.rejected : status === 404 ? 'isDisallowed' : 'error';
            throw new HttpError(422, 'comment', REJECTED[reason] || 'Scratch がコメントを受け付けませんでした。', {reason});
        }
        cache.forget(`c:${kind}:${r.args.id}:`);
        return {comment: shape.comment({...body, author: body.author || {id: r.session.uid, username: r.session.name}})};
    };

    /** 好き・お気に入り。Scratch での綴りは loves / favorites、応答は userLove / userFavorite */
    const mark = (kind, key, method) => async r => {
        const {status, body} = await act(r, session => up.call('api', `/proxy/projects/${r.args.id}/${kind}/user/${session.name}`, {method, session}));
        if (status >= 400 || typeof body?.[key] !== 'boolean') throw new HttpError(502, 'upstream', 'Scratch に届きませんでした。もう一度お試しください。');
        cache.drop(`p:${r.args.id}`);
        return {on: body[key]};
    };
    const follow = how => async r => {
        if (r.args.name.toLowerCase() === r.session.name.toLowerCase()) throw new HttpError(422, 'self', '自分はフォローできません。');
        const {status} = await act(r, session => up.call('site', `/site-api/users/followers/${r.args.name}/${how}/?usernames=${session.name}`, {method: 'PUT', session}));
        if (status >= 400) throw new HttpError(502, 'upstream', 'Scratch に届きませんでした。もう一度お試しください。');
        cache.drop(`f:${r.session.name.toLowerCase()}`);
        return {on: how === 'add'};
    };

    return [
        // --- 誰でも見られるもの ---
        ['GET', at('/search'), ({query}) => {
            const q = text(query, 'q'), from = offset(query), mode = pick(query, 'mode', ['popular', 'trending']), studio = query.get('type') === 'studios';
            if (!q) return {items: [], next: null};
            return keep(`s:${studio}:${mode}:${from}:${q.toLowerCase()}`, 5 * MIN, 6 * HOUR, `/search/${studio ? 'studios' : 'projects'}?limit=${PAGE}&offset=${from}&language=ja&mode=${mode}&q=${enc(q)}`, pageOf(studio ? shape.studios : shape.cards, from));
        }, {keep: 120}],
        ['GET', at('/explore'), ({query}) => {
            const tag = text(query, 'tag') || '*', from = offset(query), mode = pick(query, 'mode', MODES);
            return keep(`e:${mode}:${from}:${tag.toLowerCase()}`, 5 * MIN, 12 * HOUR, `/explore/projects?limit=${PAGE}&offset=${from}&language=ja&mode=${mode}&q=${enc(tag)}`, pageOf(shape.cards, from));
        }, {keep: 180}],
        ['GET', at('/featured'), () => keep('featured', 10 * MIN, 24 * HOUR, '/proxy/featured', shape.featured), {keep: 300}],
        ['GET', at('/projects/:id'), async ({args}) => projectOf(args.id), {keep: 60}],
        // 作品の中身を取るための札。数分で切れるので覚えさせない
        ['GET', at('/projects/:id/token'), async ({args}) => {
            const p = await cache.get(`t:${args.id}`, {fresh: 30e3, stale: 0}, () => up.get('api', `/projects/${args.id}`));
            if (typeof p.project_token !== 'string') throw new HttpError(404, 'missing', 'この作品は動かせません。非公開かもしれません。');
            return {token: p.project_token, modified: p.history?.modified || null};
        }],
        ['GET', at('/projects/:id/remixes'), ({args, query}) => { const from = offset(query); return keep(`r:${args.id}:${from}`, 10 * MIN, 24 * HOUR, `/projects/${args.id}/remixes?limit=${PAGE}&offset=${from}`, pageOf(shape.cards, from)); }, {keep: 300}],
        ['GET', at('/projects/:id/comments'), comments('project', projectBase), {keep: 0}],
        ['GET', at('/projects/:id/comments/:cid/replies'), comments('project', projectBase), {keep: 0}],
        ['GET', at('/users/:name'), ({args}) => keep(`u:${args.name.toLowerCase()}`, 10 * MIN, 24 * HOUR, `/users/${args.name}`, shape.profile), {keep: 300}],
        ...['projects', 'favorites'].map(kind => ['GET', at(`/users/:name/${kind}`), ({args, query}) => {
            const from = offset(query);
            return keep(`u:${args.name.toLowerCase()}:${kind}:${from}`, 5 * MIN, 24 * HOUR, `/users/${args.name}/${kind}?limit=${PAGE}&offset=${from}`, pageOf(l => shape.cards(l, kind === 'projects' ? args.name : undefined), from));
        }, {keep: 180}]),
        ['GET', at('/studios/:id'), ({args}) => keep(`g:${args.id}`, 10 * MIN, 24 * HOUR, `/studios/${args.id}`, shape.studio), {keep: 300}],
        ['GET', at('/studios/:id/projects'), ({args, query}) => { const from = offset(query); return keep(`g:${args.id}:p:${from}`, 5 * MIN, 24 * HOUR, `/studios/${args.id}/projects?limit=${PAGE}&offset=${from}`, pageOf(shape.studioCards, from)); }, {keep: 180}],
        ['GET', at('/studios/:id/comments'), comments('studio', async id => `/studios/${id}`), {keep: 0}],
        ['GET', at('/studios/:id/comments/:cid/replies'), comments('studio', async id => `/studios/${id}`), {keep: 0}],

        // --- アカウント ---
        ['GET', at('/me'), ({session}) => ({user: session ? publicUser(session) : null, passwordLogin: config.passwordLogin})],
        // 拡張機能から受け取る。scratchsessionsid の持ち主は必ず Scratch に確かめる
        ['POST', at('/session'), r => {
            if (!validSessionId(r.body.sessionId)) throw new HttpError(400, 'session', 'Scratch のログイン情報を読めませんでした。');
            return start(r, r.body.sessionId);
        }, {limit: 'login'}],
        ['POST', at('/login'), async r => {
            if (!config.passwordLogin) throw new HttpError(404, 'route', 'パスワードでのログインは、このサーバーでは使えません。');
            const {username, password} = r.body;
            if (typeof username !== 'string' || !/^[\w-]{1,30}$/.test(username) || typeof password !== 'string' || !password || password.length > 200) throw new HttpError(400, 'input', 'ユーザー名とパスワードを入力してください。');
            const res = await up.call('site', '/login/', {method: 'POST', json: {username, password}, headers: {'x-csrftoken': 'a', 'x-requested-with': 'XMLHttpRequest', cookie: 'scratchcsrftoken=a; scratchlanguage=en'}});
            const id = /scratchsessionsid=("[^"]*"|[^;,\s]+)/.exec((res.headers.getSetCookie?.() || []).join('\n') || res.headers.get('set-cookie') || '')?.[1];
            if (!validSessionId(id)) throw new HttpError(401, 'password', 'ログインできませんでした。ユーザー名とパスワードを確かめてください。Scratch がこのサーバーからのログインを断っていることもあります。');
            return start(r, id);
        }, {limit: 'login'}],
        // Scratch 側のログインはそのまま残る
        ['POST', at('/logout'), r => { r.setSession(null); return {user: null}; }, {body: false}],

        ['GET', at('/me/feed'), async r => {
            const {body} = await act(r, session => up.call('api', `/users/${session.name}/following/users/projects?limit=${PAGE}&offset=0`, {session}));
            return {items: shape.cards(body), next: null};
        }, {login: true}],
        // フォロー中の人の名前。公開情報だが、数ページかかるので最大200人まで
        ['GET', at('/me/following'), ({session}) => cache.get(`f:${session.name.toLowerCase()}`, config.edge ? {fresh: MIN, stale: 0} : {fresh: 10 * MIN, stale: 6 * HOUR}, async () => {
            const names = [];
            for (let from = 0; from < 200; from += 40) {
                const list = await up.get('api', `/users/${session.name}/following?limit=40&offset=${from}`);
                if (!Array.isArray(list)) break;
                for (const u of list) if (typeof u.username === 'string') names.push(u.username);
                if (list.length < 40) break;
            }
            return JSON.stringify({names});
        }), {login: true}],
        ['GET', at('/projects/:id/mine'), async r => {
            const [love, fave] = await Promise.all(['loves', 'favorites'].map(k => up.call('api', `/projects/${r.args.id}/${k}/user/${r.session.name}`, {session: r.session})));
            return {love: love.body?.userLove === true, fave: fave.body?.userFavorite === true};
        }, {login: true}],
        ['POST', at('/projects/:id/love'), mark('loves', 'userLove', 'POST'), {login: true, body: false}],
        ['DELETE', at('/projects/:id/love'), mark('loves', 'userLove', 'DELETE'), {login: true, body: false}],
        ['POST', at('/projects/:id/favorite'), mark('favorites', 'userFavorite', 'POST'), {login: true, body: false}],
        ['DELETE', at('/projects/:id/favorite'), mark('favorites', 'userFavorite', 'DELETE'), {login: true, body: false}],
        ['POST', at('/users/:name/follow'), follow('add'), {login: true, body: false}],
        ['DELETE', at('/users/:name/follow'), follow('remove'), {login: true, body: false}],
        ['POST', at('/projects/:id/comments'), send('project'), {login: true}],
        ['POST', at('/studios/:id/comments'), send('studio'), {login: true}],
        // 置いたサーバーから Scratch に届くか。読むだけで、覚えたものは使わない
        ['GET', at('/check'), async () => {
            const probe = async (name, host, path, good) => {
                try { const {status, body} = await up.call(host, path); return {name, status, ok: status === 200 && !!good(body), body}; } catch (e) { if (!(e instanceof HttpError)) throw e; return {name, status: e.seen || 0, ok: false}; }
            };
            const [list, site] = await Promise.all([
                probe('一覧と検索 (api.scratch.mit.edu)', 'api', '/explore/projects?limit=1&offset=0&language=ja&mode=popular&q=*', b => b?.[0]?.id),
                probe('ログインの確認 (scratch.mit.edu)', 'site', '/session/', b => b && typeof b === 'object')
            ]);
            const id = list.ok ? shape.card(list.body[0])?.id : null, one = id && await probe('作品の情報 (api.scratch.mit.edu)', 'api', `/projects/${id}`, b => b?.project_token);
            return {project: one?.ok ? id : null, items: [list, one, site].filter(Boolean).map(({name, status, ok}) => ({name, status, ok}))};
        }, {limit: 'check'}],
        ['GET', at('/health'), () => ({ok: true, at: new Date(now()).toISOString()})]
    ];
};
