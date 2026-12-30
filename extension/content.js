// tonewarp のページと拡張機能の橋渡し。
// ログイン情報はページのスクリプトには見せず、ここから直接 tonewarp のサーバーへ渡す。ページに返すのは名前だけ
const ORIGIN = '__ORIGIN__';

if (location.origin === ORIGIN && window === window.top) {
    document.documentElement.dataset.tonewarpConnect = '1';
    const say = out => postMessage({source: 'tonewarp-connect', ...out}, ORIGIN);
    const post = (path, body) => fetch(`${ORIGIN}/api/${path}`, {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json', 'x-tonewarp': '1'}, body: JSON.stringify(body)});
    let busy = false;
    /** 確認画面の返事を待っている頼みの番号 */
    let waiting = null;

    const connect = async (id, quiet) => {
        if (busy) return;
        busy = true;
        let out;
        try {
            const got = await chrome.runtime.sendMessage({type: 'read', quiet});
            if (got.failed) throw new Error('読めない');
            if (got.consent && quiet) out = {code: 'consent', message: '拡張機能での確認がまだです。'};
            else if (got.consent) { waiting = id; out = {waiting: true}; }
            else if (!got.sessionId) out = {code: 'signedout', message: 'このブラウザーでは Scratch にログインしていません。Scratch でログインしてから、もう一度押してください。'};
            else {
                const res = await post('session', {sessionId: got.sessionId}), data = await res.json();
                out = res.ok ? {user: data.user} : {code: data.error, message: data.message};
            }
        } catch { out = {code: 'broken', message: 'つなげませんでした。ページを読み込み直して、もう一度お試しください。'}; }
        busy = false;
        say({id, ...out});
    };
    /** 接続をやめたら、tonewarp の Cookie に残っているログインも消す。だめなら次に開いたときにやり直す */
    const clear = async () => {
        try { if ((await post('logout', {})).ok) { await chrome.runtime.sendMessage({type: 'cleared'}); say({cleared: true}); } } catch { /* 印は残っている */ }
    };

    addEventListener('message', e => {
        const d = e.data;
        if (e.source === window && e.origin === ORIGIN && d?.source === 'tonewarp-page' && d.type === 'connect') return connect(d.id, d.quiet === true);
    });
    // 届くのは、拡張機能の中 (panel.js) からだけ
    chrome.runtime.onMessage.addListener(m => {
        if (m?.type === 'clear') clear();
        if (waiting === null || (m?.type !== 'agreed' && m?.type !== 'declined')) return;
        const id = waiting;
        waiting = null;
        if (m.type === 'agreed') connect(id, false); else say({id, code: 'declined', message: 'ログイン情報は渡していません。'});
    });
    chrome.runtime.sendMessage({type: 'state'}).then(s => { if (s?.clear) return clear(); }, () => {});
}
