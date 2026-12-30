/** 利用者に見せてよいエラー。message は画面にそのまま出る */
export class HttpError extends Error {
    /**
     * @param {number} status
     * @param {string} code 画面側が分岐に使う名前
     * @param {string} message
     * @param {object} [more] 応答に足す値
     */
    constructor (status, code, message, more = {}) {
        super(message);
        this.status = status; this.code = code; this.more = more;
    }
}
