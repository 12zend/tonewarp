// tonewarp のページから頼まれた操作を、このブラウザーの Scratch のログインで、Scratch に直接送る。
// ログイン情報は、どのサーバーにもページにも渡さない。できることは、下の READS と WRITES と STEPS に書いたものだけ
const ORIGIN = '__ORIGIN__';
/** 同意した内容。相手か、扱うもの・使い道が変わったら、もう一度聞く (panel.js と同じ値) */
const TERMS = `5 ${ORIGIN}`;
const SITE = 'https://scratch.mit.edu', API = 'https://api.scratch.mit.edu', PROJECTS = 'https://projects.scratch.mit.edu', ASSETS = 'https://assets.scratch.mit.edu';
const SCRATCH = {origins: [SITE, API, PROJECTS, ASSETS].map(x => `${x}/*`)};

class Refused extends Error { constructor (code, more = {}) { super(code); this.info = {code, ...more}; } }

// --- 頼まれた値の検査。ここを通ったものだけを URL と本文に入れる ---
const bad = () => { throw new Refused('input'); };
const idOf = x => (Number.isSafeInteger(x) && x > 0 && x < 1e15 ? x : bad());
const nameOf = x => (typeof x === 'string' && /^[\w-]{1,30}$/.test(x) ? x : bad());
const onOf = x => (typeof x === 'boolean' ? x : bad());
const fileOf = x => (typeof x === 'string' && /^[0-9a-f]{32}\.(svg|png|jpe?g|gif|bmp|wav|mp3)$/.test(x) ? x : bad());

// --- Scratch への通信 ---
let rule = null;
/** Scratch は、書き込みの Referer が自分のページかを見る。この拡張機能が自分で送るものにだけ付ける */
const setReferer = () => rule ||= chrome.declarativeNetRequest.updateSessionRules({removeRuleIds: [1], addRules: [{
    id: 1, action: {type: 'modifyHeaders', requestHeaders: [{header: 'referer', operation: 'set', value: `${SITE}/`}]},
    condition: {initiatorDomains: [chrome.runtime.id], requestDomains: ['scratch.mit.edu'], requestMethods: ['post', 'put', 'delete'], resourceTypes: ['xmlhttprequest'], tabIds: [-1]}
}]}).catch(e => { rule = null; throw e; });
/** 書き込みに付ける合札 (scratchcsrftoken)。無ければ、公式の画面と同じく /csrf_token/ で作ってもらう */
const csrf = async () => {
    const read = async () => (await chrome.cookies.get({url: `${SITE}/`, name: 'scratchcsrftoken'}))?.value;
    const old = await read();
    if (old) return old;
    await fetch(`${SITE}/csrf_token/`, {credentials: 'include', signal: AbortSignal.timeout(15000)}).catch(() => { throw new Refused('offline'); });
    const made = await read();
    if (!made) throw new Refused('denied');
    return made;
};
/**
 * @param {{method?: string, token?: string, json?: object, raw?: BodyInit, type?: string, html?: boolean, plain?: boolean, wait?: number}} [opt]
 *   raw: そのまま送る中身 / type: raw の種類 / html: 返事を文字のまま受け取る / plain: 作品と素材の置き場所。公式のエディタと同じく、合札などを付けない
 */
const request = async (url, {method = 'GET', token, json, raw, type, html = false, plain = false, wait = 15000} = {}) => {
    const write = method !== 'GET', headers = {...(plain ? {} : {accept: html ? 'text/html' : 'application/json', 'x-requested-with': 'XMLHttpRequest'}), ...(token ? {'x-token': token} : {}), ...(json ? {'content-type': 'application/json'} : type ? {'content-type': type} : {})};
    if (write) { await setReferer(); if (!plain) headers['x-csrftoken'] = await csrf(); }
    let res, body = null;
    try {
        res = await fetch(url, {method, headers, credentials: 'include', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(wait), ...(json ? {body: JSON.stringify(json)} : raw ? {body: raw} : {})});
        body = html ? await res.text() : await res.json().catch(() => null);
    } catch { throw new Refused(write ? 'unsure' : 'offline'); }
    if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) throw new Refused('denied');
    if (res.status === 429) throw new Refused('busy');
    if (res.status >= 500) throw new Refused('upstream');
    // Scratch の時計での時刻。秒までしか書いていないので、その秒の終わりにする
    return {status: res.status, body, at: (Date.parse(res.headers.get('date')) || Date.now()) + 999};
};

/** 今のログインの持ち主と、操作に要る合言葉。1分だけメモリーに置く */
let known = null;
const session = async fresh => {
    if (!fresh && known && Date.now() - known.at < 6e4) return known;
    known = null;
    const u = (await request(`${SITE}/session/`)).body?.user;
    if (!u?.username || !u.token || !/^[\w-]{1,30}$/.test(u.username) || !/^[\x21-\x7e]{1,500}$/.test(u.token)) throw new Refused('signedout');
    if (u.banned) throw new Refused('banned');
    return known = {id: Number(u.id) || null, name: u.username, token: u.token, at: Date.now()};
};

/** 自分の作品。共有していないものも読める。自分のものかどうかは、Scratch の返事で確かめる */
const ownOf = async (n, s) => {
    const {status, body} = await request(`${API}/projects/${n}`, {token: s.token});
    if (status === 404) throw new Refused('gone');
    if (Number(body?.id) !== n) throw new Refused('upstream');
    if (body.author?.username !== s.name && !(s.id && Number(body.author?.id) === s.id)) throw new Refused('notowner');
    return body;
};
const textOf = async (n, s) => {
    const body = await ownOf(n, s);
    return {instructions: String(body.instructions ?? ''), description: String(body.description ?? '')};
};
/** 画面に出ている名前と同じ人のものだけを返す。Scratch のほうで、別の人に変わっていることがある */
const holder = async as => { const s = await session(true); if (s.name !== as) throw new Refused('changed'); return s; };
/** 「私の作品」の棚と並べ方 (昇順の鍵, 降順の鍵)。公開の API には無いので、公式の画面と同じ口を読む */
const SHELVES = {all: 'projects/all', shared: 'projects/shared', unshared: 'projects/notshared', studios: 'galleries/all'};
const SORTS = {recent: ['', ''], title: ['title', ''], views: ['', 'view_count'], loves: ['', 'love_count']};
const READS = {
    me: async () => { const {id, name} = await session(true); return {id, name}; },
    /** フォロー中の人の新作 */
    feed: async () => {
        const s = await session(), {body} = await request(`${API}/users/${s.name}/following/users/projects?limit=24&offset=0`, {token: s.token});
        return Array.isArray(body) ? body : [];
    },
    /** フォロー中の人の名前。数ページかかるので最大200人まで */
    following: async () => {
        const s = await session(), names = [];
        for (let from = 0; from < 200; from += 40) {
            const {body} = await request(`${API}/users/${s.name}/following?limit=40&offset=${from}`);
            if (!Array.isArray(body)) break;
            for (const u of body) if (typeof u?.username === 'string') names.push(u.username);
            if (body.length < 40) break;
        }
        return names;
    },
    /** この作品に好き・お気に入りを付けたか */
    mine: async ({project}) => {
        const n = idOf(project), s = await session();
        const [love, fave] = await Promise.all(['loves', 'favorites'].map(k => request(`${API}/projects/${n}/${k}/user/${s.name}`, {token: s.token})));
        return {love: love.body?.userLove === true, fave: fave.body?.userFavorite === true};
    },
    /** 書き直す前の、自分の作品の文 */
    text: async ({project}) => { const n = idOf(project); return textOf(n, await session()); },
    /** 私の作品。共有していないものと、参加しているスタジオも入る */
    stuff: async ({shelf, sort, page, as}) => {
        if (!Object.hasOwn(SHELVES, shelf) || !Object.hasOwn(SORTS, sort) || !(idOf(page) <= 1000)) bad();
        await holder(as);
        const [up, down] = SORTS[sort], {status, body} = await request(`${SITE}/site-api/${SHELVES[shelf]}/?page=${page}&ascsort=${up}&descsort=${down}`);
        // 終わりを過ぎたページは 404 になる
        if (status === 404 && page > 1) return {items: [], next: null};
        if (status >= 400 || !Array.isArray(body)) throw new Refused('upstream');
        return {items: body.map(({pk, fields: f}) => ({
            id: pk, title: f?.title, shared: f?.isPublished, modified: f?.datetime_modified, views: f?.view_count, loves: f?.love_count, projects: f?.projecters_count
        })), next: body.length ? page + 1 : null};
    },
    /** 自分の作品1つ。token は、作品の本体を配信サーバーから取るための、数分で切れる札 */
    own: async ({project, as}) => {
        const n = idOf(project), b = await ownOf(n, await holder(as));
        if (typeof b.project_token !== 'string') throw new Refused('upstream');
        return {token: b.project_token, shared: b.is_published ?? b.public, project: {
            id: b.id, title: b.title, instructions: b.instructions, description: b.description, author: {id: b.author.id, username: b.author.username}, history: b.history, stats: b.stats, remix: b.remix, comments_allowed: b.comments_allowed
        }};
    }
};

/** 好き・お気に入り。Scratch での綴りは loves / favorites、応答は userLove / userFavorite */
const mark = (kind, key) => ({project, on}) => {
    const n = idOf(project), method = onOf(on) ? 'POST' : 'DELETE';
    return async s => {
        const {status, body} = await request(`${API}/proxy/projects/${n}/${kind}/user/${s.name}`, {method, token: s.token});
        if (status >= 400 || typeof body?.[key] !== 'boolean') throw new Refused('upstream');
        return {on: body[key]};
    };
};
/** コメントの本文と返信先 */
const words = ({content, parent, to}) => {
    const ref = x => (x === null || x === undefined ? '' : idOf(x)), json = {content: typeof content === 'string' ? content.trim() : bad(), parent_id: ref(parent), commentee_id: ref(to)};
    if (!json.content) throw new Refused('rejected', {reason: 'isEmpty'});
    if ([...json.content].length > 500) throw new Refused('rejected', {reason: 'isTooLong'});
    return json;
};
const why = x => (typeof x === 'string' && /^\w{1,40}$/.test(x) ? x : 'error');
/** 値を検査してから、送る関数を返す */
const WRITES = {
    love: mark('loves', 'userLove'),
    favorite: mark('favorites', 'userFavorite'),
    follow: ({name, on}) => {
        const who = nameOf(name), how = onOf(on) ? 'add' : 'remove';
        return async s => {
            if (who.toLowerCase() === s.name.toLowerCase()) throw new Refused('self');
            if ((await request(`${SITE}/site-api/users/followers/${who}/${how}/?usernames=${s.name}`, {method: 'PUT', token: s.token})).status >= 400) throw new Refused('upstream');
            return {on};
        };
    },
    comment: ({kind, id, ...rest}) => {
        const n = idOf(id);
        if (kind !== 'project' && kind !== 'studio') bad();
        const json = words(rest);
        return async s => {
            const {status, body} = await request(`${API}/proxy/comments/${kind}/${n}`, {method: 'POST', token: s.token, json});
            if (!body?.id) throw new Refused('rejected', {reason: body?.rejected ? why(body.rejected) : status === 404 ? 'isDisallowed' : 'error'});
            return {id: body.id, content: body.content, parent_id: body.parent_id, datetime_created: body.datetime_created, reply_count: 0, author: body.author?.username ? body.author : {id: s.id, username: s.name}};
        };
    },
    /** プロフィールへのコメント。昔からの口で、送れたかどうかも HTML で返ってくる */
    profileComment: ({name, ...rest}) => {
        const who = nameOf(name), json = words(rest);
        return async s => {
            const {status, body} = await request(`${SITE}/site-api/comments/user/${who}/add/`, {method: 'POST', json, html: true});
            const id = /\bdata-comment-id="(\d{1,15})"/.exec(body)?.[1], content = /<div class="content">([^]*?)<\/div>/.exec(body)?.[1];
            if (status < 400 && id && content !== undefined) return {id: Number(id), content, parent_id: json.parent_id || null, datetime_created: new Date().toISOString(), reply_count: 0, author: {id: s.id, username: s.name}};
            let no = null;
            try { no = JSON.parse(/<script id="error-data"[^>]*>([^]*?)<\/script>/.exec(body)?.[1] ?? body); } catch { /* 理由が書いていない */ }
            if (no?.error) throw new Refused('rejected', {reason: why(no.error)});
            if ((no?.status?.mute_status || no?.mute_status)?.muteExpiresAt) throw new Refused('rejected', {reason: 'isMuted'});
            if (status >= 400) throw new Refused('rejected', {reason: status === 404 ? 'isDisallowed' : 'error'});
            // 受け取られたのに返事が読めない。もう一度送ると、2つになるかもしれない
            throw new Refused('unsure');
        };
    },
    /**
     * 自分の作品の「使い方」(instructions) か「メモとクレジット」(description) を書き換える。ほかの項目は送らない。
     * before は、書き始めたときの文。今の文と違えば、送らずに今の文を返す
     */
    describe: ({project, field, text, before}) => {
        const n = idOf(project);
        if (!['instructions', 'description'].includes(field) || typeof text !== 'string' || typeof before !== 'string') bad();
        if (text.length > 5000) throw new Refused('toolong');
        return async s => {
            const now = (await textOf(n, s))[field];
            if (now !== before) throw new Refused('conflict', {now});
            const {status, body, at} = await request(`${API}/projects/${n}`, {method: 'PUT', token: s.token, json: {[field]: text}});
            if (status === 400) throw new Refused('unfit');
            if (status >= 400) throw new Refused('upstream');
            if (typeof body?.[field] !== 'string') throw new Refused('unsure');
            return {text: body[field], at};
        };
    },
    /** 作品を作る・保存する・共有する前の、券。続きは STEPS */
    begin: args => openTicket(args)
};

// --- 作品を作る・保存する・リミックスする・共有する ---
// 送るものが多く時間もかかるので、利用者が押したときに券 (ticket) を1枚作り、続きはその券に書いてあることだけを、1度ずつ行う
const LONG = 6e5, KINDS = ['create', 'save', 'copy', 'remix', 'share'];
/** Scratch の上限。素材は1つ10MB、作品の本体は5MB */
const MOST = {asset: 10 * 2 ** 20, json: 5 * 2 ** 20};
const tickets = async () => { const {tickets: all = {}} = await chrome.storage.session.get('tickets'); return Object.fromEntries(Object.entries(all).filter(([, t]) => Date.now() - t.at < LONG)); };
const keepTicket = async (id, t) => { const all = await tickets(); if (t) all[id] = t; else delete all[id]; await chrome.storage.session.set({tickets: all}); };
const titleFrom = x => (typeof x === 'string' && x.trim() && x.length <= 100 ? x.trim() : bad());
/** base64 → 中身 */
const bytesOf = (x, most) => {
    if (typeof x !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(x)) bad();
    if (x.length > most * 4 / 3 + 4) throw new Refused('big');
    const s = atob(x), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
};
/** 書き方の違い (空白など) を除いてから比べるための印。public/js/save.js と同じ作り方 */
const markOf = async text => {
    let same = text;
    try { same = JSON.stringify(JSON.parse(text)); } catch { /* Scratch 3 より前の形式。そのまま比べる */ }
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(same)))].map(x => x.toString(16).padStart(2, '0')).join('');
};
/** 大まかな中身。Scratch が保存のときに書き方を整えていても、欠けていないかを確かめられる */
const outline = text => { try { return JSON.stringify(JSON.parse(text).targets.map(t => [t.name, Object.keys(t.blocks).length, t.costumes.map(c => c.assetId), t.sounds.map(s => s.assetId)])); } catch { return null; } };
/** 今 Scratch にある、作品の本体 */
const contentOf = async (n, pass) => {
    const {status, body} = await request(`${PROJECTS}/${n}?token=${encodeURIComponent(pass)}`, {plain: true, html: true, wait: 60000});
    if (status >= 400 || !body) throw new Refused('upstream');
    return body;
};
const pause = ms => new Promise(r => setTimeout(r, ms));

/** 券を作る。ここでは Scratch には何も送らない */
const openTicket = ({kind, project, assets, share = false, as}) => {
    if (!KINDS.includes(kind) || !Array.isArray(assets) || assets.length > 2000) bad();
    const t = {kind, project: kind === 'create' ? null : idOf(project), assets: assets.map(fileOf), share: onOf(share) || kind === 'share', done: false, pictured: false, name: as};
    if (kind === 'share' && t.assets.length) bad();
    return async (s, tab) => {
        // 自分の作品にしかできないことは、始める前に断る
        if (['save', 'copy', 'share'].includes(kind)) await ownOf(t.project, s);
        const ticket = crypto.randomUUID();
        await keepTicket(ticket, {...t, tab, at: Date.now()});
        return {ticket};
    };
};
const STEPS = {
    /** 素材を1つ送る。作品の本体より先に送り終える */
    asset: async (t, id, {name, data}) => {
        const file = fileOf(name), raw = bytesOf(data, MOST.asset);
        if (t.done || !t.assets.includes(file)) bad();
        const {status, body} = await request(`${ASSETS}/${file}`, {method: 'POST', raw, plain: true, wait: 60000});
        if (status >= 400 || body?.status !== 'ok') throw new Refused('asset');
        t.assets = t.assets.filter(x => x !== file);
        await keepTicket(id, t);
        return {};
    },
    /**
     * 作品の本体を送る
     * @returns {Promise<{id: number, title: string, marks: string[], checked: boolean}>} marks: 次に保存するときに「変わっていない」と見なす中身 / checked: 読み直して、送ったとおりだった
     */
    content: async (t, id, {json, title, before}) => {
        const name = titleFrom(title);
        if (typeof json !== 'string' || t.done || t.kind === 'share') bad();
        if (new TextEncoder().encode(json).length > MOST.json) throw new Refused('big');
        // 空の作品や壊れた作品で上書きしない
        if (!JSON.parse(json).targets?.some(x => x.isStage) || !outline(json)) bad();
        if (t.assets.length) throw new Refused('asset');
        const s = await holder(t.name), head = {method: 'POST', raw: json, type: 'application/json', plain: true, wait: 60000};
        let n = t.project, old = null;
        if (t.kind === 'save') {
            if (!Array.isArray(before)) bad();
            const now = await ownOf(n, s);
            old = await markOf(await contentOf(n, now.project_token));
            // 開いた後に、ほかの画面で保存されていた。上書きすると消えてしまう
            if (!before.includes(old)) throw new Refused('moved');
            t.done = true; await keepTicket(id, t);
            const {status} = await request(`${PROJECTS}/${n}`, {...head, method: 'PUT'});
            if (status >= 400) throw new Refused('upstream');
            // 題名は別の口。中身が入った後に直す
            if (now.title !== name) await request(`${API}/projects/${n}`, {method: 'PUT', token: s.token, json: {title: name}}).catch(() => {});
        } else {
            t.done = true; await keepTicket(id, t);
            const q = new URLSearchParams(t.kind === 'create' ? {title: name} : {[t.kind === 'copy' ? 'is_copy' : 'is_remix']: '1', original_id: String(t.project), title: name});
            const {status, body} = await request(`${PROJECTS}/?${q}`, head);
            if (status >= 400) throw new Refused('upstream');
            n = Number(body?.['content-name']);
            if (!Number.isSafeInteger(n) || n <= 0) throw new Refused('unsure');
            t.project = n; await keepTicket(id, t);
        }
        // 読み直して確かめる。直後は、まだ古いものが返ることがある
        const sent = await markOf(json), marks = [sent, ...(old ? [old] : [])];
        let checked = false, real = name;
        for (let i = 0; i < 3 && !checked; i++) {
            if (i) await pause(700);
            try {
                const now = await ownOf(n, s), text = await contentOf(n, now.project_token), mark = await markOf(text);
                real = String(now.title || name);
                checked = mark === sent || (mark !== old && outline(text) === outline(json));
                if (checked && !marks.includes(mark)) marks.push(mark);
            } catch { /* 送れてはいる。確かめられなかったとだけ伝える */ }
        }
        return {id: n, title: real, marks, checked};
    },
    /** サムネイル。失敗しても、作品は保存できている */
    picture: async (t, id, {data}) => {
        const raw = bytesOf(data, MOST.asset);
        if (!t.done || t.pictured) bad();
        t.pictured = true; await keepTicket(id, t);
        await holder(t.name);
        if ((await request(`${SITE}/internalapi/project/thumbnail/${t.project}/set/`, {method: 'POST', raw, type: 'image/png', wait: 30000, html: true})).status >= 400) throw new Refused('upstream');
        return {};
    },
    /** 共有する。だれでも見られるようになる。券を作ったときに、共有すると言われたものだけ */
    share: async (t, id) => {
        if (!t.share || (t.kind !== 'share' && !t.done)) bad();
        t.share = false; await keepTicket(id, t);
        const s = await holder(t.name);
        await ownOf(t.project, s);
        const {status, at} = await request(`${API}/proxy/projects/${t.project}/share`, {method: 'PUT', token: s.token});
        if (status >= 400) throw new Refused('unshared');
        return {id: t.project, at};
    }
};

/** 送りすぎの歯止め。ページに不具合があっても、1分に20回、コメントは10分に20回、作品の保存と共有は10分に30回まで */
const count = async name => {
    const action = name === 'profileComment' ? 'comment' : name;
    const t = Date.now(), {sent = []} = await chrome.storage.session.get('sent'), recent = sent.filter(x => t - x.at < 6e5);
    if (recent.filter(x => t - x.at < 6e4).length >= 20 || recent.filter(x => x.action === action).length >= ({comment: 20, begin: 30}[action] ?? Infinity)) throw new Refused('limit');
    await chrome.storage.session.set({sent: [...recent, {action, at: t}]});
};
/** 書き込みは1つずつ */
let line = Promise.resolve();
const inLine = f => { const p = line.then(f); line = p.catch(() => {}); return p; };

const agreed = async () => (await chrome.storage.local.get('agreed')).agreed === TERMS && chrome.permissions.contains(SCRATCH);
const panel = tab => chrome.tabs.create({url: chrome.runtime.getURL(`panel.html${tab === undefined ? '' : `?tab=${tab}`}`)});

const run = async ({action, args, quiet, gesture}, tab) => {
    const write = Object.hasOwn(WRITES, action), a = args && typeof args === 'object' ? args : {};
    const step = Object.hasOwn(STEPS, action);
    if (!write && !step && !Object.hasOwn(READS, action)) throw new Refused('input');
    if (!await agreed()) {
        known = null;
        // 確認画面を開くのは、利用者がログインを押したときだけ
        if (action !== 'me' || quiet || !gesture) throw new Refused('consent');
        await panel(tab.id);
        return {waiting: true};
    }
    if (step) {
        return inLine(async () => {
            const t = typeof a.ticket === 'string' && (await tickets())[a.ticket];
            if (!t || t.tab !== tab.id) throw new Refused('ticket');
            return {data: await STEPS[action](t, a.ticket, a)};
        });
    }
    if (!write) return {data: await READS[action](a)};
    if (!gesture) throw new Refused('gesture');
    const send = WRITES[action](a);
    return inLine(async () => {
        const s = await session(true);
        // 画面に出ている名前と違うアカウントでは送らない
        if (s.name !== a.as) throw new Refused('changed');
        await count(action);
        return {data: await send(s, tab.id)};
    });
};

chrome.runtime.onMessage.addListener((message, sender, answer) => {
    // 拡張機能自身が ORIGIN の一番上のページに入れたスクリプトからだけ受け付ける
    if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 || !sender.url || new URL(sender.url).origin !== ORIGIN || message?.type !== 'call') return false;
    run(message, sender.tab).then(answer, e => answer({error: e instanceof Refused ? e.info : {code: 'broken'}}));
    return true;
});
chrome.action.onClicked.addListener(() => { panel(); });
