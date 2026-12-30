// 言語は tonewarp に合わせる。<html lang> は /js/boot.js が先に決めている
export const LANGUAGE_KEY = 'tw:language';
export const detectLocale = supported => (supported.includes(document.documentElement.lang) ? document.documentElement.lang : 'en');
