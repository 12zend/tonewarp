// このブラウザーの Scratch のログイン (scratchsessionsid) を読む。渡す相手は、組み立てたときに決めた tonewarp だけ
const ORIGIN = '__ORIGIN__';

chrome.runtime.onMessage.addListener((message, sender, answer) => {
    // 拡張機能自身が ORIGIN の一番上のページに入れたスクリプトからだけ受け付ける
    if (sender.id !== chrome.runtime.id || message?.type !== 'read' || sender.frameId !== 0 || !sender.url || new URL(sender.url).origin !== ORIGIN) return false;
    chrome.cookies.get({url: 'https://scratch.mit.edu/', name: 'scratchsessionsid'}).then(c => answer({sessionId: c?.value || null}), () => answer({sessionId: null}));
    return true;
});
