// Scratch の応答を覚えておく場所。
//   - 新しいうちはそのまま返す
//   - 少し古ければ、古いものをすぐ返して裏で取り直す (stale-while-revalidate)
//   - 取り直しに失敗したら、残っている古いもので持ちこたえる (stale-if-error)
//   - 同じものを同時に頼まれても、Scratch へは1回しか聞かない
//
// Cloudflare では、別のリクエストが始めた通信を待つことができない。そこで、待ち合わせ (loading) は Cache ごとに持ち、
// リクエストをまたいで使い回すのは、ただのデータ (memory) だけにする

export const createCacheMemory = () => ({
    /** @type {Map<string, {value: any, at: number, size: number}>} 最後に使った順 */
    map: new Map(),
    size: 0
});

export class Cache {
    /**
     * @param {{max?: number, now?: () => number, memory?: ReturnType<typeof createCacheMemory>, shared?: object | null, later?: (p: Promise<any>) => void}} [opt]
     *   max: 覚えておく文字数の合計 / shared: ほかの実行環境とも分け合う場所 (server/edge.js) / later: 応答を返した後も続ける仕事を預ける
     */
    constructor ({max = 32e6, now = Date.now, memory = createCacheMemory(), shared = null, later = () => {}} = {}) {
        Object.assign(this, {max, now, memory, shared, later});
        /** @type {Map<string, Promise<any>>} */
        this.loading = new Map();
    }
    get map () { return this.memory.map; }
    get size () { return this.memory.size; }
    /**
     * @param {string} key
     * @param {{fresh: number, stale: number}} ttl ms。fresh を過ぎたら裏で取り直し、fresh + stale を過ぎたら待つ
     * @param {() => Promise<any>} load
     * @param {{share?: boolean, since?: number}} [opt] share: 誰が見てもよい内容 (文字列) だけ true にする / since: この時刻より前に読んだものは使わない
     */
    async get (key, ttl, load, {share = false, since = 0} = {}) {
        const {fresh, stale} = ttl, keep = share && this.shared ? fresh + stale : 0;
        let hit = this.map.get(key);
        if (hit && hit.at < since) {
            const old = hit;
            hit = keep ? await this.shared.get(key) : null;
            if (hit?.at >= since) { this.put(key, hit.value, hit.at); return hit.value; }
            return this.load(key, load, keep).catch(e => { if (e.status >= 400 && e.status < 500 && e.status !== 429) throw e; return old.value; });
        }
        if (hit) { this.map.delete(key); this.map.set(key, hit); } else if (keep) {
            hit = await this.shared.get(key);
            if (hit?.at < since) hit = null;
            if (hit) this.put(key, hit.value, hit.at);
        }
        if (!hit) return this.load(key, load, keep);
        const old = this.now() - hit.at;
        if (old < fresh) return hit.value;
        const next = this.load(key, load, keep);
        if (old < fresh + stale) { this.later(next.catch(() => {})); return hit.value; }
        // 見つからない (404) などは、古いもので隠さない
        return next.catch(e => { if (e.status >= 400 && e.status < 500 && e.status !== 429) throw e; return hit.value; });
    }
    load (key, load, keep = 0) {
        let p = this.loading.get(key);
        if (p) return p;
        p = (async () => load())().then(value => {
            this.put(key, value);
            if (keep) this.later(this.shared.put(key, value, this.now(), keep));
            return value;
        }).finally(() => { this.loading.delete(key); });
        this.loading.set(key, p);
        return p;
    }
    put (key, value, at = this.now()) {
        this.lose(key);
        const size = key.length + (typeof value === 'string' ? value.length : JSON.stringify(value)?.length || 0);
        if (size > this.max / 4) return;
        this.map.set(key, {value, at, size});
        this.memory.size += size;
        for (const k of this.map.keys()) { if (this.size <= this.max) break; this.lose(k); }
    }
    lose (key) { const e = this.map.get(key); if (e) { this.memory.size -= e.size; this.map.delete(key); } }
}
