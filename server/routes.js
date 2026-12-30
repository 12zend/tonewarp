// API の一覧。どれも公開情報を読むだけ。アカウントを使う操作は、拡張機能がブラウザーから Scratch に直接送るので、ここには来ない
// [パス, 処理, 設定]
//   keep:  ブラウザーに覚えさせる秒数。0 は毎回確かめさせる。無ければ覚えさせない
import {HttpError} from './errors.js';
import {makeShapes, total} from '../public/js/shape.js';

const PAGE = 24;
/** 人の一覧は小さいので、1度に多めに。Scratch が1度に返すのは40人まで */
const PEOPLE = 40;
/** プロフィールのコメントは、ここまでしか返ってこない */
const LAST_PAGE = 67;
const MIN = 60e3, HOUR = 60 * MIN;
const ID = '(?<id>[1-9]\\d{0,14})', NAME = '(?<name>[\\w-]{1,30})';
const at = path => new RegExp(`^/api${path.replace(':id', ID).replace(':name', NAME).replace(':cid', '(?<cid>[1-9]\\d{0,14})')}$`);

/** Scratch の検索と一覧は、頼んだ言語の作品を上に出す */
const LANGS = ['ja', 'en'];
const MODES = ['trending', 'popular', 'recent'];
export const routes = ({cache, up, config, now}) => {
    const shape = makeShapes(config);

    const offset = (q, most = 9984) => {
        const n = Number(q.get('offset') || 0);
        if (!Number.isInteger(n) || n < 0 || n > most) throw new HttpError(400, 'offset', 'ページの指定が正しくありません。');
        return n;
    };
    const pick = (q, name, list) => (list.includes(q.get(name)) ? q.get(name) : list[0]);
    const text = (q, name) => (q.get(name) || '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 100);
    const enc = encodeURIComponent;
    /** 公開情報を、整えた後の JSON 文字列で覚える。share: Cloudflare の実行環境どうしで分け合う */
    const keep = (key, fresh, stale, path, make, share = true, since = 0) => cache.get(key, {fresh, stale}, async () => JSON.stringify(make(await up.get('api', path))), {share, since});
    const page = (list, from, size) => ({items: list.items, next: list.raw >= size ? from + size : null});
    /** 1ページ分。続きがあるかは、整える前の件数で決める */
    const pageOf = (make, from, size = PAGE) => raw => page({items: make(raw), raw: Array.isArray(raw) ? raw.length : 0}, from, size);

    /** since: 文を直した人が、直す前の覚え書きを見ないようにする */
    const projectOf = async (n, since) => JSON.parse(await keep(`p:${n}`, 2 * MIN, 6 * HOUR, `/projects/${n}`, shape.project, true, since));

    const comments = (kind, base) => async ({args, query}) => {
        const from = offset(query), b = await base(args.id);
        return keep(`c:${kind}:${args.id}:${args.cid || ''}:${from}`, 15e3, 0, `${b}/comments${args.cid ? `/${args.cid}/replies` : ''}?limit=${PAGE}&offset=${from}`, pageOf(shape.comments, from), false);
    };
    const projectBase = async id => {
        const p = await projectOf(id);
        if (!p.author) throw new HttpError(404, 'missing', '見つかりませんでした。');
        return `/users/${p.author.name}/projects/${id}`;
    };
    return [
        [at('/search'), ({query}) => {
            const q = text(query, 'q'), from = offset(query), mode = pick(query, 'mode', ['popular', 'trending']), lang = pick(query, 'lang', LANGS), studio = query.get('type') === 'studios';
            if (!q) return {items: [], next: null};
            return keep(`s:${lang}:${studio}:${mode}:${from}:${q.toLowerCase()}`, 5 * MIN, 6 * HOUR, `/search/${studio ? 'studios' : 'projects'}?limit=${PAGE}&offset=${from}&language=${lang}&mode=${mode}&q=${enc(q)}`, pageOf(studio ? shape.studios : shape.cards, from));
        }, {keep: 120}],
        [at('/explore'), ({query}) => {
            const tag = text(query, 'tag') || '*', from = offset(query), mode = pick(query, 'mode', MODES), lang = pick(query, 'lang', LANGS);
            return keep(`e:${lang}:${mode}:${from}:${tag.toLowerCase()}`, 5 * MIN, 12 * HOUR, `/explore/projects?limit=${PAGE}&offset=${from}&language=${lang}&mode=${mode}&q=${enc(tag)}`, pageOf(shape.cards, from));
        }, {keep: 180}],
        [at('/featured'), () => keep('featured', 10 * MIN, 24 * HOUR, '/proxy/featured', shape.featured), {keep: 300}],
        [at('/projects/:id'), async ({args, query}) => { const n = Number(query.get('after')); return projectOf(args.id, n > 0 ? Math.min(n, now()) : 0); }, {keep: 60}],
        // 作品の中身を取るための札。数分で切れるので覚えさせない
        [at('/projects/:id/token'), async ({args}) => {
            const p = await cache.get(`t:${args.id}`, {fresh: 30e3, stale: 0}, () => up.get('api', `/projects/${args.id}`));
            if (typeof p.project_token !== 'string') throw new HttpError(404, 'unplayable', 'この作品は動かせません。非公開かもしれません。');
            return {token: p.project_token, modified: p.history?.modified || null};
        }],
        [at('/projects/:id/remixes'), ({args, query}) => { const from = offset(query); return keep(`r:${args.id}:${from}`, 10 * MIN, 24 * HOUR, `/projects/${args.id}/remixes?limit=${PAGE}&offset=${from}`, pageOf(shape.cards, from)); }, {keep: 300}],
        [at('/projects/:id/comments'), comments('project', projectBase), {keep: 0}],
        [at('/projects/:id/comments/:cid/replies'), comments('project', projectBase), {keep: 0}],
        [at('/users/:name'), ({args}) => keep(`u:${args.name.toLowerCase()}`, 10 * MIN, 24 * HOUR, `/users/${args.name}`, shape.profile), {keep: 300}],
        ...['projects', 'favorites'].map(kind => [at(`/users/:name/${kind}`), ({args, query}) => {
            const from = offset(query);
            return keep(`u:${args.name.toLowerCase()}:${kind}:${from}`, 5 * MIN, 24 * HOUR, `/users/${args.name}/${kind}?limit=${PAGE}&offset=${from}`, pageOf(l => shape.cards(l, kind === 'projects' ? args.name : undefined), from));
        }, {keep: 180}]),
        // 人の増え減りは作品より早いので、短めに覚える
        ...['followers', 'following'].map(kind => [at(`/users/:name/${kind}`), ({args, query}) => {
            const from = offset(query, 1e7);
            return keep(`u:${args.name.toLowerCase()}:${kind}:${from}`, 2 * MIN, HOUR, `/users/${args.name}/${kind}?limit=${PEOPLE}&offset=${from}`, pageOf(shape.people, from, PEOPLE));
        }, {keep: 60}]),
        // 総数は API に無く、昔からのページの見出し「Followers (12)」にだけ出ている。読めなければ null
        [at('/users/:name/circle'), ({args}) => cache.get(`u:${args.name.toLowerCase()}:circle`, {fresh: 10 * MIN, stale: 6 * HOUR}, async () => {
            const read = async (kind, word) => { try { return total(await up.get('site', `/users/${args.name}/${kind}/`, {html: true}), word); } catch (e) { if (e instanceof HttpError) return null; throw e; } };
            const [followers, following] = await Promise.all([read('followers', 'Followers'), read('following', 'Following')]);
            return JSON.stringify({followers, following});
        }, {share: true}), {keep: 300}],
        // プロフィールのコメントは、昔からの口が HTML で返す。中身の読み取りは画面側 (profile-comments.js) でする。返信も中に入っている
        [at('/users/:name/comments'), ({args, query}) => {
            const n = Number(query.get('page') || 1);
            if (!Number.isInteger(n) || n < 1 || n > LAST_PAGE) throw new HttpError(400, 'offset', 'ページの指定が正しくありません。');
            return cache.get(`c:user:${args.name.toLowerCase()}:${n}`, {fresh: 15e3, stale: 0}, async () => {
                // 終わりを過ぎたページは 404 になる
                const html = await up.get('site', `/site-api/comments/user/${args.name}/?page=${n}`, {html: true}).catch(e => { if (e.status === 404) return ''; throw e; });
                return JSON.stringify({html, next: html.includes('data-control="load-more"') && n < LAST_PAGE ? n + 1 : null});
            });
        }, {keep: 0}],
        [at('/studios/:id'), ({args}) => keep(`g:${args.id}`, 10 * MIN, 24 * HOUR, `/studios/${args.id}`, shape.studio), {keep: 300}],
        [at('/studios/:id/projects'), ({args, query}) => { const from = offset(query); return keep(`g:${args.id}:p:${from}`, 5 * MIN, 24 * HOUR, `/studios/${args.id}/projects?limit=${PAGE}&offset=${from}`, pageOf(shape.studioCards, from)); }, {keep: 180}],
        [at('/studios/:id/comments'), comments('studio', async id => `/studios/${id}`), {keep: 0}],
        [at('/studios/:id/comments/:cid/replies'), comments('studio', async id => `/studios/${id}`), {keep: 0}],

        // 置いたサーバーから Scratch に届くか。読むだけで、覚えたものは使わない
        [at('/check'), async () => {
            const probe = async (kind, path, good) => {
                try { const {status, body} = await up.call('api', path); return {kind, status, ok: status === 200 && !!good(body), body}; } catch (e) { if (!(e instanceof HttpError)) throw e; return {kind, status: e.seen || 0, ok: false}; }
            };
            const list = await probe('list', '/explore/projects?limit=1&offset=0&language=ja&mode=popular&q=*', b => b?.[0]?.id);
            const id = list.ok ? shape.card(list.body[0])?.id : null, one = id && await probe('project', `/projects/${id}`, b => b?.project_token);
            return {project: one?.ok ? id : null, items: [list, one].filter(Boolean).map(({kind, status, ok}) => ({kind, status, ok}))};
        }, {limit: 'check'}],
        [at('/health'), () => ({ok: true, at: new Date(now()).toISOString()})]
    ];
};
