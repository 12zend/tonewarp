// tonewarp のサーバーとの通信
export class ApiError extends Error {
    constructor (status, code, message, more = {}) { super(message); Object.assign(this, {status, code}, more); }
}

const call = async (method, path, body, signal) => {
    let res;
    try {
        res = await fetch(`/api${path}`, {method, signal, credentials: 'same-origin', headers: method === 'GET' ? {} : {'x-tonewarp': '1', ...(body === undefined ? {} : {'content-type': 'application/json'})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw new ApiError(0, 'offline', 'tonewarp につながりません。インターネットの接続を確かめてください。');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || data === null) {
        const e = new ApiError(res.status, data?.error || 'broken', data?.message || 'うまく読み込めませんでした。', {reason: data?.reason});
        if (e.code === 'expired' || e.code === 'login') onsignout();
        throw e;
    }
    return data;
};
let onsignout = () => {};
/** ログインが切れたと分かったとき */
export const whenSignedOut = f => { onsignout = f; };

const query = q => { const s = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 0)).toString(); return s ? `?${s}` : ''; };
export const get = (path, q, signal) => call('GET', path + query(q), undefined, signal);
export const post = (path, body) => call('POST', path, body);
export const del = path => call('DELETE', path);
