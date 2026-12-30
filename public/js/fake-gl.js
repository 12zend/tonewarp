// 見た目を確かめるための、偽の WebGL
const gl = () => new Proxy({canvas: null, texStorage2D: undefined, getUniformIndices: undefined,  FLOAT: 5126, RGBA: 6408, RGB: 6407, ALPHA: 6406, LUMINANCE: 6409, LUMINANCE_ALPHA: 6410, DEPTH_STENCIL: 34041, DEPTH_COMPONENT: 6402, DEPTH_COMPONENT16: 33189, STENCIL_INDEX: 6401, STENCIL_INDEX8: 36168, RGBA4: 32854, RGB5_A1: 32855, RGB565: 36194, TEXTURE_2D: 3553, TEXTURE_CUBE_MAP: 34067, FRAMEBUFFER: 36160, RENDERBUFFER: 36161, COLOR_ATTACHMENT0: 36064, DEPTH_ATTACHMENT: 36096, STENCIL_ATTACHMENT: 36128, DEPTH_STENCIL_ATTACHMENT: 33306, ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963, TRIANGLES: 4, LINEAR: 9729, NEAREST: 9728, CLAMP_TO_EDGE: 33071, TEXTURE_MIN_FILTER: 10241, TEXTURE_MAG_FILTER: 10240, TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243, FRAMEBUFFER_COMPLETE: 36053, checkFramebufferStatus: () => 36053, BYTE: 5120, UNSIGNED_BYTE: 5121, SHORT: 5122, UNSIGNED_SHORT: 5123, INT: 5124, UNSIGNED_INT: 5125}, {get: (o, k) => {
    if (k in o) return o[k];
    if (typeof k === 'symbol') return undefined;
    if (/^[A-Z0-9_]+$/.test(k)) return o[k] = [...k].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7) % 60000 + 1;
    if (/^(get.*Parameter|check|is)/.test(k)) return () => (k === 'getBufferParameter' ? 48 : k === 'getParameter' ? 4096 : k==='getProgramParameter' ? 1 : true);
    if (/InfoLog$/.test(k)) return () => '';
    if (k === 'getContextAttributes') return () => ({});
    if (k === 'getExtension') return () => null;
    if (/^(create|getUniformLocation)/.test(k)) return () => ({});
    if (k === 'getActiveUniform' || k === 'getActiveAttrib') return () => ({name: 'u', type: 0x1406, size: 1});
    return () => undefined;
}});
const real = HTMLCanvasElement.prototype.getContext, made = new WeakMap();
HTMLCanvasElement.prototype.getContext = function (t, ...a) {
    if (!/webgl/.test(t)) return real.call(this, t, ...a);
    if (t === 'webgl2') return null;
    if (!made.has(this)) { const c = gl(); c.canvas = this; made.set(this, c); }
    return made.get(this);
};
