// 画面の一通りの流れ。偽の Scratch・本物のサーバー・本物の画面コード・本物の ttw (絵と音を除く) をつなげて動かす
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, before, beforeEach, test} from 'node:test';
import {ACCOUNT, HIDDEN, MUSIC, OLD, OWN} from '../tools/mock-scratch.mjs';
import {build} from '../tools/build-extension.mjs';
import {install} from './chrome.mjs';
import {boot} from './helper.mjs';
import {browse} from './browser.mjs';

let site, b, Player, store, go, ext, account, openDialog;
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
    ({account, openDialog} = await import('../public/js/account.js'));
});
// 人よりずっと速く読むので、サーバーの歯止めは試験ごとに戻す (歯止めそのものは server.test.mjs で見ている)
beforeEach(() => { for (const l of Object.values(site.server.app.limits)) l.map.clear(); });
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
test('作品: 一時停止は、押すたびに絵と名前が入れ替わり、止めている間は何も届かない', async () => {
    go('/projects/1001');
    const flag = await b.until(() => { const x = b.button('始める'); return x && !x.disabled && x; }), p = Player.last;
    const tools = [...b.$('.stage-tools').children], [again, pause, halt] = tools, shape = () => pause.querySelector('svg').getAttribute('class'), alt = () => document.dispatchEvent(new KeyboardEvent('keydown', {key: 'x', code: 'KeyX', altKey: true, bubbles: true, cancelable: true}));
    assert.deepEqual(tools.map(x => x.getAttribute('aria-label') || x.className), ['旗 (最初から始める)', '一時停止 (Alt+X)', '止める', 'volume']);
    assert.equal(pause.disabled, true, '始める前は押せない'); alt(); assert.equal(p.playing, true);
    flag.click(); p.step(3); assert.deepEqual([pause.disabled, shape(), p.playing], [false, 'icon i-pause', true]);
    const key = (type, on = b.$('.stage')) => on.dispatchEvent(new KeyboardEvent(type, {key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true}));
    key('keydown'); p.step(2); p.log.length = 0;
    pause.click();
    assert.deepEqual([shape(), pause.getAttribute('aria-label'), pause.title, p.playing, b.$('.meter').textContent], ['icon i-play', '再開 (Alt+X)', '再開 (Alt+X)', false, '一時停止中']);
    assert.deepEqual(p.log, [['right arrow', false]], '押したままのキーは離す');
    key('keydown'); key('keyup', window); assert.equal(p.log.length, 1, '止めている間のキーは届かない');
    pause.click(); assert.deepEqual([shape(), p.playing, document.activeElement === b.$('.stage')], ['icon i-pause', true, true]);
    key('keydown'); assert.equal(p.log.length, 2, '再開したら届く'); key('keyup', window);
    // 旗と停止を押すと、一時停止は解ける
    for (const x of [again, halt]) { pause.click(); assert.equal(shape(), 'icon i-play'); x.click(); assert.deepEqual([shape(), p.playing, pause.getAttribute('aria-label')], ['icon i-pause', true, '一時停止 (Alt+X)']); }
    alt(); assert.equal(shape(), 'icon i-play'); alt(); assert.equal(shape(), 'icon i-pause');
    await new Promise(r => setTimeout(r)); assert.deepEqual(p.sound.slice(0, 2), ['suspend', 'resume']); assert.equal(p.sound.at(-1), 'resume');
});
test('作品: 一時停止している時間は、遊んだ時間に数えない', async () => {
    go('/projects/1003');
    (await b.until(() => { const x = b.button('始める'); return x && !x.disabled && x; })).click();
    const wait = n => new Promise(r => setTimeout(r, n)), {played} = store, got = []; store.played = (c, s) => got.push(s);
    const secs = () => got.reduce((a, s) => a + s, 0), pause = b.$('.stage-tools').children[1];
    await wait(60); pause.click(); const a = secs(); assert.ok(a >= 0.05); await wait(400); b.button('旗 (最初から始める)').click(); await wait(50); b.button('止める').click();
    assert.ok(secs() - a >= 0.04 && secs() - a < 0.3, `${secs() - a}`); store.played = played;
});
test('作品: 音量は全体に掛かり、次に開いたときも残る。読み上げにも分かる', async () => {
    const ready = () => b.until(() => { const x = b.button('始める'); return x && !x.disabled && x; }), slide = () => b.$('.volume input'), mute = () => b.$('.volume button');
    const move = v => { slide().value = v; for (const t of ['input', 'change']) slide().dispatchEvent(new Event(t, {bubbles: true})); };
    localStorage.removeItem('tonewarp:volume'); go('/projects/1002'); await ready();
    assert.deepEqual([slide().type, slide().value, slide().getAttribute('aria-label'), slide().getAttribute('aria-valuetext'), Player.last.out.gain.value], ['range', '100', '音量', '100%', 1]);
    move(35); assert.deepEqual([Player.last.out.gain.value, slide().getAttribute('aria-valuetext'), localStorage.getItem('tonewarp:volume')], [0.35, '35%', '35']);
    go('/projects/1001'); await ready(); assert.deepEqual([slide().value, Player.last.out.gain.value], ['35', 0.35]);
    mute().click(); assert.deepEqual([slide().value, Player.last.out.gain.value, mute().getAttribute('aria-label'), mute().querySelector('svg').getAttribute('class')], ['0', 0, '音を戻す', 'icon i-mute']);
    mute().click(); assert.deepEqual([slide().value, Player.last.out.gain.value, mute().getAttribute('aria-label')], ['35', 0.35, '音を消す']);
    move(0); mute().click(); assert.equal(slide().value, '35', '下げきっても、元の音量に戻せる');
    for (const bad of ['x', '900', '']) { localStorage.setItem('tonewarp:volume', bad); assert.equal((await import('../public/js/prefs.js')).volume(), 100, bad); }
    localStorage.removeItem('tonewarp:volume');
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
    const love = b.$('.m-love'), n = () => love.getAttribute('aria-pressed'), name = love.getAttribute('aria-label');
    // 絵だけのボタンなので、名前と数は読み上げに出す。旗と停止と並んで、画面の上にある
    assert.match(name, /^好き \d/); assert.ok(love.querySelector('.i-heart') && b.$('.m-fave .i-star') && !love.textContent.includes('好き'));
    assert.deepEqual([...b.$('.player').children].slice(0, 3).map(x => x.className), ['stage-tools', 'acts', 'stage-wrap']); assert.ok(b.$('.stage-tools .i-flag') && b.$('.stage-tools .i-halt'));
    love.click(); await b.until(() => site.mock.state.loves.has(1005) && n() === 'true'); assert.notEqual(love.getAttribute('aria-label'), name);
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
test('利用者: フォロワーとフォロー中が見え、すべて見る、続き、人のページへ進める', async () => {
    const parts = () => b.$$('.section').filter(x => x.querySelector('.people, .notice') && !x.querySelector('.pager')), names = () => b.$$('a.human span:last-child').map(x => x.textContent);
    go('/users/yukidoke');
    await b.until(() => parts().length === 2 && b.$$('.brief a.human').length === 14 && b.$('.person .meta a')?.textContent === 'フォロワー 1095');
    assert.deepEqual(parts().map(x => [x.querySelector('h2').textContent, x.querySelector('.ghost').textContent, x.querySelector('.ghost').getAttribute('href')]), [['フォロワー 1095', 'すべて見る', '/users/yukidoke/followers'], ['フォロー中 4', 'すべて見る', '/users/yukidoke/following']]);
    assert.deepEqual(b.$$('.person .meta a').map(a => a.getAttribute('href')), ['/users/yukidoke/followers', '/users/yukidoke/following']);
    go('/users/yukidoke/followers');
    await b.until(() => names().length === 40 && b.$('.tabs [aria-current]').textContent === 'フォロワー 1095');
    assert.equal(document.title, 'yukidoke のフォロワー - tonewarp'); assert.equal(b.$('h1 a').getAttribute('href'), '/users/yukidoke');
    b.button('もっと見る').click(); await b.until(() => names().length === 80); assert.equal(new Set(names()).size, 80);
    assert.equal(b.$('a.human').getAttribute('href'), `/users/${names()[0]}`); assert.ok(b.$('a.human img').getAttribute('src').includes('/get_image/user/'));
    // 続きが読めなくても、出ている人は残り、やり直せる
    site.mock.state.fail.push({path: '/users/yukidoke/followers', status: 404, times: 1});
    b.button('もっと見る').click(); (await b.until(() => b.button('読み込み直す'))).click(); await b.until(() => names().length === 120);
    go('/users/yukidoke/following'); await b.until(() => names().length === 4 && !b.$('.more button'));
});
test('利用者: つながりが0人のとき、読めないとき、総数が取れないとき、いない人', async () => {
    go('/users/nori-lab'); await b.until(() => b.text().includes('フォロワーはまだいません') && b.text().includes('フォロー中の人はいません'));
    assert.ok(b.$$('.section-head .ghost').every(x => x.hidden));
    go('/users/nori-lab/followers'); await b.until(() => b.text().includes('フォロワーはまだいません'));
    site.mock.state.fail.push({path: '/users/rokuro3d/followers', status: 403, times: 2});
    go('/users/rokuro3d'); const again = await b.until(() => b.button('読み込み直す')); assert.ok(b.$$('.brief a.human').length <= 4);
    await b.until(() => b.$$('.person .meta a').length === 2); assert.equal(b.$('.person .meta a').textContent, 'フォロワー', '数の代わりに0とは出さない');
    site.mock.state.fail.length = 0; again.click(); await b.until(() => b.$$('.brief a.human').length === 8);
    go('/users/nobody-here/followers'); await b.until(() => b.text().includes('見つかりませんでした') && !b.$('.people'));
    assert.equal(b.$$('.notice').length, 1);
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
test('私の作品: ログインしていなければ、ログインを勧める。ログインすると一覧が出て、絞り込める', async () => {
    if (account.user) { b.button('ログアウト').click(); await b.until(() => !account.user); }
    go('/mystuff'); await b.until(() => b.text().includes('ログインすると、自分の作品が出ます'));
    b.$$('main button').find(x => x.textContent === 'ログイン').click(); b.button('Scratch のログインで続ける').click();
    await b.until(() => b.$$('main .card h3').length === 2);
    assert.deepEqual(b.$$('main .card h3 a').map(a => a.getAttribute('href')), [`/mystuff/project#${HIDDEN}`, `/projects/${OWN}`]);
    assert.deepEqual(b.$$('main .card .meta').map(m => m.firstChild.textContent), ['非公開', '共有中']);
    go('/mystuff?shelf=unshared&sort=title'); await b.until(() => b.$$('main .card h3').length === 1 && b.text().includes('ひみつの下書き'));
    assert.ok(site.mock.state.calls.some(c => c.path === '/site-api/projects/notshared/' && c.query.ascsort === 'title'));
    go('/mystuff?shelf=studios'); await b.until(() => b.text().includes('週末ゲームジャム')); assert.equal(b.$('main .card a.cover').getAttribute('href'), '/studios/501');
});
test('非公開の作品: 再生、編集、sb3 の保存ができ、サーバーにも、この端末の履歴にも、何も残らない', async () => {
    go('/mystuff'); await b.until(() => b.$$('main .card h3').length === 2);
    const n = b.seen.length, before = site.mock.state.calls.length, boxes = new Map(), kept = JSON.stringify(localStorage);
    globalThis.caches = {open: async k => { boxes.set(k, 1); throw new Error('使わないはず'); }};
    b.$$('main .card a.cover')[0].click();
    const flag = await b.until(() => { const x = b.button('始める'); return x && !x.disabled && x; });
    assert.equal(location.pathname + location.hash, `/mystuff/project#${HIDDEN}`); assert.equal(b.$('h1').textContent, 'ひみつの下書き #ないしょ');
    flag.click(); Player.last.step(3);
    // 直す
    b.$$('.notes .link').find(x => x.getAttribute('aria-label') === '使い方を編集').click();
    const area = await b.until(() => b.$('.notes textarea')); area.value = 'ひみつの説明'; area.dispatchEvent(new Event('input'));
    b.$('.notes form').dispatchEvent(new Event('submit', {cancelable: true, bubbles: true}));
    await b.until(() => b.$('.notes .prose').textContent === 'ひみつの説明');
    // 保存する
    const made = [], create = URL.createObjectURL, revoke = URL.revokeObjectURL, later = globalThis.setTimeout; let name = null;
    // 1分後の後片付けは待たない
    globalThis.setTimeout = (f, ms, ...a) => { const x = later(f, ms, ...a); if (ms === 60e3) x.unref(); return x; };
    URL.createObjectURL = x => { made.push(x); return 'blob:x'; }; URL.revokeObjectURL = () => {};
    const click = HTMLElement.prototype.click; HTMLElement.prototype.click = function () { if (this.download) name = this.download; else click.call(this); };
    try { b.button('sb3 を保存').click(); await b.until(() => made.length && b.button('sb3 を保存')); } finally { globalThis.setTimeout = later; URL.createObjectURL = create; URL.revokeObjectURL = revoke; HTMLElement.prototype.click = click; }
    assert.equal(name, 'ひみつの下書き #ないしょ.sb3');
    const {unzip} = await import('../public/vendor/ttw/web/sb3.js'), files = await unzip(new Uint8Array(await made[0].arrayBuffer()));
    assert.equal(files.size, 3); assert.ok(JSON.parse(new TextDecoder().decode(files.get('project.json'))).targets.length);
    go('/about'); delete globalThis.caches;
    // 通信: tonewarp のサーバーには1つも聞いていない
    const asked = b.seen.slice(n); assert.ok(asked.length > 0 && !asked.some(x => /^\w+ \/api\//.test(x)), asked.join('\n'));
    assert.ok(!site.mock.state.calls.slice(before).some(c => c.path === `/projects/${HIDDEN}` && !c.headers['x-token']), 'サーバーからの問い合わせが無い');
    assert.equal(JSON.stringify(localStorage), kept); assert.equal(boxes.size, 0);
    assert.ok(!b.heard.some(x => x.includes('ひみつの') || x.includes(`token-${HIDDEN}`)));
    // ほかの人が番号を知っていても、API にも埋め込みにも出ない
    assert.equal((await fetch(`/api/projects/${HIDDEN}`)).status, 404); assert.equal((await fetch(`/api/projects/${HIDDEN}/token`)).status, 404);
    for (const p of [`/projects/${HIDDEN}`, '/mystuff', '/mystuff/project']) { const r = await fetch(p), html = await r.text(); assert.equal(r.status, 200, p); assert.ok(!html.includes('ひみつの') && !html.includes(`_480x360`), p); }
});
test('非公開の作品: 普通の URL で開いても、自分のものなら開ける。ログアウトすると消える', async () => {
    go(`/projects/${HIDDEN}`); await b.until(() => location.hash === `#${HIDDEN}` && b.$('h1')?.textContent.includes('ひみつの下書き'));
    b.button('ログアウト').click(); await b.until(() => !b.text().includes('ひみつ') && b.text().includes('ログインすると'));
    assert.equal(Player.last.gone, true);
    go('/mystuff'); await b.until(() => b.text().includes('ログインすると')); assert.ok(!b.text().includes('ひみつ'));
});
test('自分の共有中の作品: sb3 の保存が出る。人の作品には出ない', async () => {
    const saves = () => b.$$('main button').find(x => x.textContent === 'sb3 を保存');
    go(`/projects/${OWN}`); await b.until(() => saves()); assert.equal(saves().hidden, true, 'ログインしていない');
    const done = openDialog(); b.button('Scratch のログインで続ける').click(); await done; assert.equal(saves().hidden, false);
    go('/projects/1001'); await b.until(() => saves()); assert.equal(saves().hidden, true);
});
test('作品のページのリミックス: 写しは共有していない状態で始まり、エディタへ移る。自分の作品には出ない', async () => {
    const {nav} = await import('../public/js/nav.js'), S = site.mock.state, left = [], n = S.made.length, stay = nav.leave; nav.leave = x => left.push(x);
    const mix = () => b.$$('main button').find(x => x.textContent === 'リミックス' && !x.hidden);
    go('/projects/1003'); await b.until(() => mix() && b.$('h1')); assert.equal(b.$('main a[href="/projects/1003/editor"]').textContent, '中を見る');
    mix().click(); await b.until(() => left.length); nav.leave = stay;
    const x = S.made.at(-1); assert.equal(S.made.length, n + 1); assert.equal(x.remix.parent, 1003); assert.equal(x.history.shared, null); assert.deepEqual(left, [`/projects/editor#${x.id}`]);
    go(`/projects/${OWN}`); await b.until(() => b.$(`main a[href="/projects/${OWN}/editor"]`)); assert.equal(mix(), undefined);
});
test('共有していない作品のページから共有する: 確かめるまで何も送らず、済むと公開のページへ移る', async () => {
    const S = site.mock.state, x = S.made.at(-1), ask = async () => { b.button('共有する').click(); return b.until(() => b.$('dialog[open]')); };
    go(`/mystuff/project#${x.id}`); await b.until(() => b.button('共有する')); assert.ok(b.$(`main a[href="/projects/editor#${x.id}"]`));
    const d = await ask(); assert.ok(d.textContent.includes('だれでも')); d.close(); await b.until(() => !b.$('dialog[open]')); assert.equal(x.history.shared, null);
    await ask(); b.button('だれでも見られるようにする').click(); await b.until(() => location.pathname === `/projects/${x.id}`); assert.ok(x.history.shared);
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
