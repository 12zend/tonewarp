// 英語の画面: どのページにも、日本語の文が残っていないこと。作品名やコメントなど、人が書いたものは訳さない
import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {MUSIC, OLD} from '../tools/mock-scratch.mjs';
import {boot} from './helper.mjs';
import {browse} from './browser.mjs';

let site, b, go;
before(async () => { site = await boot(); b = await browse(site, '/', {lang: 'en'}); ({go} = await import('../public/js/main.js')); });
after(() => { b.close(); site.close(); });

const JA = /[\u3040-\u30ff\u3400-\u9fff]+/g;
/** 画面に出ている日本語のうち、Scratch の返事に無いもの */
const left = () => {
    const said = b.heard.join('\n'), out = [];
    const see = s => { for (const x of (s || '').match(JA) || []) if (x !== '日本語' && !said.includes(x)) out.push(x); };
    const walk = n => {
        for (const c of n.childNodes) {
            if (c.nodeType === 3) see(c.data);
            if (c.nodeType !== 1 || c.localName === 'noscript' || c.localName === 'script') continue;
            for (const a of ['aria-label', 'placeholder', 'title', 'alt']) see(c.getAttribute(a));
            walk(c);
        }
    };
    walk(document.body); see(document.title);
    return out;
};
const page = async (path, ready) => { go(path); await b.until(ready); assert.deepEqual(left(), [], path); };

test('英語: すべてのページ', async () => {
    await b.until(() => b.$$('#foryou .card:not(.is-loading)').length >= 11 && b.$$('h2').some(x => x.textContent === 'Featured on Scratch'));
    assert.deepEqual(left(), []); assert.equal(b.$('h1').textContent, 'What will you play?');
    assert.ok(site.mock.state.calls.some(c => c.path === '/explore/projects') && site.mock.state.calls.filter(c => c.query.mode).every(c => c.query.language === 'en'), 'Scratch にも英語で頼む');
    await page('/explore?tag=pen', () => b.$$('.card h3').length === 24);
    assert.deepEqual([document.title, b.$('h1').textContent], ['#pen - tonewarp', 'Pen']);
    await page('/search?q=music', () => b.$$('.card h3').length === 24); assert.equal(document.title, 'Search for “music” - tonewarp');
    await page('/search?q=zzzz-none', () => b.text().includes('Nothing found for'));
    await page('/projects/1001', () => b.button('Start')?.disabled === false && b.$$('.comment').length === 3 && b.$$('.next .card:not(.is-loading)').length > 3);
    assert.match(b.$('.headline .meta').textContent, /Shared .*views/); assert.ok(b.button('Show 1 reply')); assert.equal(b.$('.notes h2').textContent, 'Instructions');
    await page(`/projects/${OLD}`, () => b.button('Open in the official player'));
    b.button('Open in the official player').click(); assert.deepEqual(left(), []);
    await page('/users/yukidoke/followers', () => b.$$('a.human').length === 40 && b.$('.tabs')?.textContent.includes('followers')); await page('/users/nori-lab', () => b.$('#main').textContent.includes('Not following anyone'));
    await page(`/projects/${MUSIC}`, () => b.$('.stage-extra')?.textContent.includes('Some blocks'));
    b.gpu.on = false; await page('/projects/1010', () => b.$('.stage-note')?.textContent.includes('WebGL2')); b.gpu.on = true;
    await page('/projects/999999', () => b.text().includes('It may be unshared or deleted'));
    await page('/users/yukidoke', () => b.$('.about') && b.$$('.card h3').length > 5); assert.match(b.$('.person .meta').textContent, /Joined /);
    await page('/studios/501', () => b.$$('.card h3').length === 24 && b.$('.comments .comment'));
    await page('/history', () => b.text().includes('Kept only on this device'));
    await page('/about', () => b.text().includes('unofficial site')); assert.ok(b.$('.prose-page ol a') && b.$('.prose-page a[href="/privacy"]'));
    await page('/check', () => b.text().includes('Connected to Scratch.'));
    await page('/nothing', () => b.text().includes('There is no page here'));
});
test('英語: ログインの画面と、失敗したときの文', async () => {
    b.button('Log in').click(); assert.ok(b.$('dialog').textContent.includes('tonewarp connect')); assert.deepEqual(left(), []); b.$('dialog').close();
    site.mock.state.fail.push({path: '/users/', status: 403, times: 1});
    go('/users/hakobune7'); await b.until(() => b.text().includes('Scratch wouldn’t show this.'));
});
test('英語: 言語のボタンは、切り替えた先の言語の名前', () => {
    assert.equal(b.button('日本語').getAttribute('lang'), 'ja'); assert.ok(b.button('Switch to dark mode'));
    assert.equal(b.$('.skip').textContent, 'Skip to content');
});
