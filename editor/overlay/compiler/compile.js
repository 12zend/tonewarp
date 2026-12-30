// scratch-vm の、文字列からプログラムを作る仕組みは使わない。作品は ttw (WebAssembly) が動かし、ttw で動かせないものは scratch-vm の普通の実行に任せる
module.exports = () => { throw new Error('off'); };
