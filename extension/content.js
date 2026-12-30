// tonewarp のページと拡張機能の橋渡し。頼みを background.js に伝え、結果だけをページに返す
const ORIGIN = '__ORIGIN__';

if (location.origin === ORIGIN && window === window.top) {
    // 数字は、ページとのやりとりの版。操作を足したら上げる (scratch.js の SINCE)
    document.documentElement.dataset.tonewarpConnect = '5';
    const say = out => postMessage({source: 'tonewarp-connect', ...out}, ORIGIN);
    /** 確認画面の返事を待っている頼み */
    const waiting = new Map();

    const call = async (id, message) => {
        let out;
        try { out = await chrome.runtime.sendMessage(message); } catch { out = {error: {code: 'broken'}}; }
        if (out.waiting) waiting.set(id, message);
        say({id, ...out});
    };
    addEventListener('message', e => {
        const d = e.data;
        if (e.source !== window || e.origin !== ORIGIN || d?.source !== 'tonewarp-page' || d.type !== 'call') return;
        // 利用者が、今このページを押したり打ったりしたか。ページのスクリプトには偽れない
        return call(d.id, {type: 'call', action: d.action, args: d.args, quiet: d.quiet === true, gesture: navigator.userActivation.isActive});
    });
    // 届くのは、拡張機能の中 (panel.js) からだけ
    chrome.runtime.onMessage.addListener(m => {
        if (m?.type === 'ended') say({ended: true});
        if (m?.type !== 'agreed' && m?.type !== 'declined') return;
        for (const [id, message] of waiting) if (m.type === 'agreed') call(id, message); else say({id, error: {code: 'declined'}});
        waiting.clear();
    });
}
