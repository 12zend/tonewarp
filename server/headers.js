// 画面のファイルに付ける守りのヘッダー。Node のサーバー、Pages の _headers (tools/make-headers.mjs)、Functions の3か所で同じものを使う
export const securityHeaders = ({hosts, secure}) => {
    const scratch = [...new Set([hosts.images, hosts.site, hosts.assets, hosts.api])], cdn = hosts.images === 'https://cdn2.scratch.mit.edu' ? ['https://*.scratch.mit.edu'] : [];
    return {
        'content-security-policy': [
            "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'",
            // 作品の絵 (SVG) の中には style 属性が普通に出てくる。ブラウザーによっては、画像として読む SVG にもページの決まりが及ぶ
            "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
            `img-src 'self' data: blob: ${[...scratch, ...cdn].join(' ')}`,
            `connect-src 'self' ${hosts.projects} ${hosts.assets}`,
            // ttw で動かせない作品は、Scratch の公式プレイヤーで見せる
            `frame-src 'self' ${hosts.site}`
        ].join('; '),
        'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY', 'cross-origin-opener-policy': 'same-origin',
        'permissions-policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
        ...(secure ? {'strict-transport-security': 'max-age=31536000'} : {})
    };
};
