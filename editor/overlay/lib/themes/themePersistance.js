// 明暗は tonewarp に合わせる。<html data-theme> は /js/boot.js が付け、切り替えにもついていく。エディタの側では覚えない
import {ACCENT_RED, BLOCKS_THREE, GUI_DARK, GUI_LIGHT, GUI_MAP, Theme} from '.';
import {dark, light} from './tone';

Object.assign(GUI_MAP[GUI_LIGHT].guiColors, light);
Object.assign(GUI_MAP[GUI_DARK].guiColors, dark);

const root = document.documentElement;
/** @returns {Theme} detected theme */
const detectTheme = () => new Theme(ACCENT_RED, root.dataset.theme === 'dark' ? GUI_DARK : GUI_LIGHT, BLOCKS_THREE);
/**
 * @param {function} onChange callback
 * @returns {function} 見るのをやめる
 */
const onSystemPreferenceChange = onChange => {
    const watch = new MutationObserver(onChange);
    watch.observe(root, {attributeFilter: ['data-theme']});
    return () => watch.disconnect();
};
const persistTheme = () => {};

export {onSystemPreferenceChange, detectTheme, persistTheme};
