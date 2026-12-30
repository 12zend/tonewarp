// 動かせるブラウザーか。文字列からプログラムを作る機能 (new Function) は、CSP で止めているので問わない
import Renderer from 'scratch-render';

let known = null;
export const isRendererSupported = () => { if (known === null) known = Renderer.isSupported(); return known; };
export const isNewFunctionSupported = () => true;
export const findIncompatibleUserscripts = () => [];
export const isBrowserSupported = isRendererSupported;
