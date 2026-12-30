// 拡張機能の画面。何を・どこへ・何のために渡すかを見せて同意をもらい、いつでもやめられるようにする
const TERMS = '1 __ORIGIN__', SCRATCH = {origins: ['https://scratch.mit.edu/*']};
const $ = id => document.getElementById(id), t = key => chrome.i18n.getMessage(key);
const asked = Number(new URLSearchParams(location.search).get('tab')) || null;

document.documentElement.lang = chrome.i18n.getUILanguage().startsWith('ja') ? 'ja' : 'en';
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);

const tell = (tab, type) => chrome.tabs.sendMessage(tab, {type}).then(() => true, () => false);
const show = on => { $('ask').hidden = on; $('on').hidden = !on; };
/** 頼んできた tonewarp のタブに、もう返事をしたか */
let answered = !asked;

const ready = Promise.all([chrome.storage.local.get('agreed'), chrome.permissions.contains(SCRATCH)]).then(([s, ok]) => show(s.agreed === TERMS && ok));

$('agree').addEventListener('click', async () => {
    $('agree').disabled = true; $('status').textContent = '';
    // 許可を求めるのは、押した直後でないといけない。先に何も待たない
    const ok = await chrome.permissions.request(SCRATCH).catch(() => false);
    $('agree').disabled = false;
    if (!ok) { $('status').textContent = t('refused'); return; }
    await chrome.storage.local.set({agreed: TERMS});
    await chrome.storage.local.remove('clear');
    show(true);
    if (answered) { $('status').textContent = t('done'); return; }
    answered = true;
    if (await tell(asked, 'agreed')) { await chrome.tabs.update(asked, {active: true}); window.close(); } else $('status').textContent = t('done');
});
$('decline').addEventListener('click', async () => {
    if (!answered) { answered = true; await tell(asked, 'declined'); await chrome.tabs.update(asked, {active: true}).catch(() => {}); }
    window.close();
});
// 答えずに閉じたときも、待っているページに知らせる
addEventListener('pagehide', () => { if (!answered) { answered = true; tell(asked, 'declined'); } });

$('stop').addEventListener('click', async () => {
    $('stop').disabled = true;
    await chrome.storage.local.set({clear: true});
    await chrome.storage.local.remove('agreed');
    await chrome.permissions.remove(SCRATCH).catch(() => false);
    // どのタブが tonewarp かを知る権限は持っていないので、全部に送る。受け取れるのは tonewarp のページだけ
    await Promise.all((await chrome.tabs.query({})).map(x => tell(x.id, 'clear')));
    $('stop').disabled = false;
    show(false); $('status').textContent = t('stopped');
});
