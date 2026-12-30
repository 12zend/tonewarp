// 偽の Scratch。デモとテストで使う。応答の形は scratchattach の実装と型定義に合わせた。
// 本物のデータは入っていない。作品も人も架空
import {createHash} from 'node:crypto';
import http from 'node:http';
import {ASSETS, SAMPLES} from './sample-projects.mjs';

const WORLDS = [
    ['platformer', ['雲の上のジャンプ', 'さかさま洞くつ', '紙ひこうきの塔', '月まで7段', 'ゆれる床のひみつ', '灯台守のぼうけん']],
    ['pen', ['ペンだけで描く花火', '3Dの町をペンで', 'なみなみレンダラー', '光の輪っか', '回転する図書館', '砂時計シミュレーター']],
    ['animation', ['朝ごはんが来ない', '猫とエレベーター', '30秒の雨やどり', 'となりの宇宙人', '忘れ物センター', 'おやつ会議']],
    ['music', ['指1本ドラム', '夕方のピアノ', 'ループ工作キット', '雨音シンセ', '音の階段', '口笛の地図']],
    ['game', ['1ボタン釣り', 'おにぎり防衛隊', '3色パズル', '深夜のタクシー', 'しずかな戦車', 'まよいの森の配達']],
    ['simulation', ['小さな海の水槽', 'アリの行列', '街の信号', '重力おもちゃ箱', '火山と天気', '群れのうごき']]
];
const PEOPLE = ['aozora_kobo', 'pixelmugi', 'nori-lab', 'yukidoke', 'hakobune7', 'tsumiki_sys', 'komorebi_', 'rokuro3d'];
const COLORS = [['#ff7a59', '#ffd166'], ['#2b59ff', '#7ce0ff'], ['#0f9d76', '#d7f75b'], ['#e0457b', '#ffc2d9'], ['#5b3df5', '#ffb347'], ['#1c1f2b', '#c8f031']];
const day = n => new Date(Date.UTC(2026, 11, 28) - n * 864e5).toISOString();
/** いつも同じ値になる乱数 */
const rnd = (n, k) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b + k * 2); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ x >>> 16) >>> 0) / 2 ** 32; };

const user = i => ({id: 9000 + i, username: PEOPLE[i], scratchteam: false, history: {joined: day(900 + i * 40)}, profile: {id: 9000 + i, status: '新しい作品を準備中です。', bio: '休みの日に小さなゲームを作っています。', country: 'Japan', images: {}}});
/** 人数の多い人のフォロワー */
const crowd = Array.from({length: 1095}, (_, i) => (i < PEOPLE.length ? user(i) : {...user(i % PEOPLE.length), id: 9500 + i, username: `${PEOPLE[i % PEOPLE.length]}_${i}`}));
export const projects = Array.from({length: 144}, (_, i) => {
    const w = i % WORLDS.length, [tag, names] = WORLDS[w], k = Math.floor(i / WORLDS.length), views = Math.floor(10 ** (1.5 + rnd(i, 1) * 4)), rate = 0.02 + rnd(i, 2) * 0.22;
    return {
        id: 1001 + i, title: names[k % names.length] + (k >= names.length ? ` ${Math.floor(k / names.length) + 1}` : ''), description: `作ってみました。感想を聞かせてください。 #${tag}${rnd(i, 3) > 0.5 ? ' #japan' : ''}`,
        instructions: `緑の旗を押すと始まります。\n#${tag} #${WORLDS[(w + 1) % 6][0]}`, visibility: 'visible', public: true, comments_allowed: true, is_published: true, author: user((i * 5 + k) % PEOPLE.length),
        image: '', images: {}, history: {created: day(i * 3 + 1), modified: day(i * 2), shared: day(i * 2)}, stats: {views, loves: Math.floor(views * rate), favorites: Math.floor(views * rate * 0.8), remixes: Math.floor(views * rate / 20)},
        remix: {parent: i % 9 === 8 ? 1001 + i - 8 : null, root: i % 9 === 8 ? 1001 + i - 8 : null}, project_token: `token-${1001 + i}`
    };
});
/** 特別な作品: Scratch 2 形式 / 簡易対応のブロック入り */
export const OLD = 1144, MUSIC = 1004;
/** デモのアカウントの作品 */
export const OWN = 1201, HIDDEN = 1202;
const kindOf = p => ['walk', 'spiral', 'chase'][(p.id - 1001) % 3];

const thumbnail = p => {
    const n = p.id - 1001, w = n % 6, [a, c] = COLORS[(w + Math.floor(n / 6)) % COLORS.length], q = k => rnd(n, k + 10);
    const shapes = [
        () => Array.from({length: 6}, (_, i) => `<rect x="${i * 84 - 10}" y="${290 - q(i) * 170}" width="70" height="360" rx="10" fill="${c}" opacity="${0.55 + q(i + 8) * 0.45}"/>`).join(''),
        () => Array.from({length: 14}, (_, i) => `<circle cx="240" cy="180" r="${14 + i * 17}" fill="none" stroke="${c}" stroke-width="${2 + q(i) * 7}" stroke-dasharray="${20 + q(i + 3) * 190} ${10 + q(i + 5) * 60}"/>`).join(''),
        () => `<circle cx="${150 + q(1) * 180}" cy="190" r="104" fill="${c}"/><circle cx="${190 + q(1) * 90}" cy="165" r="13" fill="${a}"/><circle cx="${250 + q(1) * 90}" cy="165" r="13" fill="${a}"/>`,
        () => Array.from({length: 13}, (_, i) => { const h = 40 + q(i) * 230; return `<rect x="${22 + i * 34}" y="${180 - h / 2}" width="20" height="${h}" rx="10" fill="${c}"/>`; }).join(''),
        () => Array.from({length: 20}, (_, i) => `<rect x="${38 + (i % 5) * 84}" y="${22 + Math.floor(i / 5) * 82}" width="68" height="68" rx="14" fill="${c}" opacity="${q(i) > 0.4 ? 1 : 0.22}"/>`).join(''),
        () => Array.from({length: 44}, (_, i) => `<circle cx="${q(i) * 480}" cy="${q(i + 60) * 360}" r="${4 + q(i + 120) * 17}" fill="${c}" opacity="${0.35 + q(i + 9) * 0.6}"/>`).join('')
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="${a}"/>${shapes[w]()}</svg>`;
};
const face = id => { const [a, c] = COLORS[id % COLORS.length]; return `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90" viewBox="0 0 90 90"><rect width="90" height="90" fill="${a}"/><circle cx="45" cy="52" r="27" fill="${c}"/><circle cx="36" cy="48" r="4" fill="${a}"/><circle cx="54" cy="48" r="4" fill="${a}"/></svg>`; };

/** デモのアカウント。実在しない */
export const ACCOUNT = {username: 'demo_user', id: 9100, token: 'demo:token-1', session: '".demoSessionValue_0123456789:abc:DEF_ghi-123"'};
const studio = {id: 501, title: '週末ゲームジャム', description: '2日で作った小さなゲームを集めています。', host: 9001, open_to_all: true, comments_allowed: true, image: '', history: {created: day(80), modified: day(1)}, stats: {followers: 214, managers: 4, projects: 24}};

export const createMock = () => {
    const work = {...structuredClone(projects[0]), id: OWN, title: 'わたしの作品', instructions: '矢印キーで動きます。', description: '音は自分で作りました。', author: {...user(0), id: ACCOUNT.id, username: ACCOUNT.username}, remix: {parent: null, root: null}, project_token: `token-${OWN}`};
    /** 共有していない作品。持ち主の合言葉が無ければ、無いのと同じに見える */
    const secret = {...structuredClone(work), id: HIDDEN, title: 'ひみつの下書き #ないしょ', instructions: 'まだ誰にも見せていません。', description: '', public: false, is_published: false, visibility: 'notvisible', history: {created: day(3), modified: day(0), shared: null}, stats: {views: 0, loves: 0, favorites: 0, remixes: 0}, project_token: `token-${HIDDEN}`};
    const made = [], find = n => (n === OWN ? work : n === HIDDEN ? secret : made.find(x => x.id === n) || projects.find(y => y.id === n)), mineOf = x => !!x && (x === work || x === secret || made.includes(x));
    const shelf = {all: [secret, work], shared: [work], notshared: [secret]};
    const state = {loves: new Set(), favorites: new Set(), follows: new Set(['pixelmugi', 'nori-lab']), token: ACCOUNT.token, next: 70001, own: work, secret, shelf, calls: [], fail: [], comments: new Map(), /** 保存された本体・素材・サムネイル */ content: new Map(), assets: new Map(), pictures: new Map(), made, /** 保存した後、古い中身を返す回数 */ lag: 0, before: null};
    const said = (n, i, text, extra = {}) => ({id: n, parent_id: null, commentee_id: null, content: text, datetime_created: day(i), datetime_modified: day(i), visibility: 'visible', author: {id: 9000 + i % 8, username: PEOPLE[i % 8], scratchteam: false, image: ''}, reply_count: 0, ...extra});
    const listOf = key => {
        if (!state.comments.has(key)) state.comments.set(key, [
            said(60001, 1, '最後の面でずっと笑ってました &lt;3 <img src="/images/emoji/cat.png" class="emoji" alt="_meow_"> 続きも待ってます！', {reply_count: 1}),
            said(60002, 3, '音とタイミングが合っていて気持ちいいです。作り方が知りたい。'), said(60003, 6, '<a href="/users/yukidoke">@yukidoke</a> に教えてもらって来ました')
        ]);
        return state.comments.get(key);
    };
    // 昔のページの部品。本物と同じく、字下げや改行が入る
    const walls = new Map();
    const wallOf = name => { const k = name.toLowerCase(); if (!walls.has(k)) walls.set(k, k === 'nori-lab' ? [] : [said(80001, 1, 'フォロー\n                    ありがとう！ <img src="//cdn.scratch.mit.edu/static/abc/images/emoji/cat.png" class="easter-egg">', {replies: [said(80002, 1, '<a href="/users/yukidoke">@yukidoke</a>\n                    こちらこそ', {parent_id: 80001})]}), said(80003, 2, '新作まってます'), said(80004, 3, '消されたもの', {removed: true}), ...Array.from({length: 30}, (_, i) => said(80100 + i, 4 + i, `あしあと ${i + 1}`))]); return walls.get(k); };
    const box = c => `<div id="comments-${c.id}" class="comment " data-comment-id="${c.id}">\n  <div class="actions-wrap"></div>\n  <a href="/users/${c.author.username}" id="comment-user" data-comment-user="${c.author.username}"><img class="avatar" src="//cdn2.scratch.mit.edu/get_image/user/${c.author.id}_60x60.png" width="45" height="45"/></a>\n  <div class="info">\n    <div class="name">\n      <a href="/users/${c.author.username}">${c.author.username}</a>${c.id === 80003 ? '*' : ''}\n    </div>\n    <div class="content">\n      ${c.content}\n    </div>\n    <div>\n      <span class="time" title="${c.datetime_created}">${c.datetime_created}</span>\n      <a class="reply" style="display: none;" data-comment-id="${c.id}" data-parent-thread="${c.parent_id || c.id}" data-commentee-id="${c.author.id}" data-control="reply-to"><span>返信</span></a>\n    </div>\n  </div>\n</div>`;
    const wall = (list, page) => { const at = (page - 1) * 20; return `${list.slice(at, at + 20).map(c => `<li class="top-level-reply${c.removed ? ' removed' : ''}">\n${box(c)}\n<ul class="replies" data-thread="comments-${c.id}">${(c.replies || []).map(r => `<li class="reply ">\n${box(r)}\n</li>`).join('')}</ul>\n</li>`).join('\n')}${list.length > at + 20 ? '<li class="more"><button data-control="load-more">もっと</button></li>' : ''}`; };
    const no = data => `<script id="error-data" type="application/json">${JSON.stringify(data)}</script>`;
    const reply = said(60011, 2, 'ありがとう！いま次を作っています。', {parent_id: 60001});

    const server = http.createServer(async (q, s) => {
        const u = new URL(q.url, 'http://mock'), p = u.pathname, bytes = await new Promise(r => { const l = []; q.on('data', c => l.push(c)).on('end', () => r(Buffer.concat(l))); }), body = bytes.toString();
        state.calls.push({method: q.method, path: p, query: Object.fromEntries(u.searchParams), headers: q.headers, body});
        const send = (status, data, type = 'application/json', headers = {}) => { s.writeHead(status, {'content-type': type, 'access-control-allow-origin': '*', ...headers}); s.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
        const trouble = state.fail.findIndex(f => p.startsWith(f.path));
        if (trouble >= 0) { const f = state.fail[trouble]; if (--f.times <= 0) state.fail.splice(trouble, 1); return send(f.status, f.body || {}, 'application/json', f.headers); }
        const from = Number(u.searchParams.get('offset') || 0), limit = Number(u.searchParams.get('limit') || 20), cut = l => l.slice(from, from + limit);
        const signed = (q.headers.cookie || '').includes(`scratchsessionsid=${ACCOUNT.session}`), token = q.headers['x-token'] === state.token;
        // 書き込みは、公式の画面と同じ印 (Cookie・合言葉・合札・自分のページからの Referer) がそろったときだけ
        const csrf = /(?:^|; )scratchcsrftoken=(\w+)/.exec(q.headers.cookie || '')?.[1], own = !!csrf && q.headers['x-csrftoken'] === csrf && (q.headers.referer || '').startsWith('https://scratch.mit.edu/'), able = signed && token && own;
        const sorted = (list, mode) => [...list].sort(mode === 'recent' ? (a, c) => (a.history.shared < c.history.shared ? 1 : -1) : mode === 'popular' ? (a, c) => c.stats.views - a.stats.views : (a, c) => c.stats.loves / c.stats.views * Math.log(c.stats.views) - a.stats.loves / a.stats.views * Math.log(a.stats.views));
        let m;

        // --- 画像と作品の中身 ---
        if ((m = /^\/get_image\/project\/(\d+)_/.exec(p))) { const x = find(+m[1]); return x ? send(200, thumbnail(x), 'image/svg+xml') : send(404, ''); }
        if ((m = /^\/get_image\/user\/(\d+)_/.exec(p))) return send(200, face(+m[1]), 'image/svg+xml');
        if (/^\/get_image\/gallery\//.test(p)) return send(200, thumbnail(projects[5]), 'image/svg+xml');
        if (p === '/images/emoji/cat.png') return send(200, face(3), 'image/svg+xml');
        // --- 作品と素材を受け取る所。公式のエディタと同じく、Cookie だけで見分ける。合札は要らない ---
        const inside = signed && (q.headers.referer || '').startsWith('https://scratch.mit.edu/');
        if (q.method === 'POST' && (m = /^\/([0-9a-f]{32})\.(\w+)$/.exec(p))) {
            if (!inside) return send(403, {code: 'Forbidden'});
            if (createHash('md5').update(bytes).digest('hex') !== m[1]) return send(400, {code: 'BadRequest'});
            state.assets.set(p.slice(1), bytes); return send(200, {status: 'ok', 'content-name': p.slice(1)});
        }
        if ((q.method === 'PUT' && (m = /^\/(\d+)$/.exec(p))) || (q.method === 'POST' && p === '/')) {
            if (!inside || q.headers['content-type'] !== 'application/json') return send(403, {code: 'Forbidden'});
            const d = JSON.parse(body), query = Object.fromEntries(u.searchParams), has = n => ASSETS[n] || state.assets.has(n);
            if (!d.targets?.length) return send(400, {code: 'BadRequest'});
            if (d.targets.some(x => [...x.costumes, ...x.sounds].some(a => !has(a.md5ext)))) return send(400, {code: 'MissingAsset'});
            if (q.method === 'PUT') {
                const x = find(+m[1]);
                if (!mineOf(x)) return send(403, {code: 'Forbidden'});
                state.before = state.content.get(x.id) || null; state.content.set(x.id, body); x.history.modified = new Date().toISOString();
                return send(200, {status: 'ok', 'autosave-interval': '120'});
            }
            const from = query.original_id && find(+query.original_id), remix = query.is_remix === '1';
            if (from ? (remix ? mineOf(from) || !from.is_published : !mineOf(from)) : remix || query.is_copy) return send(403, {code: 'Forbidden'});
            const x = {...structuredClone(secret), id: 1301 + made.length, title: remix ? `${query.title} remix` : query.title, instructions: '', description: '', history: {created: new Date().toISOString(), modified: new Date().toISOString(), shared: null}, remix: {parent: remix ? from.id : null, root: remix ? from.id : null}};
            x.project_token = `token-${x.id}`; made.push(x); shelf.all.unshift(x); shelf.notshared.unshift(x); state.content.set(x.id, body);
            return send(200, {status: 'ok', 'content-name': String(x.id), 'content-title': Buffer.from(x.title).toString('base64'), 'autosave-interval': '120'});
        }
        if ((m = /^\/internalapi\/project\/thumbnail\/(\d+)\/set\/$/.exec(p)) && q.method === 'POST') { if (!signed || !own || !mineOf(find(+m[1])) || q.headers['content-type'] !== 'image/png') return send(403, {}); state.pictures.set(+m[1], bytes); return send(200, {status: 'ok'}); }
        if ((m = /^\/proxy\/projects\/(\d+)\/share$/.exec(p)) && q.method === 'PUT') {
            const x = find(+m[1]);
            if (!able || !mineOf(x)) return send(403, {code: 'Forbidden'});
            Object.assign(x, {public: true, is_published: true, visibility: 'visible'}); x.history.shared = new Date().toISOString();
            shelf.notshared = shelf.notshared.filter(y => y !== x); if (!shelf.shared.includes(x)) shelf.shared.unshift(x);
            return send(200, x);
        }
        if ((m = /^\/internalapi\/asset\/([^/]+)\/get\/$/.exec(p)) && state.assets.has(m[1])) return send(200, state.assets.get(m[1]), 'application/octet-stream');
        if ((m = /^\/internalapi\/asset\/([^/]+)\/get\/$/.exec(p))) return ASSETS[m[1]] ? send(200, ASSETS[m[1]], 'image/svg+xml') : send(404, '');
        if ((m = /^\/(\d+)$/.exec(p))) {
            const x = find(+m[1]);
            if (!x || u.searchParams.get('token') !== x.project_token) return send(403, {code: 'Forbidden'});
            if (state.lag > 0 && state.before) { state.lag--; return send(200, state.before); }
            if (state.content.has(x.id)) return send(200, state.content.get(x.id));
            if (x.id === OLD) return send(200, {objName: 'Stage', children: []});
            const project = structuredClone(SAMPLES[kindOf(x)]);
            if (x.id === MUSIC) project.targets[1].blocks.zz = {opcode: 'music_playDrumForBeats', next: null, parent: null, inputs: {DRUM: [1, [4, '1']], BEATS: [1, [4, '0.25']]}, fields: {}, shadow: false, topLevel: true, x: 0, y: 0};
            return send(200, project);
        }
        if (/^\/projects\/\d+\/embed$/.test(p)) return send(200, '<!doctype html><meta charset="utf-8"><title>embed</title><body style="margin:0;display:grid;place-items:center;height:100vh;font:16px sans-serif;background:#eee">公式プレイヤーの代わり (デモ)</body>', 'text/html; charset=utf-8');

        // --- アカウント ---
        if (p === '/csrf_token/') return send(200, '', 'text/html', {'set-cookie': 'scratchcsrftoken=freshCsrf1; Path=/; SameSite=Lax'});
        if (p === '/session/') return send(200, signed && q.headers['x-requested-with'] === 'XMLHttpRequest' ? {user: {id: ACCOUNT.id, username: ACCOUNT.username, token: state.token, banned: false, thumbnailUrl: ''}, permissions: {mute_status: {}}, flags: {}} : {flags: {}});
        if ((m = /^\/(proxy\/)?projects\/(\d+)\/(loves|favorites)\/user\/([\w-]+)$/.exec(p))) {
            if (!(m[1] ? able : token)) return send(403, {code: 'Forbidden'});
            const set = state[m[3]], n = +m[2];
            if (m[1] && q.method === 'POST') set.add(n); else if (m[1] && q.method === 'DELETE') set.delete(n);
            return send(200, {projectId: m[2], [m[3] === 'loves' ? 'userLove' : 'userFavorite']: set.has(n), statusChanged: q.method !== 'GET'});
        }
        if ((m = /^\/proxy\/comments\/(project|studio)\/(\d+)$/.exec(p)) && q.method === 'POST') {
            if (!able) return send(403, {code: 'Forbidden'});
            const d = JSON.parse(body);
            if (d.content.includes('だめな言葉')) return send(200, {rejected: 'isBad', status: {mute_status: {}}});
            const c = said(state.next++, 0, d.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), {parent_id: d.parent_id || null, datetime_created: new Date().toISOString(), author: {id: ACCOUNT.id, username: ACCOUNT.username, scratchteam: false, image: ''}});
            const list = listOf(`${m[1]}${m[2]}`);
            if (!d.parent_id) list.unshift(c); else { const up = list.find(x => x.id === d.parent_id); if (up) up.reply_count++; (state.replies ||= []).push(c); }
            return send(200, c);
        }
        if ((m = /^\/site-api\/users\/followers\/([\w-]+)\/(add|remove)\/$/.exec(p)) && q.method === 'PUT') { if (!signed || !own) return send(403, {}); state.follows[m[2] === 'add' ? 'add' : 'delete'](m[1]); return send(200, {}); }

        if ((m = /^\/site-api\/comments\/user\/([\w-]+)\/(add\/)?$/.exec(p))) {
            const list = wallOf(m[1]), page = Number(u.searchParams.get('page') || 1), html = 'text/html; charset=utf-8';
            if (!m[2]) return page > 1 && (page - 1) * 20 >= list.length ? send(404, 'なし', html) : send(200, wall(list, page), html);
            if (q.method !== 'POST' || !signed || !own) return send(403, 'だめ', html);
            const d = JSON.parse(body);
            if (d.content.includes('だめな言葉')) return send(200, no({error: 'isBad', status: {mute_status: {}}}), html);
            if (m[1] === 'rokuro3d') return send(200, no({error: 'isDisallowed'}), html);
            const c = said(state.next++, 0, d.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), {parent_id: d.parent_id || null, datetime_created: new Date().toISOString(), author: {id: ACCOUNT.id, username: ACCOUNT.username}});
            const up = list.find(x => x.id === d.parent_id);
            if (up) (up.replies ||= []).push(c); else list.unshift(c);
            return send(200, box(c), html);
        }

        // --- 私の作品 --- 1ページ40件。終わりを過ぎると 404
        if ((m = /^\/site-api\/(projects|galleries)\/(all|shared|notshared)\/$/.exec(p))) {
            if (!signed) return send(403, {});
            const page = Number(u.searchParams.get('page') || 1), list = m[1] === 'galleries' ? [{pk: studio.id, model: 'galleries.gallery', fields: {title: studio.title, projecters_count: 24, curators_count: 4, owner: {pk: 9001, username: PEOPLE[1]}, thumbnail_url: ''}}]
                : [...shelf[m[2]]].sort((a, c) => (u.searchParams.get('ascsort') === 'title' ? (a.title < c.title ? -1 : 1) : 0)).map(x => ({pk: x.id, model: 'projects.project', fields: {title: x.title, isPublished: x.is_published, view_count: x.stats.views, love_count: x.stats.loves, favorite_count: x.stats.favorites, remixers_count: x.stats.remixes, commenters_count: 0, creator: {pk: ACCOUNT.id, username: ACCOUNT.username}, datetime_created: x.history.created, datetime_modified: x.history.modified, datetime_shared: x.history.shared, thumbnail_url: ''}}));
            const at = (page - 1) * 40;
            return page > 1 && at >= list.length ? send(404, {}) : send(200, list.slice(at, at + 40));
        }

        // --- 一覧 ---
        const search = u.searchParams.get('q') || '', mode = u.searchParams.get('mode'), hit = x => search === '*' || `${x.title} ${x.instructions} ${x.description} ${x.author.username}`.toLowerCase().includes(search.toLowerCase().replace(/^#/, ''));
        if (p === '/search/projects' || p === '/explore/projects') return send(200, cut(sorted(projects.filter(hit), mode)));
        if (p === '/search/studios') return send(200, cut([studio].filter(x => x.title.includes(search))));
        if (p === '/proxy/featured') {
            const row = list => list.map(x => ({type: 'project', id: x.id, title: x.title, creator: x.author.username, love_count: x.stats.loves, thumbnail_url: ''}));
            return send(200, {community_featured_projects: row(projects.slice(20, 36)), community_most_loved_projects: row(sorted(projects, 'popular').slice(0, 16)), community_most_remixed_projects: row(projects.slice(40, 52)), community_newest_projects: row(projects.slice(0, 12)), community_featured_studios: [{type: 'gallery', id: 501, title: studio.title, thumbnail_url: ''}]});
        }
        if ((m = /^\/projects\/(\d+)$/.exec(p)) && q.method === 'PUT') {
            const x = find(+m[1]), d = JSON.parse(body);
            if (!token || !mineOf(x)) return send(403, {code: 'Forbidden'});
            if (Object.values(d).some(v => v.includes('だめな言葉'))) return send(400, {code: 'BadRequest'});
            Object.assign(x, d);
            return send(200, x);
        }
        if ((m = /^\/projects\/(\d+)$/.exec(p))) { const x = find(+m[1]); return x && (x.is_published || token) ? send(200, x) : send(404, {code: 'NotFound', message: ''}); }
        if ((m = /^\/projects\/(\d+)\/remixes$/.exec(p))) return send(200, cut(projects.filter(x => x.remix.parent === +m[1])));
        if ((m = /^\/users\/([\w-]+)\/projects\/(\d+)\/comments(?:\/(\d+)\/replies)?$/.exec(p))) return send(200, cut(m[3] ? [...(+m[3] === 60001 ? [reply] : []), ...(state.replies || []).filter(x => x.parent_id === +m[3])] : listOf(`project${m[2]}`)));
        if ((m = /^\/studios\/(\d+)\/comments(?:\/(\d+)\/replies)?$/.exec(p))) return send(200, cut(m[2] ? [reply] : listOf(`studio${m[1]}`)));
        if (p === '/studios/501') return send(200, studio);
        if (p === '/studios/501/projects') return send(200, cut(projects.slice(60, 84).map(x => ({id: x.id, title: x.title, image: '', creator_id: x.author.id, username: x.author.username, avatar: {}, actor_id: 1}))));
        if ((m = /^\/users\/([\w-]+)\/following\/users\/projects$/.exec(p))) return token ? send(200, cut(sorted(projects.filter(x => state.follows.has(x.author.username)), 'recent'))) : send(403, {});
        // 人の一覧と、総数の出る昔からのページ (最後が / )。yukidoke だけ人数が多く、nori-lab にはだれもいない
        if ((m = /^\/users\/([\w-]+)\/(followers|following)(\/?)$/.exec(p))) {
            const who = m[1].toLowerCase(), i = PEOPLE.findIndex(n => n.toLowerCase() === who);
            if (i < 0 && who !== ACCOUNT.username) return send(404, {code: 'NotFound'});
            const list = who === ACCOUNT.username ? (m[2] === 'following' ? [...state.follows].map(n => user(PEOPLE.indexOf(n))) : []) : who === 'nori-lab' ? [] : who === 'yukidoke' && m[2] === 'followers' ? crowd : PEOPLE.map((_, k) => user(k)).filter((_, k) => k !== i && (k + i) % 2);
            if (!m[3]) return send(200, cut(list));
            return send(200, `<html><body><div class="box-head"><h2><a href="/users/${m[1]}/">${m[1]}</a> &raquo;\n  ${m[2] === 'followers' ? 'Followers' : 'Following'} (${list.length})\n</h2></div></body></html>`, 'text/html');
        }
        if ((m = /^\/users\/([\w-]+)(?:\/(projects|favorites))?$/.exec(p))) {
            const i = PEOPLE.findIndex(n => n.toLowerCase() === m[1].toLowerCase()), me = m[1] === ACCOUNT.username;
            if (i < 0 && !me) return send(404, {code: 'NotFound'});
            if (!m[2]) return send(200, me ? {...user(0), id: ACCOUNT.id, username: ACCOUNT.username} : user(i));
            // 本物と同じく、利用者の作品一覧には作者名が入らない
            const bare = x => ({...x, author: {...x.author, username: undefined}});
            return send(200, cut(me ? (m[2] === 'projects' ? [bare(work)] : []) : m[2] === 'projects' ? projects.filter(x => x.author.username === PEOPLE[i]).map(bare) : projects.slice(i * 3, i * 3 + 9).map(bare)));
        }
        return send(404, {code: 'NotFound'});
    });
    return Object.assign(server, {state});
};
