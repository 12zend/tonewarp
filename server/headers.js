// 画面のファイルに付ける守りのヘッダー。Node のサーバー、Pages の _headers (tools/make-headers.mjs)、Functions の3か所で同じものを使う
/**
 * @param {'page' | 'host' | 'editor'} [kind] host: エディタの枠を置くページ。カメラとマイク (ビデオモーションセンサーと録音) を枠に貸す / editor: 枠の中のエディタ (public/vendor/editor)
 */
export const securityHeaders = ({hosts, secure}, kind = 'page') => {
    const scratch = [...new Set([hosts.images, hosts.site, hosts.assets, hosts.api])], cdn = hosts.images === 'https://cdn2.scratch.mit.edu' ? ['https://*.scratch.mit.edu'] : [];
    const devices = kind === 'page' ? 'camera=(), microphone=()' : 'camera=(self), microphone=(self)';
    return {
        'content-security-policy': kind === 'editor' ? [
            // 文字列からプログラムを作ること (unsafe-eval) と、外のスクリプトは許さない。TurboWarp の外部の拡張機能は、だから動かない
            "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'", "object-src 'none'",
            "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "media-src 'self' data: blob:", `img-src 'self' data: blob: ${[...scratch, ...cdn].join(' ')}`,
            // 素材と、素材の一覧の見本は Scratch から。翻訳と音声合成のブロックは、scratch-vm が TurboWarp の中継を使う
            `connect-src 'self' data: blob: ${[...new Set([hosts.projects, hosts.assets])].join(' ')} ${cdn.length ? 'https://cdn.assets.scratch.mit.edu ' : ''}https://trampoline.turbowarp.org`
        ].join('; ') : [
            "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'",
            // 作品の絵 (SVG) の中には style 属性が普通に出てくる。ブラウザーによっては、画像として読む SVG にもページの決まりが及ぶ
            "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
            `img-src 'self' data: blob: ${[...scratch, ...cdn].join(' ')}`,
            `connect-src 'self' ${hosts.projects} ${hosts.assets}`,
            // ttw で動かせない作品は、Scratch の公式プレイヤーで見せる
            `frame-src 'self' ${hosts.site}`
        ].join('; '),
        'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': kind === 'editor' ? 'SAMEORIGIN' : 'DENY', 'cross-origin-opener-policy': 'same-origin',
        'permissions-policy': `${devices}, geolocation=(), payment=(), usb=()`,
        ...(secure ? {'strict-transport-security': 'max-age=31536000'} : {})
    };
};
