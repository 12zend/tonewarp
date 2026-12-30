// 言語: 描く前に決まること、文の抜けがないこと
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const top = new URL('../', import.meta.url), read = f => fs.readFileSync(new URL(f, top), 'utf8');
const files = dir => fs.readdirSync(new URL(dir, top), {recursive: true}).filter(f => f.endsWith('.js')).map(f => dir + f);
const JA = /[\u3040-\u30ff\u3400-\u9fff]/;
const words = async () => Promise.all(['ja', 'en'].map(async l => (await import(`../public/js/text/${l}.js`)).default));

test('言語: ブラウザーの並びで先に出てくるほう。選んだものが優先。どちらも無ければ英語', () => {
    const at = ({languages = ['ja'], saved = null, pathname = '/', search = ''}) => {
        const root = {dataset: {}, lang: ''};
        vm.runInNewContext(read('public/js/boot.js'), {
            document: {documentElement: root, querySelector: () => null}, matchMedia: () => ({matches: false, addEventListener () {}}), navigator: {languages}, location: {pathname, search}, URLSearchParams,
            localStorage: {getItem: k => (k === 'tonewarp:lang' ? saved : null)}, addEventListener () {}
        });
        assert.equal(root.dataset.lang, root.lang);
        return root.lang;
    };
    assert.deepEqual([['ja-JP', 'en'], ['en-GB', 'ja'], ['fr', 'ja', 'en'], ['de'], []].map(languages => at({languages})), ['ja', 'en', 'ja', 'en', 'en']);
    assert.deepEqual([at({saved: 'en'}), at({languages: ['en'], saved: 'ja'}), at({saved: 'zz'})], ['en', 'ja', 'ja']);
    // プライバシーポリシーは、選んだ言語と違うほうも見られる
    assert.deepEqual([at({pathname: '/privacy', search: '?lang=en'}), at({search: '?lang=en'})], ['en', 'ja']);
});

const forms = w => (typeof w === 'string' ? [w] : Object.values(w));
const holes = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join();
test('言語: 日本語と英語に同じ鍵があり、入れる値の名前もそろっている', async () => {
    const [ja, en] = await words();
    assert.deepEqual(Object.keys(en).sort(), Object.keys(ja).sort());
    for (const k of Object.keys(ja)) {
        for (const w of [...forms(ja[k]), ...forms(en[k])]) { assert.ok(w.trim(), k); assert.equal(holes(w), holes(forms(ja[k])[0]), k); }
        if (typeof en[k] === 'object') assert.ok(en[k].one && en[k].other, k);
        assert.ok(!forms(en[k]).some(w => JA.test(w)), `英語に日本語が混ざっている: ${k}`);
    }
});

/** 1行ごとに見て、文字列の中身を取り出す。この本では、注釈は行の頭か、空白の後の「//」に書く */
const strings = f => read(f).replace(/\/\*[^]*?\*\//g, '').split('\n').map(l => l.replace(/(^|\s)\/\/ .*$/, '')).flatMap(l => l.match(/'[^']*'|`[^`]*`/g) || []).map(s => s.slice(1, -1));
const code = () => files('public/js/').filter(f => !f.includes('/text/'));
test('言語: コードが使う鍵はすべてあり、使わない鍵は残っていない', async () => {
    const [ja] = await words(), all = new Set(code().flatMap(strings)), text = code().map(read).join('\n');
    // 後ろを組み立てる鍵。前の部分だけがコードに出てくる
    const made = /^(genre|mode|kind|why|api|ext|no|shelf|sort)\./;
    for (const k of Object.keys(ja)) assert.ok(text.includes(`'${k}'`) || made.test(k), `使っていない鍵: ${k}`);
    // 点の入った、文の鍵の形をしたもの
    const first = new Set(Object.keys(ja).filter(k => k.includes('.')).map(k => k.split('.')[0]));
    for (const s of all) if (/^[a-z]+(\.[\w]+)+$/i.test(s) && first.has(s.split('.')[0]) && s !== 'project.json') assert.ok(s in ja, `無い鍵: ${s}`);
    for (const f of code()) for (const [, k] of read(f).matchAll(/\b(?:t|parts)\('([^']+)'/g)) assert.ok(k in ja, `${f}: ${k}`);
});
test('言語: サーバーと拡張機能が返す失敗には、どれにも文がある', async () => {
    const [ja] = await words();
    const server = new Set(files('server/').flatMap(f => [...read(f).matchAll(/new HttpError\(\d+, '(\w+)'/g)].map(m => m[1])));
    // route と method は、画面からは起こらない
    for (const c of ['route', 'method']) server.delete(c);
    assert.ok(server.size > 5); for (const c of server) assert.ok(ja[`api.${c}`], c);
    const bg = read('extension/background.js'), ext = new Set([...bg.matchAll(/new Refused\((?:write \? )?'(\w+)'(?: : '(\w+)')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean));
    // input は画面からは起こらない。rejected は、理由ごとの文がある
    for (const c of ['input', 'rejected']) ext.delete(c);
    assert.ok(ext.size > 9); for (const c of ext) assert.ok(ja[`ext.${c}`], c);
    for (const m of bg.matchAll(/reason: '(\w+)'/g)) assert.ok(ja[`no.${m[1]}`], m[1]);
});
test('言語: 画面に出す文は text/ にだけ書く', () => {
    // 言葉の処理に使うものと、言語の名前と、画面に出ない例外の名前
    const ok = s => ['日本語', 'おすすめ', 'トレンド', '人気', '拡散希望', 'Scratch 3 より前の形式'].includes(s);
    for (const f of code()) for (const s of strings(f)) assert.ok(!JA.test(s) || ok(s), `${f}: ${s.slice(0, 120)}`);
});
