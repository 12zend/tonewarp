// Scratch の応答を覚えておく場所。
//   - 新しいうちはそのまま返す
//   - 少し古ければ、古いものをすぐ返して裏で取り直す (stale-while-revalidate)
//   - 取り直しに失敗したら、残っている古いもので持ちこたえる (stale-if-error)
//   - 同じものを同時に頼まれても、Scratch へは1回しか聞かない

export class Cache {
    /** @param {{max?: number, now?: () => number}} [opt] max: 覚えておく文字数の合計 */
    constructor ({max = 32e6, now = Date.now} = {}) {
        this.max = max; this.now = now; this.size = 0;
        /** @type {Map<string, {value: any, at: number, size: number}>} 最後に使った順 */
        this.map = new Map();
        /** @type {Map<string, Promise<any>>} */
        this.loading = new Map();
        /** forget() のたびに進む。取り直し中に消されたものを書き戻さないため */
        this.age = 0;
    }
    /**
     * @param {string} key
     * @param {{fresh: number, stale: number}} ttl ms。fresh を過ぎたら裏で取り直し、fresh + stale を過ぎたら待つ
     * @param {() => Promise<any>} load
     */
    async get (key, {fresh, stale}, load) {
        const hit = this.map.get(key);
        if (!hit) return this.load(key, load);
        this.map.delete(key); this.map.set(key, hit);
        const old = this.now() - hit.at;
        if (old < fresh) return hit.value;
        const next = this.load(key, load);
        if (old < fresh + stale) { next.catch(() => {}); return hit.value; }
        // 見つからない (404) などは、古いもので隠さない
        return next.catch(e => { if (e.status >= 400 && e.status < 500 && e.status !== 429) throw e; return hit.value; });
    }
    load (key, load) {
        let p = this.loading.get(key);
        if (p) return p;
        const age = this.age;
        p = (async () => load())().then(value => { if (age === this.age) this.put(key, value); return value; }).finally(() => { if (this.loading.get(key) === p) this.loading.delete(key); });
        this.loading.set(key, p);
        return p;
    }
    put (key, value) {
        this.drop(key);
        const size = key.length + (typeof value === 'string' ? value.length : JSON.stringify(value)?.length || 0);
        if (size > this.max / 4) return;
        this.map.set(key, {value, at: this.now(), size});
        this.size += size;
        for (const k of this.map.keys()) { if (this.size <= this.max) break; this.drop(k); }
    }
    drop (key) { const e = this.map.get(key); if (e) { this.size -= e.size; this.map.delete(key); } }
    /** prefix で始まるものを忘れる */
    forget (prefix) {
        this.age++;
        for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) this.drop(k);
        for (const k of [...this.loading.keys()]) if (k.startsWith(prefix)) this.loading.delete(k);
    }
}
