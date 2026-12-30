// 画面の一通りの流れ。偽の Scratch・本物のサーバー・本物の画面コード・本物の ttw (絵と音を除く) をつなげて動かす
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, before, test} from 'node:test';
import {ACCOUNT, MUSIC, OLD, OWN} from '../tools/mock-scratch.mjs';
import {build} from '../tools/build-extension.mjs';
import {install} from './chrome.mjs';
import {boot} from './helper.mjs';
import {browse} from './browser.mjs';

let site, b, Player, store, go, ext;
/** 組み立てた拡張機能を、このページに入れる。ページとのやりとりは本物のコードどうし */
const addExtension = () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tonewarp-page-')), 'dist'), hears = [];
    const message = data => { const e = new MessageEvent('message', {data, origin: location.origin}); Object.defineProperty(e, 'source', {value: globalThis}); return e; };
    build(site.base, dir);
    globalThis.top = globalThis;
    ext = install(dir, site.fake, {site: site.base, agreed: false, cookies: {scratchsessionsid: ACCOUNT.session, scratchcsrftoken: 'csrf1'}, page: {window: globalThis, document, listen: f => hears.push(f), deliver: d => dispatchEvent(message(d))}});
    globalThis.postMessage = d => { for (const f of hears) f({source: globalThis, origin: location.origin, data: structuredClone(d)}); };
};
before(async () => {
    site = await boot(); b = await browse(site);
    ({go} = await import('../public/js/main.js'));
    ({Player} = await import('./fake-player.mjs'));
    ({store} = await import('../public/js/store.js'));
});
after(() => { b.close(); site.close(); });

test('トップ: 記録が無くてもおすすめが出て、ジャンルを選ぶとすぐ変わる', async () => {
    await b.until(() => b.$$('#foryou .card:not(.is-loading)').length >= 11);
    const first = b.$$('#foryou h3').map(x => x.textContent);
    assert.ok(b.$$('#foryou .why').every(x => x.textContent));
    assert.equal(b.$$('#foryou .lead .card').length, 3);
    b.button('ペン').click();
    await b.until(() => b.$$('#foryou .why').some(x => x.textContent.includes('#pen')));
    assert.notDeepEqual(b.$$('#foryou h3').map(x => x.textContent), first);
    await b.until(() => b.$$('h2').some(x => x.textContent === 'Scratch の注目作品'));
});
test('検索: 言葉で探す / 続き / URL を入れると作品が開く', async () => {
    const box = b.$('.search input'), form = b.$('.search');
    box.value = 'music'; form.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => location.pathname === '/search' && b.$$('.card h3').length === 24);
    assert.equal(document.title, '「music」の検索 - tonewarp');
    b.button('もっと見る').click();
    await b.until(() => b.$$('.card h3').length > 24);
    box.value = 'https://scratch.mit.edu/projects/1002/'; form.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => location.pathname === '/projects/1002');
    history.back();
    await b.until(() => location.pathname === '/search' && b.$$('.card h3').length > 24);
});
test('検索: トップの大きな入力欄。#タグ はタグの一覧へ', async () => {
    go('/');
    assert.equal(document.body.dataset.page, 'home');
    b.$('.prompt input').value = '#pen'; b.$('.prompt').dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => location.pathname === '/explore' && b.$$('.lead .card h3').length === 3 && b.$$('.index .card h3').length === 21);
    assert.equal(b.$('h1').textContent, 'ペン');
});
test('検索: 見つからないとき', async () => {
    go('/search?q=zzzz-none');
    await b.until(() => b.text().includes('見つかりませんでした'));
    assert.ok(b.text().includes('ユーザー zzzz-none を開く'));
});
test('作品: 本物の実行環境で動き、入力が届き、離れると止まる', async () => {
    go('/projects/1001');
    const flag = await b.until(() => { const x = b.button('始める'); return x && !x.disabled && x; });
    const p = Player.last;
    assert.deepEqual([...p.files.keys()].length, 3, 'project.json と絵2枚');
    flag.click(); p.step(3);
    const stage = b.$('.stage');
    stage.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true}));
    p.step(5);
    dispatchEvent(new KeyboardEvent('keyup', {key: 'ArrowRight', code: 'ArrowRight'}));
    assert.deepEqual(p.log, [['right arrow', true], ['right arrow', false]]);
    const {readState} = await import('../public/vendor/ttw/web/host.js');
    assert.equal(readState(p.core)[1].x, 30);
    assert.equal(store.history()[0].card.id, 1001);
    assert.ok(b.$('.notes').textContent.includes('使い方') && b.$('.prose a[href^="/explore?tag="]'));
    await b.until(() => b.$$('.next .card:not(.is-loading)').length > 3);
    assert.ok(!b.$$('.next a.cover').some(a => a.pathname === '/projects/1001'));
    go('/');
    assert.equal(p.gone, true);
});
test('作品: 変数の表示', async () => {
    go('/projects/1002');
    (await b.until(() => { const x = b.button('始める'); return x && !x.disabled && x; })).click();
    Player.last.step(10);
    await b.until(() => b.$('.mon .val')?.textContent === '70');
});
test('作品: 古い形式と、一部だけ対応の作品には公式プレイヤーを用意する', async () => {
    go(`/projects/${OLD}`);
    (await b.until(() => b.button('公式プレイヤーで開く'))).click();
    assert.equal(b.$('iframe.official').getAttribute('src'), `${site.fake}/projects/${OLD}/embed`);
    go(`/projects/${MUSIC}`);
    await b.until(() => b.$('.stage-extra')?.textContent.includes('音楽'));
    go('/projects/999999');
    await b.until(() => b.text().includes('見つかりませんでした'));
});
test('作品: 動かせなかったとき、どこで止まったかを言う', async () => {
    b.gpu.on = false;
    go('/projects/1010');
    await b.until(() => b.$('.stage-note')?.textContent.includes('WebGL2 が使えない'));
    assert.ok(b.button('公式プレイヤーで開く'));
    b.gpu.on = true;
    site.mock.state.fail.push({path: '/1013', status: 400, times: 1});
    go('/projects/1013');
    await b.until(() => b.$('.stage-note')?.textContent.includes('作品のデータを取得できませんでした。 (HTTP 400)'));
    const load = Player.load;
    Player.load = async () => { throw new Error('試しの失敗'); };
    go('/projects/1016');
    await b.until(() => b.$('.stage-note')?.textContent.includes('作品を組み立てられませんでした。 (試しの失敗)'));
    Player.load = load;
});
test('コメント: 読む / 絵文字とリンク / 返信を開く', async () => {
    go('/projects/1005');
    await b.until(() => b.$$('.comment').length === 3);
    assert.ok(b.$('.comment-text').textContent.startsWith('最後の面でずっと笑ってました <3'));
    assert.equal(b.$('.comment-text .emoji').getAttribute('src'), `${site.fake}/images/emoji/cat.png`);
    assert.ok(b.$('.comment-text a[href="/users/yukidoke"]'));
    b.button('返信 1 件を見る').click();
    await b.until(() => b.$('.replies .comment')?.textContent.includes('いま次を作っています'));
});
test('コメント: つなぐ → 送る。文字はそのまま文字として出る', async () => {
    const text = b.$('.composer textarea'), form = b.$('.composer');
    text.value = '<img src=x onerror=alert(1)> 最高 😀'; text.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    const dialog = await b.until(() => b.$('dialog'));
    assert.equal(site.mock.state.calls.filter(c => c.path.startsWith('/proxy/comments')).length, 0, 'つなぐ前には送らない');
    assert.ok(dialog.textContent.includes('拡張機能を使う'));
    dialog.close(); addExtension();
    form.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    b.button('Scratch のログインで続ける').click();
    await b.until(() => b.$('dialog .form-error').textContent.includes('確認画面を開きました'));
    assert.equal(ext.sent.length, 0, '同意する前は Scratch に何も聞かない');
    await (await ext.panel('?tab=7')).press('agree');
    await b.until(() => b.$$('.comment').some(c => c.textContent.includes('<img src=x onerror=alert(1)> 最高 😀')));
    assert.ok(!b.$('.comment-text img[src="x"]')); assert.equal(text.value, '');
    assert.equal(site.mock.state.calls.filter(c => c.path === '/proxy/comments/project/1005').length, 1);
    assert.ok(!b.$('dialog') && b.$('.me summary'));
});
test('コメント: 断られたら理由を出し、文は残す / 返信は元のコメントに付く', async () => {
    const text = b.$('.composer textarea'), form = b.$('.composer');
    text.value = 'だめな言葉'; text.dispatchEvent(new Event('input')); form.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => form.querySelector('.form-error').textContent.includes('言い回し'));
    assert.equal(text.value, 'だめな言葉');
    b.$('#comment-60002 .link').click();
    const reply = b.$('#comment-60002 .composer');
    reply.querySelector('textarea').value = 'わかります'; reply.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => b.$('#comment-60002 .replies')?.textContent.includes('わかります'));
    const sent = JSON.parse(site.mock.state.calls.findLast(c => c.path === '/proxy/comments/project/1005').body);
    assert.deepEqual([sent.parent_id, sent.commentee_id > 9000], [60002, true]);
});
test('好き: 付ける・消す・失敗したら戻す', async () => {
    const love = b.$('.m-love'), n = () => love.getAttribute('aria-pressed');
    love.click(); await b.until(() => site.mock.state.loves.has(1005) && n() === 'true');
    assert.equal(store.records().find(r => r.card.id === 1005).love, 1);
    await new Promise(r => setTimeout(r, 20));
    love.click(); await b.until(() => !site.mock.state.loves.has(1005) && n() === 'false');
    await new Promise(r => setTimeout(r, 20));
    site.mock.state.fail.push({path: '/proxy/projects', status: 500, times: 1});
    love.click(); await b.until(() => b.$('#toast').textContent.includes('Scratch につながりません') && n() === 'false');
});
test('利用者: フォロー / スタジオ / さがす', async () => {
    go('/users/yukidoke');
    await b.until(() => b.$('.about')?.textContent.includes('小さなゲーム') && b.$$('.card h3').length > 5);
    b.button('フォロー').click(); await b.until(() => b.button('フォロー中') && site.mock.state.follows.has('yukidoke'));
    go('/studios/501');
    await b.until(() => b.$$('.card h3').length === 24 && b.$('.comments .comment') && b.text().includes('週末ゲームジャム'));
    go('/explore?tag=music&mode=recent');
    await b.until(() => b.$$('.card h3').length === 24);
    assert.equal(b.$('.tabs [aria-current]').textContent, '新しい');
});
test('プロフィールのコメント: 読む / 返信 / 続き / 送る / 返信する / 閉じているとき', async () => {
    go('/users/yukidoke');
    const all = () => b.$$('.comments > .pager > .thread > .comment'), one = await b.until(() => b.$('#comment-80001'));
    assert.equal(all().length, 19, '消されたものは出さない');
    assert.equal(one.querySelector('.comment-text').textContent, 'フォロー ありがとう！ '); assert.equal(one.querySelector('.emoji').getAttribute('src'), `${site.fake}/images/emoji/cat.png`);
    assert.ok(b.$('#comment-80003 .team') && !one.querySelector('.team'));
    b.button('返信 1 件を見る').click();
    await b.until(() => b.$('#comment-80002')); assert.equal(b.$('#comment-80002 .comment-text').textContent, '@yukidoke こちらこそ'); assert.ok(b.$('#comment-80002 .comment-text a[href="/users/yukidoke"]'));
    [...b.$$('.comments .more button')].at(-1).click(); await b.until(() => all().length === 32);
    assert.ok(!b.$('.comments > .pager > .more button'));

    const form = b.$('.comments > .composer'), text = form.querySelector('textarea'), send = v => { text.value = v; text.dispatchEvent(new Event('input')); form.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true})); };
    send('こんにちは <script>x</script>');
    await b.until(() => all()[0].textContent.includes('こんにちは <script>x</script>')); assert.equal(text.value, '');
    b.$('#comment-80003 .link').click();
    const reply = b.$('#comment-80003 .composer'); reply.querySelector('textarea').value = 'わたしも'; reply.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => b.$('#comment-80003 .replies')?.textContent.includes('わたしも'));
    const sent = JSON.parse(site.mock.state.calls.findLast(c => c.path === '/site-api/comments/user/yukidoke/add/').body); assert.equal(sent.parent_id, 80003); assert.ok(sent.commentee_id > 9000);

    go('/users/nori-lab'); await b.until(() => b.text().includes('コメントはまだありません'));
    go('/users/rokuro3d'); await b.until(() => b.$('.comments > .composer'));
    const closed = b.$('.comments > .composer'); closed.querySelector('textarea').value = '届かない文'; closed.dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => closed.querySelector('.form-error').textContent.includes('コメントが閉じられています')); assert.equal(closed.querySelector('textarea').value, '届かない文');
});
test('作品の文: 自分の作品だけに「編集」が出て、直すと Scratch の返した文になり、開き直しても古い文に戻らない', async () => {
    const own = site.mock.state.own; own.description = '';
    go('/projects/1001'); await b.until(() => b.$('.notes .prose')); assert.ok(b.$$('.notes .link').every(x => x.hidden), '人の作品');
    go(`/projects/${OWN}`);
    const [how, notes] = await b.until(() => { const l = b.$$('.notes .link'); return l.length === 2 && l.every(x => !x.hidden) && l; });
    assert.equal(notes.closest('.notes > div').querySelector('.prose').textContent, 'まだ何も書いていません');
    how.click();
    const area = () => b.$('.notes textarea'), type = v => { area().value = v; area().dispatchEvent(new Event('input')); }, submit = () => b.$('.notes form').dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(area); assert.equal(area().value, '矢印キーで動きます。');
    // やめても、書きかけは残る
    type('書きかけ'); b.button('やめる').click(); assert.ok(!area() && b.$('.notes .prose').textContent === '矢印キーで動きます。');
    how.click(); await b.until(area); assert.equal(area().value, '書きかけ'); assert.ok(b.$('.edit-note').textContent.includes('前の書きかけ'));
    // 断られても残る
    type('だめな言葉'); submit(); await b.until(() => b.$('.notes .form-error').textContent.includes('言い回し')); assert.equal(area().value, 'だめな言葉');
    // 書いている間に、よそで直されていた
    own.instructions = 'よそで直した文'; type('わたしの直し #pen'); submit();
    await b.until(() => b.$('.quote')?.textContent === 'よそで直した文'); assert.equal(own.instructions, 'よそで直した文'); assert.equal(area().value, 'わたしの直し #pen');
    // 別のページへ移っても残り、見たうえで保存すると置き換わる
    go('/about'); go(`/projects/${OWN}`);
    (await b.until(() => b.$$('.notes .link').find(x => !x.hidden))).click(); await b.until(area); assert.equal(area().value, 'わたしの直し #pen');
    submit(); await b.until(() => own.instructions === 'わたしの直し #pen' && !area());
    assert.ok(b.$('.notes .prose a[href="/explore?tag=pen"]'));
    assert.deepEqual(site.mock.state.calls.filter(c => c.method === 'PUT' && c.path === `/projects/${OWN}`).map(c => Object.keys(JSON.parse(c.body))), [['instructions'], ['instructions']]);
    // サーバーが覚えている古い文ではなく、直した後に読んだものが出る
    const n = b.seen.length; go('/about'); go(`/projects/${OWN}`);
    await b.until(() => b.$('.notes .prose')?.textContent === 'わたしの直し #pen'); assert.ok(b.seen.slice(n).some(x => x.startsWith(`GET /api/projects/${OWN}?after=`)));
    const fresh = await (await fetch(`/api/projects/${OWN}`)).json(); assert.equal(fresh.instructions, 'わたしの直し #pen', 'ほかの人にも新しい文が出る');
});
test('トップ: 遊んだ後は、続き・フォロー中・好みに合うものが出る。出さないものを選べる', async () => {
    go('/');
    await b.until(() => b.$$('h2').some(x => x.textContent === '最近遊んだ作品') && b.$$('h2').some(x => x.textContent === 'フォロー中の新作'));
    const c = b.$('#foryou .card'), href = c.querySelector('.cover').getAttribute('href');
    c.querySelector('.hide').click();
    assert.ok(!b.$$('#foryou .cover').some(a => a.getAttribute('href') === href));
});
test('履歴: 並ぶ / すべて消す', async () => {
    go('/history');
    assert.ok(b.$$('.card').length >= 2);
    b.button('履歴を消す').click();
    assert.ok(b.text().includes('遊んだ作品はまだありません')); assert.equal(store.records().length, 0);
});
test('接続の確認のページ', async () => {
    go('/check');
    await b.until(() => b.text().includes('Scratch につながっています。'));
    assert.deepEqual(b.$$('.checks strong').map(x => x.textContent), Array(4).fill('OK'));
    site.mock.state.fail.push({path: '/explore/projects', status: 403, times: 1});
    b.button('もう一度調べる').click();
    await b.until(() => b.text().includes('Scratch がこのサーバーからの通信を断っています (403)'));
});
test('知らないページ / このサイトについて / ログアウト', async () => {
    go('/about'); assert.ok(b.text().includes('GPL-3.0'));
    go('/nothing'); assert.ok(b.text().includes('このページはありません'));
    b.button('ログアウト').click(); await b.until(() => b.button('ログイン'));
    assert.equal(store.autoConnect(), false);
});
test('tonewarp のサーバーには、読む通信しか行かない', () => {
    assert.ok(b.seen.length > 20 && ext.sent.length > 5 && b.seen.every(x => x.startsWith('GET ')), b.seen.filter(x => !x.startsWith('GET ')).join());
    // 自分の作品を開くと、「次に遊ぶ」を探すために、ほかの作者と同じように名前が行く
    assert.ok(!b.seen.some(x => (x.includes(ACCOUNT.username) && !x.startsWith(`GET /api/users/${ACCOUNT.username}/projects`)) || x.includes('/api/me')));
});
test('拡張機能: やめるとログアウトする / 古い版は入れ替えを頼む', async () => {
    const {account, openDialog} = await import('../public/js/account.js');
    const done = openDialog(); b.button('Scratch のログインで続ける').click();
    assert.equal(await done, true); assert.equal(account.user.name, ACCOUNT.username); assert.equal(store.autoConnect(), true);
    await (await ext.panel()).press('stop');
    await b.until(() => account.user === null); assert.equal(store.autoConnect(), false);
    document.documentElement.dataset.tonewarpConnect = '1';
    openDialog(); assert.ok(b.$('dialog').textContent.includes('拡張機能を新しくしてください')); b.$('dialog').close();
});
test('配色: 押すたびに明暗が入れ替わり、名前は押した後のことを言う', async () => {
    const root = document.documentElement, paint = () => { root.dataset.theme = localStorage.getItem('tonewarp:theme'); };
    addEventListener('tonewarp:theme', paint); root.dataset.theme = 'light';
    const b1 = await b.until(() => b.button('ダークモードにする')); b1.click();
    assert.equal(localStorage.getItem('tonewarp:theme'), 'dark'); await b.until(() => b1.getAttribute('aria-label') === 'ライトモードにする' && b1.title === 'ライトモードにする');
    b1.click(); assert.equal(localStorage.getItem('tonewarp:theme'), 'light'); await b.until(() => b1.getAttribute('aria-label') === 'ダークモードにする');
});
test('言語: 1回押すと、もう1つの言語が残る', () => {
    assert.equal(b.$('.tongue').getAttribute('lang'), 'en');
    b.button('English').click(); assert.equal(localStorage.getItem('tonewarp:lang'), 'en'); localStorage.removeItem('tonewarp:lang');
});
