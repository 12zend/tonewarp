// 一時停止と全体の音量。同梱した実行環境 (vendor/ttw) は変えずに、外から効かせる
//
// 一時停止の進め方は、TurboTurboWarp の scratch-gui (GPL-3.0) にあるものを、作品ページの実行環境に合わせて書き直した
//   src/lib/ttw/session.js の setPaused             時計を止め、再開したら止めていた分だけ遅らせる
//   src/addons/addons/debugger/module.js            音の出口は、前の切り替えが済んでから止める・動かす。旗を押したら解ける
//   src/addons/addons/pause/userscript.js           Alt+X でも切り替わる (stage.js)
//   src/addons/addons/vol-slider/module.js          作品の音量とは別に、出口で音量を掛ける。消音は元の音量を覚えておく (stage.js)
// アドオンの元は Scratch Addons (https://scratchaddons.com, GPL-3.0)。作者: Jeffalo、GarboMuffin、samq64、DNin01 ほか

/** @param {import('../vendor/ttw/web/player.js').Player} player */
export const pausable = player => {
    const {pacer} = player, now = pacer.now.bind(pacer);
    /** 止めた時刻。動いている間は null / これまでに止めていた時間の合計 */
    let at = null, lost = 0, sound = Promise.resolve();
    // 「○秒待つ」もタイマーも音の終わりも、作品はこの時計で数える
    pacer.now = () => (at === null ? now() : at) - lost;
    const set = on => {
        if (on === (at !== null)) return;
        if (on) {
            pacer.stop(); at = now();
            // 進んだのにまだ描いていないステップがあるかもしれない
            player.draw();
        } else {
            // 止めている間に端末が眠っていたら、時計のずれを先に直しておく。後で直ると、その分だけ作品の時間が飛ぶ
            pacer.sync();
            lost += now() - at; at = null;
            player.play();
        }
        const {audio} = player;
        if (audio) sound = sound.then(() => (on ? audio.suspend() : audio.resume())).catch(() => {});
    };
    return {
        get on () { return at !== null; }, set,
        /** 旗を押す直前に呼ぶ。待ちもタイマーも始めからになるので、遅らせていた時計を今に戻してよい。同じ時計で数える「2000年からの日数」も、これで合う */
        restart () { set(false); lost = 0; }
    };
};

/** 作品の音をすべて1つの出口に通し、そこで音量を掛ける。返す関数に 0〜100 を渡す */
export const master = player => {
    const {audio} = player;
    if (!audio) return () => {};
    const out = audio.createGain();
    out.connect(audio.destination);
    // 実行環境は、音を鳴らすたびに audio.destination へつなぐ
    Object.defineProperty(audio, 'destination', {value: out, configurable: true});
    return v => { out.gain.value = v / 100; };
};
