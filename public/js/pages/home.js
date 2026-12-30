// トップ。検索から始まり、前回のおすすめをまず出して、裏で新しいものを作る
import {account, scratch} from '../account.js';
import {get} from '../api.js';
import {card, compose, index, section, skeleton, thumb, titleOf} from '../cards.js';
import {failed, h, toast} from '../dom.js';
import {recommend} from '../feed.js';
import {t} from '../i18n.js';
import {searchBox} from '../nav.js';
import {store} from '../store.js';

export const GENRES = ['game', 'platformer', 'animation', 'art', 'music', 'pen', '3d', 'simulation', 'puzzle', 'rpg'].map(tag => [tag, t(`genre.${tag}`)]);
/** この時間より古いおすすめは、出しつつ作り直す */
const OLD = 20 * 60e3;
const FIRST = 11, STEP = 12;

/** 好きなジャンルを選ぶ。onchange には選んだ全部が渡る */
export const genres = onchange => {
    const on = new Set(store.interests());
    return h('div', {class: 'chips', role: 'group', 'aria-label': t('home.genres')}, GENRES.map(([tag, name]) => {
        const b = h('button', {class: 'btn chip', 'aria-pressed': String(on.has(tag)), onclick: () => {
            if (on.has(tag)) on.delete(tag); else on.add(tag);
            b.setAttribute('aria-pressed', String(on.has(tag)));
            store.setInterests([...on]); onchange?.([...on]);
        }}, name);
        return b;
    }));
};

export const studioCard = s => h('article', {class: 'card'}, thumb(s.thumb), h('div', {class: 'card-body'}, h('h3', null, h('a', {class: 'cover', href: `/studios/${s.id}`}, titleOf(s))), h('p', {class: 'meta'}, h('span', null, t('studio')), s.projects > 0 && h('span', null, t('projects.n', {n: s.projects})))));

export const home = () => {
    let items = store.recs()?.items || [], shown = FIRST, gone = false, turn = 0;
    const list = h('div', {class: 'pager'}), more = h('div', {class: 'more'}), fresh = h('button', {class: 'btn', hidden: true}, t('home.fresh'));
    const drop = c => {
        store.hide(c);
        items = items.filter(x => x.card.id !== c.id); store.setRecs(items, store.recs()?.at); draw();
        toast(t('hide.done', {title: titleOf(c)}));
    };
    const draw = () => {
        list.replaceChildren(...compose(items.slice(0, shown).map(({card: c, why}, i) => card(c, {why, eager: i < 3, onhide: () => drop(c)}))));
        more.replaceChildren(...(items.length > shown ? [h('button', {class: 'btn', onclick: () => { const n = shown; shown += STEP; draw(); list.querySelectorAll('.cover')[n]?.focus({preventScroll: true}); }}, t('more'))] : []));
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
            fresh.onclick = () => { swap(next); recs.scrollIntoView({block: 'start'}); };
        } catch (e) { if (!gone && me === turn && !items.length) list.replaceChildren(failed(e, () => { list.replaceChildren(...compose(skeleton(7))); renew(true); })); }
    };

    const hero = h('section', {class: 'hero'}, h('h1', {class: 'display'}, t('home.title')), searchBox({class: 'prompt', hint: t('box.hint'), send: true}), genres(() => renew(true)));
    const recs = section(t('home.recs'), h('div', null, list, more), {id: 'foryou', action: fresh});
    const past = store.history().slice(0, 4), again = past.length > 0 && section(t('home.again'), index(past.map(r => r.card)), {more: ['/history', t('history')]});
    const follow = h('div', {class: 'slot'}), rest = h('div', {class: 'slot'});
    const showFollow = u => {
        follow.replaceChildren();
        if (u) scratch.feed().then(d => { if (!gone && account.user === u && d.items.length) follow.replaceChildren(section(t('home.follow'), index(d.items.slice(0, 6), {when: true}))); }, () => {});
    };
    get('/featured').then(d => {
        if (gone) return;
        if (d.featured.length) rest.append(section(t('home.featured'), index(d.featured.slice(0, 8))));
        if (d.studios.length) rest.append(section(t('home.studios'), h('div', {class: 'index'}, d.studios.slice(0, 4).map(studioCard))));
    }, () => {});

    if (items.length) { draw(); if (Date.now() - store.recs().at > OLD) renew(false); } else { list.replaceChildren(...compose(skeleton(7))); renew(true); }
    showFollow(account.user);
    const undo = account.onchange(u => { showFollow(u); renew(!items.length); });
    return {
        title: null, name: 'home', el: h('div', {class: 'page'}, hero, recs, again, follow, rest),
        // 遊んで戻ってきたら、記録が増えた分を反映する
        onreturn: () => renew(false),
        dispose: () => { gone = true; undo(); }
    };
};
