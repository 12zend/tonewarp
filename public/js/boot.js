// 描く前に、配色と言語を決める。CSS より先に読み終わるので、違う配色が一瞬見えることはない。
// モジュールではないただのスクリプト。/privacy でも使う
(() => {
    const root = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)');
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const meta = (name, content) => document.querySelector(`meta[name="${name}"]`)?.setAttribute('content', content);

    /** 選んだ配色 (light / dark)。選んでいなければ端末に合わせる */
    const paint = () => {
        const saved = read('tonewarp:theme'), theme = saved === 'light' || saved === 'dark' ? saved : dark.matches ? 'dark' : 'light';
        root.dataset.theme = theme;
        meta('color-scheme', theme); meta('theme-color', theme === 'dark' ? '#111111' : '#ffffff');
    };
    paint();
    dark.addEventListener('change', paint);
    addEventListener('tonewarp:theme', paint);
    addEventListener('storage', e => { if (e.key === 'tonewarp:theme' || e.key === null) paint(); });

    /** 選んだ言語。選んでいなければ、ブラウザーの言語の並びで先に出てくるほう。どちらも無ければ英語 */
    const known = x => (/^(ja|en)\b/i.exec(x || '') || [])[1]?.toLowerCase();
    const asked = location.pathname === '/privacy' && new URLSearchParams(location.search).get('lang');
    root.lang = root.dataset.lang = known(asked) || known(read('tonewarp:lang')) || (navigator.languages || [navigator.language]).map(known).find(Boolean) || 'en';
})();
