// tonewarp のページと拡張機能の橋渡し。
// ログイン情報はページのスクリプトには見せず、ここから直接 tonewarp のサーバーへ渡す。ページに返すのは名前だけ
const ORIGIN = '__ORIGIN__';

if (location.origin === ORIGIN && window === window.top) {
    document.documentElement.dataset.tonewarpConnect = '1';
    let busy = false;
    addEventListener('message', async e => {
        const d = e.data;
        if (e.source !== window || e.origin !== ORIGIN || d?.source !== 'tonewarp-page' || d.type !== 'connect' || busy) return;
        busy = true;
        let out;
        try {
            const {sessionId} = await chrome.runtime.sendMessage({type: 'read'});
            if (!sessionId) out = {code: 'signedout', message: 'このブラウザーでは Scratch にログインしていません。Scratch でログインしてから、もう一度押してください。'};
            else {
                const res = await fetch(`${ORIGIN}/api/session`, {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json', 'x-tonewarp': '1'}, body: JSON.stringify({sessionId})});
                const data = await res.json();
                out = res.ok ? {user: data.user} : {code: data.error, message: data.message};
            }
        } catch { out = {code: 'broken', message: 'つなげませんでした。ページを読み込み直して、もう一度お試しください。'}; }
        busy = false;
        postMessage({source: 'tonewarp-connect', id: d.id, ...out}, ORIGIN);
    });
}
