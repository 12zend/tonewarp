// デモのアカウント (npm run demo のときだけ読み込む)。拡張機能の代わりに、この画面の中だけで覚える
import {get} from './api.js';

const ME = {id: 9100, username: 'demo_user'}, follows = new Set(['pixelmugi', 'nori-lab']), marks = {love: new Set(), favorite: new Set()};
const put = (set, x, on) => { set[on ? 'add' : 'delete'](x); return {on}; };
const texts = {};
/** 架空の、共有していない作品 (tools/mock-scratch.mjs の HIDDEN) */
const draft = {id: 1202, title: 'Draft', instructions: '', description: '', author: ME, history: {modified: new Date().toISOString()}, stats: {}, remix: {}};
let next = 90001, step = null;
const actions = {
    me: () => ({id: ME.id, name: ME.username}),
    feed: async () => (await get('/explore', {mode: 'recent'})).items.filter(c => follows.has(c.author?.name)).map(c => ({id: c.id, title: c.title, author: {id: c.author.id, username: c.author.name}, instructions: c.tags.map(t => `#${t}`).join(' '), stats: {views: c.views, loves: c.loves}, history: {shared: c.shared}})),
    following: () => [...follows],
    mine: ({project}) => ({love: marks.love.has(project), fave: marks.favorite.has(project)}),
    love: ({project, on}) => put(marks.love, project, on), favorite: ({project, on}) => put(marks.favorite, project, on),
    follow: ({name, on}) => put(follows, name, on),
    stuff: async ({shelf}) => ({items: shelf === 'studios' ? [] : [...(shelf === 'shared' ? [] : [{id: draft.id, title: draft.title, shared: false, modified: draft.history.modified}]), ...(shelf === 'unshared' ? [] : (await get(`/users/${ME.username}/projects`)).items.map(c => ({id: c.id, title: c.title, shared: true, modified: c.modified, views: c.views, loves: c.loves})))], next: null}),
    own: ({project}) => { if (project !== draft.id) throw new Error(); return {project: {...draft, ...texts[project]}, shared: false, token: `token-${project}`}; },
    text: async ({project}) => { if (project === draft.id) return {instructions: '', description: '', ...texts[project]}; const p = await get(`/projects/${project}`), mine = p.author?.name === ME.username; if (!mine) throw new Error(); return {instructions: p.instructions, description: p.notes, ...texts[project]}; },
    describe: ({project, field, text}) => { texts[project] = {...texts[project], [field]: text}; return {text, at: Date.now()}; },
    begin: ({kind, project}) => { step = {kind, id: kind === 'create' || kind === 'copy' || kind === 'remix' ? draft.id : project}; return {ticket: 'demo'}; },
    asset: () => ({}), picture: () => ({}), share: () => ({id: step.id, at: Date.now()}),
    content: ({title}) => ({id: step.id, title, marks: [], checked: true}),
    profileComment: args => actions.comment(args),
    comment: ({content, parent}) => ({id: next++, content: content.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), parent_id: parent, datetime_created: new Date().toISOString(), author: ME})
};
export const answer = async (action, args) => actions[action](args);
