// このブラウザーの Scratch のログイン (scratchsessionsid) を読む。
// 渡す相手は、組み立てたときに決めた tonewarp だけ。渡すのは、panel.html で利用者が同意した後だけ
const ORIGIN = '__ORIGIN__';
/** 同意した内容。渡す相手か、渡すもの・使い道が変わったら、もう一度聞く (panel.js と同じ値) */
const TERMS = `1 ${ORIGIN}`;
const SCRATCH = {origins: ['https://scratch.mit.edu/*']};

const panel = tab => chrome.tabs.create({url: chrome.runtime.getURL(`panel.html${tab === undefined ? '' : `?tab=${tab}`}`)});
const agreed = async () => (await chrome.storage.local.get('agreed')).agreed === TERMS && chrome.permissions.contains(SCRATCH);

const handlers = {
    /** 接続をやめたのに、まだ tonewarp のログアウトが済んでいないか */
    state: async () => ({clear: !!(await chrome.storage.local.get('clear')).clear}),
    cleared: async () => { await chrome.storage.local.remove('clear'); return {}; },
    /** quiet: 利用者が押したのではない、自動の接続。このときは確認画面を開かない */
    read: async ({quiet}, tab) => {
        if (!await agreed()) { if (!quiet) await panel(tab.id); return {consent: true}; }
        const c = await chrome.cookies.get({url: 'https://scratch.mit.edu/', name: 'scratchsessionsid'});
        return {sessionId: c?.value || null};
    }
};

chrome.runtime.onMessage.addListener((message, sender, answer) => {
    // 拡張機能自身が ORIGIN の一番上のページに入れたスクリプトからだけ受け付ける
    if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 || !sender.url || new URL(sender.url).origin !== ORIGIN || !Object.hasOwn(handlers, message?.type)) return false;
    handlers[message.type](message, sender.tab).then(answer, () => answer({failed: true}));
    return true;
});
chrome.action.onClicked.addListener(() => { panel(); });
