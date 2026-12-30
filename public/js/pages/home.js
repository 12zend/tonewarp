// トップ。前回のおすすめをまず出し、裏で新しいものを作る
import {account} from '../account.js';
import {get} from '../api.js';
import {card, section, shelf, skeleton} from '../cards.js';
import {failed, h, icon, toast} from '../dom.js';
import {recommend} from '../feed.js';
import {store} from '../store.js';

export const GENRES = [['game', 'ゲーム'], ['platformer', 'ジャンプアクション'], ['animation', 'アニメ'], ['art', 'アート'], ['music', '音楽'], ['pen', 'ペン'], ['3d', '3D'], ['simulation', 'シミュレーション'], ['puzzle', 'パズル'], ['story', '物語'], ['tutorial', '作り方'], ['rpg', 'RPG']];
/** この時間より古いおすすめは、出しつつ作り直す */
const OLD = 20 * 60e3;
const FIRST = 13, STEP = 12;

/** ジャンルを選ぶ。onchange には選んだ全部が渡る */
export const genres = onchange => {
    const on = new Set(store.interests());
    return h('div', {class: 'chips', role: 'group', 'aria-label': '好きなジャンル'}, GENRES.map(([tag, name]) => {
        const b = h('button', {class: 'chip', 'aria-pressed': String(on.has(tag)), onclick: () => {
            if (on.has(tag)) on.delete(tag); else on.add(tag);
            b.setAttribute('aria-pressed', String(on.has(tag)));
            store.setInterests([...on]); onchange?.([...on]);
        }}, name);
        return b;
    }));
};

export const home = () => {
    let items = store.recs()?.items || [], shown = FIRST, gone = false, turn = 0;
    const grid = h('div', {class: 'grid lead'}), more = h('div', {class: 'more'}), fresh = h('button', {class: 'btn fresh', hidden: true}, icon('up'), '新しいおすすめを見る');
    const drop = c => {
        store.hide(c);
        items = items.filter(x => x.card.id !== c.id); store.setRecs(items, store.recs()?.at); draw();
        toast(`「${c.title}」はもう出しません。`);
    };
    const draw = () => {
        grid.replaceChildren(...items.slice(0, shown).map(({card: c, why}, i) => card(c, {why, eager: i < 5, onhide: () => drop(c)})));
        more.replaceChildren(...(items.length > shown ? [h('button', {class: 'btn', onclick: () => { const n = shown; shown += STEP; draw(); grid.children[n]?.querySelector('a')?.focus({preventScroll: true}); }}, 'もっと見る')] : []));
    };
    const swap = next => { items = next; shown = FIRST; fresh.hidden = true; draw(); };
    /** now: 見ている途中でも、すぐ差し替える */
    const renew = async now => {
        const me = ++turn;
        try {
            const next = await recommend({user: account.user});
            if (gone || me !== turn) return;
            if (now || !items.length) return swap(next);
            // 読んでいる途中で並びが変わると困るので、押してもらう
            fresh.hidden = next.slice(0, FIRST).every((x, i) => x.card.id === items[i]?.card.id);
            fresh.onclick = () => { swap(next); grid.scrollIntoView({block: 'start'}); };
        } catch (e) { if (!gone && me === turn && !items.length) grid.replaceChildren(h('div', {class: 'span'}, failed(e, () => { grid.replaceChildren(...skeleton(9)); renew(true); }))); }
    };

    const recs = section('あなたへのおすすめ', h('div', null, fresh, grid, more), {id: 'foryou'});
    const ask = !store.asked() && h('section', {class: 'ask-taste'}, h('h2', null, 'どんな作品が好きですか'), h('p', null, '選ぶとすぐ、おすすめに効きます。記録はこの端末の中だけに残ります。'), genres(() => renew(true)));
    const past = store.history().slice(0, 12), again = past.length > 0 && section('もう一度遊ぶ', shelf(past.map(r => r.card), {label: 'もう一度遊ぶ'}), {link: ['/history', 'すべて']});
    const follow = h('div'), rest = h('div');
    const showFollow = u => {
        follow.replaceChildren();
        if (u) get('/me/feed').then(d => { if (!gone && account.user === u && d.items.length) follow.replaceChildren(section('フォロー中の人の新作', shelf(d.items, {label: 'フォロー中の人の新作', when: true}))); }, () => {});
    };
    get('/featured').then(d => {
        if (gone) return;
        rest.append(...[['Scratch の注目作品', d.featured], ['みんなの好き', d.loved], ['リミックスが広がっている', d.remixed]].filter(([, l]) => l.length).map(([t, l]) => section(t, shelf(l, {label: t}))),
            ...(d.studios.length ? [section('スタジオ', h('div', {class: 'shelf', role: 'group', tabindex: '0', 'aria-label': 'スタジオ'}, d.studios.map(s => h('article', {class: 'card studio'}, h('div', {class: 'thumb'}, h('img', {src: s.thumb, alt: '', loading: 'lazy', width: 170, height: 100})), h('div', {class: 'card-body'}, h('h3', null, h('a', {class: 'cover', href: `/studios/${s.id}`}, s.title)))))))] : []));
    }, () => {});

    if (items.length) { draw(); if (Date.now() - store.recs().at > OLD) renew(false); } else { grid.replaceChildren(...skeleton(9)); renew(true); }
    showFollow(account.user);
    const undo = account.onchange(u => { showFollow(u); renew(!items.length); });
    return {
        title: null, el: h('div', {class: 'page'}, h('h1', {class: 'sr'}, 'tonewarp'), ask, recs, again, follow, rest),
        // 遊んで戻ってきたら、記録が増えた分を反映する
        onreturn: () => renew(false),
        dispose: () => { gone = true; undo(); }
    };
};
