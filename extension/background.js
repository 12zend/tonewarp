// tonewarp のページから頼まれた操作を、このブラウザーの Scratch のログインで、Scratch に直接送る。
// ログイン情報は、どのサーバーにもページにも渡さない。できることは、下の READS と WRITES に書いたものだけ
const ORIGIN = '__ORIGIN__';
/** 同意した内容。相手か、扱うもの・使い道が変わったら、もう一度聞く (panel.js と同じ値) */
const TERMS = `4 ${ORIGIN}`;
const SITE = 'https://scratch.mit.edu', API = 'https://api.scratch.mit.edu';
const SCRATCH = {origins: [`${SITE}/*`, `${API}/*`]};

class Refused extends Error { constructor (code, more = {}) { super(code); this.info = {code, ...more}; } }

// --- 頼まれた値の検査。ここを通ったものだけを URL と本文に入れる ---
const bad = () => { throw new Refused('input'); };
const idOf = x => (Number.isSafeInteger(x) && x > 0 && x < 1e15 ? x : bad());
const nameOf = x => (typeof x === 'string' && /^[\w-]{1,30}$/.test(x) ? x : bad());
const onOf = x => (typeof x === 'boolean' ? x : bad());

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
const request = async (url, {method = 'GET', token, json, html = false} = {}) => {
    const write = method !== 'GET', headers = {accept: html ? 'text/html' : 'application/json', 'x-requested-with': 'XMLHttpRequest', ...(token ? {'x-token': token} : {}), ...(json ? {'content-type': 'application/json'} : {})};
    if (write) { await setReferer(); headers['x-csrftoken'] = await csrf(); }
    let res, body = null;
    try {
        res = await fetch(url, {method, headers, credentials: 'include', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000), ...(json ? {body: JSON.stringify(json)} : {})});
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
    }
};

/** 送りすぎの歯止め。ページに不具合があっても、1分に20回、コメントは10分に20回まで */
const count = async name => {
    const action = name === 'profileComment' ? 'comment' : name;
    const t = Date.now(), {sent = []} = await chrome.storage.session.get('sent'), recent = sent.filter(x => t - x.at < 6e5);
    if (recent.filter(x => t - x.at < 6e4).length >= 20 || (action === 'comment' && recent.filter(x => x.action === action).length >= 20)) throw new Refused('limit');
    await chrome.storage.session.set({sent: [...recent, {action, at: t}]});
};
/** 書き込みは1つずつ */
let line = Promise.resolve();
const inLine = f => { const p = line.then(f); line = p.catch(() => {}); return p; };

const agreed = async () => (await chrome.storage.local.get('agreed')).agreed === TERMS && chrome.permissions.contains(SCRATCH);
const panel = tab => chrome.tabs.create({url: chrome.runtime.getURL(`panel.html${tab === undefined ? '' : `?tab=${tab}`}`)});

const run = async ({action, args, quiet, gesture}, tab) => {
    const write = Object.hasOwn(WRITES, action), a = args && typeof args === 'object' ? args : {};
    if (!write && !Object.hasOwn(READS, action)) throw new Refused('input');
    if (!await agreed()) {
        known = null;
        // 確認画面を開くのは、利用者がログインを押したときだけ
        if (action !== 'me' || quiet || !gesture) throw new Refused('consent');
        await panel(tab.id);
        return {waiting: true};
    }
    if (!write) return {data: await READS[action](a)};
    if (!gesture) throw new Refused('gesture');
    const send = WRITES[action](a);
    return inLine(async () => {
        const s = await session(true);
        // 画面に出ている名前と違うアカウントでは送らない
        if (s.name !== a.as) throw new Refused('changed');
        await count(action);
        return {data: await send(s)};
    });
};

chrome.runtime.onMessage.addListener((message, sender, answer) => {
    // 拡張機能自身が ORIGIN の一番上のページに入れたスクリプトからだけ受け付ける
    if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 || !sender.url || new URL(sender.url).origin !== ORIGIN || message?.type !== 'call') return false;
    run(message, sender.tab).then(answer, e => answer({error: e instanceof Refused ? e.info : {code: 'broken'}}));
    return true;
});
chrome.action.onClicked.addListener(() => { panel(); });
