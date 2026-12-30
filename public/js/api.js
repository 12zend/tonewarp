// tonewarp のサーバーとの通信
export class ApiError extends Error {
    constructor (status, code, message, more = {}) { super(message); Object.assign(this, {status, code}, more); }
}

const call = async (path, signal) => {
    let res;
    try {
        res = await fetch(`/api${path}`, {signal});
    } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw new ApiError(0, 'offline', 'tonewarp につながりません。インターネットの接続を確かめてください。');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || data === null) throw new ApiError(res.status, data?.error || 'broken', data?.message || 'うまく読み込めませんでした。');
    return data;
};

const query = q => { const s = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 0)).toString(); return s ? `?${s}` : ''; };
export const get = (path, q, signal) => call(path + query(q), signal);
