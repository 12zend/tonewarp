// おすすめの候補集め。Service Worker・ブラウザー・サーバーの3か所のキャッシュに乗るので、Scratch へ届く通信は少ない
import {scratch} from './account.js';
import {get} from './api.js';
import {makeProfile, rank, related, seeds} from './recommend.js';
import {store} from './store.js';

/** 並べて頼み、取れたものだけを使う。1つも取れなければ最初の失敗を投げる */
const gather = async jobs => {
    const got = await Promise.allSettled(jobs.map(async ([from, path, q]) => {
        const d = await (typeof path === 'function' ? path() : get(path, q));
        return (d.items || [...d.featured, ...d.loved.slice(0, 8)]).map(card => ({card, from}));
    }));
    const found = got.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
    if (!found.length) throw got.find(r => r.status === 'rejected')?.reason || new Error('候補がありません');
    return found;
};
const profileOf = following => makeProfile({records: store.records(), interests: store.interests(), following});

/** @param {{user: object | null}} opt */
export const recommend = async ({user = null} = {}) => {
    const following = user ? await scratch.following().catch(() => []) : [];
    const p = profileOf(following), {tags, authors} = seeds(p), turn = Math.floor(Date.now() / 864e5) % 4;
    const items = rank(await gather([
        ['trending', '/explore', {mode: 'trending'}], ['featured', '/featured'], ['popular', '/explore', {mode: 'popular', offset: turn * 24}],
        ...tags.slice(0, 4).map((tag, i) => ['tag', '/search', {q: tag, mode: i % 2 ? 'popular' : 'trending'}]),
        ...authors.map(name => ['author', `/users/${name}/projects`]),
        ...(user ? [['follow', scratch.feed]] : [])
    ]), p);
    store.setRecs(items);
    return items;
};

export const nextTo = async card => {
    const tags = card.tags.slice(0, 2), root = card.remixOf || card.id;
    return related(card, await gather([
        ...tags.map(q => ['tag', '/search', {q, mode: 'popular'}]), ...(tags.length ? [] : [['trending', '/explore', {mode: 'trending'}]]),
        ...(card.author ? [['author', `/users/${card.author.name}/projects`]] : []), ['remix', `/projects/${root}/remixes`]
    ]), profileOf([]));
};
