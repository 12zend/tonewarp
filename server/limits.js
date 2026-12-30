// 使いすぎの防止。Scratch に迷惑をかけないためと、総当たりのログインを防ぐため

/** 利用者ごとの、水の溜まる桶。burst 回まで続けて使え、every ms ごとに1回分戻る */
export class Limiter {
    constructor ({burst, every, now = Date.now, keep = 10000}) { Object.assign(this, {burst, every, now, keep}); this.map = new Map(); }
    /** @returns {number} 0 なら使ってよい。それ以外は待つべき ms */
    take (key) {
        const t = this.now(), e = this.map.get(key) || {left: this.burst, at: t};
        e.left = Math.min(this.burst, e.left + (t - e.at) / this.every); e.at = t;
        this.map.delete(key); this.map.set(key, e);
        if (this.map.size > this.keep) this.map.delete(this.map.keys().next().value);
        if (e.left < 1) return Math.ceil((1 - e.left) * this.every);
        e.left--;
        return 0;
    }
}

/** 同時に動かす数の上限 */
export class Gate {
    constructor (max) { this.max = max; this.busy = 0; this.wait = []; }
    async run (f) {
        if (this.busy >= this.max) await new Promise(r => this.wait.push(r)); else this.busy++;
        // 待っていた人には、前の人の枠をそのまま渡す
        try { return await f(); } finally { const next = this.wait.shift(); if (next) next(); else this.busy--; }
    }
}
