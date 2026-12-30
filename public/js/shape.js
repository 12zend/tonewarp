// Scratch の応答を、画面で使う小さな形に直す。項目が欠けていても落ちないこと

const num = x => (Number.isFinite(+x) && +x > 0 ? Math.floor(+x) : 0);
const str = (x, max = 10000) => (typeof x === 'string' ? x.slice(0, max) : '');
const id = x => (/^\d{1,15}$/.test(String(x)) ? Number(x) : null);

/** 本文の中の #タグ。小文字にそろえる */
export const tagsOf = (...texts) => {
    const out = new Set();
    for (const t of texts) for (const m of str(t).matchAll(/[#＃]([\p{L}\p{N}][\p{L}\p{N}\p{M}_ー-]{0,29})/gu)) {
        const tag = m[1].normalize('NFKC').toLowerCase();
        if (!/^\d+$/.test(tag)) out.add(tag);
        if (out.size >= 16) return [...out];
    }
    return [...out];
};

/** 昔からのページの見出し「Followers (1,234)」から数を読む。形が違えば null */
export const total = (html, word) => { const m = new RegExp(`\\b${word}\\s*\\(\\s*(\\d[\\d,]{0,14})\\s*\\)`).exec(str(html, 1e6)); return m ? Number(m[1].replace(/,/g, '')) : null; };

export const makeShapes = ({hosts}) => {
    const thumb = n => `${hosts.images}/get_image/project/${n}_480x360.png`;
    const face = (n, size = 90) => (n ? `${hosts.images}/get_image/user/${n}_${size}x${size}.png` : null);
    const studioThumb = (n, big) => `${hosts.images}/get_image/gallery/${n}_${big ? '510x300' : '170x100'}.png`;

    const user = (u, name) => (u && (u.username || name) ? {id: id(u.id), name: str(u.username || name, 40), avatar: face(id(u.id)), team: !!u.scratchteam} : name ? {id: null, name, avatar: null, team: false} : null);

    const people = list => (Array.isArray(list) ? list.map(u => user(u)).filter(Boolean) : []);

    /** 一覧に出す分だけ。author: 応答に作者名が無いとき (利用者の作品一覧など) の名前 */
    const card = (p, author) => {
        const n = id(p?.id);
        if (!n) return null;
        return {
            id: n, title: str(p.title, 200), author: user(p.author, author), thumb: thumb(n),
            views: num(p.stats?.views), loves: num(p.stats?.loves), faves: num(p.stats?.favorites), remixes: num(p.stats?.remixes),
            shared: str(p.history?.shared || p.history?.created, 40) || null, modified: str(p.history?.modified, 40) || null,
            tags: tagsOf(p.title, p.instructions, p.description), remixOf: id(p.remix?.parent)
        };
    };
    const cards = (list, author) => (Array.isArray(list) ? list.map(p => card(p, author)).filter(Boolean) : []);
    /** project_token はここでは返さない (すぐ切れるので、覚えておくものに混ぜない) */
    const project = p => ({
        ...card(p), instructions: str(p.instructions), notes: str(p.description), remixRoot: id(p.remix?.root),
        comments: p.comments_allowed !== false, created: str(p.history?.created, 40) || null
    });

    /** 「私の作品」の1つ。共有しているか分からなければ、していないものとして扱う */
    const mine = f => { const n = id(f?.id); return n && {id: n, title: str(f.title, 200), thumb: thumb(n), shared: f.shared === true, modified: str(f.modified, 40) || null, views: num(f.views), loves: num(f.loves)}; };
    const mineStudio = f => { const n = id(f?.id); return n && {id: n, title: str(f.title, 200), thumb: studioThumb(n), projects: num(f.projects)}; };

    const studio = s => {
        const n = id(s?.id);
        return n && {id: n, title: str(s.title, 200), about: str(s.description), thumb: studioThumb(n), cover: studioThumb(n, true), followers: num(s.stats?.followers), projects: num(s.stats?.projects), comments: s.comments_allowed !== false, modified: str(s.history?.modified, 40) || null};
    };
    const studios = list => (Array.isArray(list) ? list.map(studio).filter(Boolean) : []);
    /** スタジオの中の作品は、普通の一覧と形が違う */
    const studioCards = list => (Array.isArray(list) ? list.map(p => id(p?.id) && {
        id: id(p.id), title: str(p.title, 200), author: p.username ? {id: id(p.creator_id), name: str(p.username, 40), avatar: face(id(p.creator_id)), team: false} : null,
        thumb: thumb(id(p.id)), views: 0, loves: 0, faves: 0, remixes: 0, shared: null, modified: null, tags: tagsOf(p.title), remixOf: null
    }).filter(Boolean) : []);

    /** content は Scratch が作った HTML。画面側で文字・リンク・絵文字だけに直してから出す */
    const comment = c => {
        const n = id(c?.id);
        return n && {
            id: n, html: str(c.content, 5000), at: str(c.datetime_created, 40) || null, replies: num(c.reply_count), parent: id(c.parent_id),
            author: user(c.author) || {id: null, name: '?', avatar: null, team: false}
        };
    };
    const comments = list => (Array.isArray(list) ? list.filter(c => !c?.visibility || c.visibility === 'visible').map(comment).filter(Boolean) : []);

    /** トップページの各段 */
    const featured = f => {
        const row = list => (Array.isArray(list) ? list.filter(x => x?.type === undefined || x.type === 'project').map(x => id(x?.id) && {
            id: id(x.id), title: str(x.title, 200), author: x.creator ? {id: null, name: str(x.creator, 40), avatar: null, team: false} : null,
            thumb: thumb(id(x.id)), views: 0, loves: num(x.love_count), faves: 0, remixes: num(x.remixers_count), shared: null, modified: null, tags: tagsOf(x.title), remixOf: null
        }).filter(Boolean) : []);
        return {
            featured: row(f?.community_featured_projects), loved: row(f?.community_most_loved_projects), remixed: row(f?.community_most_remixed_projects), newest: row(f?.community_newest_projects),
            studios: (Array.isArray(f?.community_featured_studios) ? f.community_featured_studios : []).map(x => id(x?.id) && {id: id(x.id), title: str(x.title, 200), thumb: studioThumb(id(x.id))}).filter(Boolean)
        };
    };
    const profile = u => ({...user(u), photo: face(id(u.id), 500), bio: str(u.profile?.bio), status: str(u.profile?.status), country: str(u.profile?.country, 80), joined: str(u.history?.joined, 40) || null});

    return {card, cards, project, mine, mineStudio, studio, studios, studioCards, comment, comments, featured, profile, user, people, face};
};
