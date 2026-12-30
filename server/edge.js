// Cloudflare の Cache API を、実行環境どうしで分け合う覚え書きとして使う。
// 同じ拠点 (データセンター) の中でだけ共有される。入れてよいのは、誰が見てもよい内容だけ

/**
 * @param {{match: Function, put: Function, delete: Function}} cache caches.default
 * @param {string} origin このサイトの場所。ここの下の、実在しない URL を鍵にする
 */
export const edgeStore = (cache, origin) => {
    const url = key => `${origin}/__cache/v1/${encodeURIComponent(key)}`;
    return {
        /** @returns {Promise<{value: string, at: number} | null>} */
        async get (key) {
            try {
                const res = await cache.match(url(key));
                if (!res) return null;
                const at = Number(res.headers.get('x-at')), value = await res.text();
                return Number.isFinite(at) && at > 0 ? {value, at} : null;
            } catch { return null; }
        },
        async put (key, value, at, ms) {
            const age = Math.ceil(ms / 1000);
            if (age < 1) return;
            try { await cache.put(url(key), new Response(value, {headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': `public, max-age=${age}`, 'x-at': String(at)}})); } catch { /* 覚えられなくても動く */ }
        },
        async delete (key) { try { await cache.delete(url(key)); } catch { /* 期限が来れば消える */ } }
    };
};
