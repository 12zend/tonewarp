/** 利用者に見せてよいエラー。画面は code を見て、選んだ言語の文 (public/js/text) を出す。message は、API を直接見た人のため */
export class HttpError extends Error {
    /**
     * @param {number} status
     * @param {string} code 画面側の文の名前。足したら text/ja.js と text/en.js の api.＜code＞ も足す
     * @param {string} message
     * @param {object} [more] 応答に足す値
     */
    constructor (status, code, message, more = {}) {
        super(message);
        this.status = status; this.code = code; this.more = more;
    }
}
