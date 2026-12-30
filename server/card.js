// リンクを貼ったときの埋め込み (Open Graph と Twitter Card)。読みに来る側はスクリプトを動かさないので、HTML に書いて返す。
// 題名と説明は他の人が書いたもの。必ず esc を通す

/** index.html の中で、入れ替える所。<title> も含む */
const MARK = /<!--card-->[^]*?<!--\/card-->/;
/** 見つからない $ の並びが置き換えの指示と読まれないように、関数で渡す */
export const withCard = (html, card) => html.replace(MARK, () => `<!--card-->${card}<!--/card-->`);

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** 1行にして、長ければ切る。見えない制御文字と、文字の向きを変える文字は落とす */
const line = (s, max) => {
    const l = [...String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim()];
    return l.length > max ? `${l.slice(0, max - 1).join('').trimEnd()}…` : l.join('');
};

const ABOUT = 'Scratch の作品を TurboTurboWarp で動かす、非公式のサイト。An unofficial site that plays Scratch projects with TurboTurboWarp.';
/**
 * @param {{url: string, title?: string, heading?: string, text?: string, image: string, size?: [number, number], wide?: boolean, type?: string}} c
 *   size: 絵の大きさ。人とスタジオの絵は、元の大きさより広がらず、読むまで分からないので書かない
 *   url: このページの場所 / title: タブに出る題名 / heading: 埋め込みの題名 / wide: 絵を大きく出す
 */
const tags = ({url, title, heading, text, image, size, wide = true, type = 'website'}) => {
    const head = line(heading || 'tonewarp', 120), about = line(text, 200) || ABOUT;
    return [
        `<title>${esc(title ? `${line(title, 200)} - tonewarp` : 'tonewarp')}</title>`, `<meta name="description" content="${esc(about)}">`,
        ...Object.entries({'og:site_name': 'tonewarp', 'og:type': type, 'og:url': url, 'og:title': head, 'og:description': about, 'og:image': image, ...(size ? {'og:image:width': size[0], 'og:image:height': size[1]} : {}), 'og:image:alt': head}).map(([k, v]) => `<meta property="${k}" content="${esc(String(v))}">`),
        `<meta name="twitter:card" content="${wide ? 'summary_large_image' : 'summary'}">`
    ].join('\n');
};

const PAGE = /^\/(?:(projects)\/(\d+)(?:\/editor)?|(users|studios)\/([\w-]+))\/?$/;
/** 札に中身が要るページなら、それを読む API の場所 */
export const source = path => { const m = PAGE.exec(path); return m && `/api/${m[1] || m[3]}/${m[2] || m[4]}`; };

/**
 * @param {string} origin このサイトの場所。ドメインが変わっても、届いた URL から決まる
 * @param {object | null} data source() の答え。取れなければ、サイト全体の札にする
 */
export const makeCard = (origin, path, data) => {
    const base = {url: origin + (path.replace(/(.)\/+$/, '$1')), image: `${origin}/card.png`, size: [1200, 630]}, m = PAGE.exec(path), kind = m?.[1] || m?.[3];
    if (!data || !kind) return tags(base);
    if (kind === 'projects') {
        const title = data.title || 'Untitled';
        return tags({...base, title, heading: data.author ? `${line(title, 80)} by ${data.author.name}` : title, text: data.instructions || data.notes, image: data.thumb, size: [480, 360]});
    }
    if (kind === 'users') return tags({...base, title: data.name, heading: data.name, text: data.bio || data.status, type: 'profile', ...(data.photo ? {image: data.photo, size: null, wide: false} : {})});
    return tags({...base, title: data.title || 'Untitled', heading: data.title || 'Untitled', text: data.about, ...(data.cover ? {image: data.cover, size: null} : {})});
};
