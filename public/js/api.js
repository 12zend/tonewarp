// tonewarp のサーバーとの通信
import {has, lang, t} from './i18n.js';

export class ApiError extends Error {
    constructor (status, code, message, more = {}) { super(message); Object.assign(this, {status, code}, more); }
}

const call = async (path, signal) => {
    let res;
    try {
        res = await fetch(`/api${path}`, {signal});
    } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw new ApiError(0, 'offline', t('api.offline'));
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || data === null) throw new ApiError(res.status, data?.error || 'broken', t(has(`api.${data?.error}`) ? `api.${data.error}` : 'api.broken'));
    return data;
};

const query = q => { const s = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 0)).toString(); return s ? `?${s}` : ''; };
/** 検索と一覧は、画面の言語に合わせてもらう。付けなければ日本語 */
export const get = (path, q, signal) => call(path + query(lang === 'en' && /^\/(search|explore)$/.test(path) ? {...q, lang} : q), signal);
