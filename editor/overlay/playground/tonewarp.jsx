/**
 * tonewarp に載せるエディタの入口。scratch-gui の src/playground/ に置いて組み立てる。
 *
 * このページは、tonewarp の /projects/editor の中の枠 (iframe) で開く。作品をどこから読み、どこへ送るかは
 * 外側のページ (public/js/editor.js) が決める。ここは、外側に渡す下の api を用意するだけで、
 * Scratch のアカウントには触らない。
 *
 * tonewarp: https://github.com/12zend/tonewarp (GPL-3.0-only)
 */
import './import-first';

import React from 'react';
import {compose} from 'redux';

import AppStateHOC from '../lib/app-state-hoc.jsx';
import ErrorBoundary from '../containers/error-boundary.jsx';
import ErrorBoundaryHOC from '../lib/error-boundary-hoc.jsx';
import GUI from '../containers/gui.jsx';
import dataURItoBlob from '../lib/data-uri-to-blob';
import RestorePointAPI from '../lib/tw-restore-point-api';
import storage from '../lib/storage';
import {isRendererSupported} from '../lib/tw-environment-support-prober';
import {closeLoadingProject, openLoadingProject} from '../reducers/modals';
import {setProjectUnchanged} from '../reducers/project-changed';
import {LoadingState, getIsError, getIsShowingProject, onLoadedProject, requestProjectUpload} from '../reducers/project-state';
import {setProjectTitle} from '../reducers/project-title';
import runAddons from '../addons/entry';
import render from './app-target';

/** 外側のページ。同じサイトのページでなければ、何も渡さない */
const outside = (() => {
    try { return window.parent !== window && window.parent.location.origin === location.origin ? window.parent : null; } catch (e) { return null; }
})();

const answer = detail => outside.dispatchEvent(new outside.CustomEvent('tonewarp:editor', {detail}));

// 描画に要る WebGL が使えない環境では、組み立てずに外側に知らせる
if (outside && !isRendererSupported()) answer({error: Object.assign(new Error('WebGL'), {code: 'gpu'})});
else if (outside) {
    let hosts = {};
    try { hosts = JSON.parse(outside.document.getElementById('config').textContent); } catch (e) { /* 既定の場所を使う */ }

    /** 共有していない作品の素材は、ブラウザーにも Service Worker にも覚えさせない */
    let secret = false;
    const assetUrl = storage.getAssetGetConfig.bind(storage);
    storage.getAssetGetConfig = asset => ({url: assetUrl(asset), credentials: 'omit', ...(secret ? {cache: 'no-store'} : {})});

    // 組み立ての途中で止まったら、外側にも知らせる
    const caught = ErrorBoundary.prototype.componentDidCatch;
    ErrorBoundary.prototype.componentDidCatch = function (error, info) { answer({error}); caught.call(this, error, info); };

    const Editor = compose(AppStateHOC, ErrorBoundaryHOC('tonewarp'))(props => <GUI {...props} />);
    runAddons();
    render((
        <Editor
            projectId="0"
            basePath={process.env.ROOT}
            {...(hosts.assets ? {assetHost: hosts.assets} : {})}
            {...(hosts.projects ? {projectHost: hosts.projects} : {})}
            backpackHost="_local_"
            backpackVisible
            canEditTitle
            canManageFiles
            onClickAddonSettings={id => window.open(`${process.env.ROOT}addons${typeof id === 'string' ? `#${id}` : ''}`)}
        />
    ));

    const store = window.ReduxStore, gui = () => store.getState().scratchGui, vm = gui().vm;
    // 動かすのは ttw と、scratch-vm の普通の実行だけ。文字列からプログラムを作る方式は使わない (CSP で止めてある)
    vm.runtime.emitCompileError = () => {};

    /** 開いた直後の中身。上書き保存の前に、このブラウザーに残すためのもの */
    let first = null;
    let busy = true;
    const heard = new Set();
    const tell = (type, more) => { for (const f of [...heard]) f({type, ...more}); };
    const settled = () => { const {loadingState, error} = gui().projectState; if (getIsError(loadingState)) throw error || new Error('gui'); return getIsShowingProject(loadingState); };
    const until = f => new Promise((ok, ng) => {
        const look = () => { try { if (!f()) return false; ok(); } catch (e) { ng(e); } return true; };
        if (look()) return;
        const stop = store.subscribe(() => { if (look()) stop(); });
    });

    // 開いた後にブロックを並べ直すだけでも、scratch-gui は「変わった」と言う。利用者が枠の中に触るまでは、変わったことにしない
    let touched = false;
    for (const type of ['pointerdown', 'keydown', 'drop']) addEventListener(type, () => { touched = true; }, true);

    let last = {title: null, changed: null, state: null};
    store.subscribe(() => {
        if (!touched && gui().projectChanged) { store.dispatch(setProjectUnchanged()); return; }
        const {projectTitle: title, projectChanged: changed, projectState: {loadingState: state}} = gui(), old = last;
        last = {title, changed, state};
        if (!busy && state !== old.state) {
            // 「新規」と、パソコンのファイルや復元ポイントを開いたとき。外側は、どの作品を直しているかを考え直す
            if (state === LoadingState.FETCHING_NEW_DEFAULT) tell('new');
            else if (state === LoadingState.LOADING_VM_FILE_UPLOAD) tell('swap');
        }
        if (title !== old.title || changed !== old.changed) tell('change', {title, changed});
    });

    const api = {
        /** @param {(e: {type: 'change' | 'new' | 'swap', title?: string, changed?: boolean}) => void} f */
        listen: f => { heard.add(f); },
        get title () { return gui().projectTitle; },
        get changed () { return gui().projectChanged; },
        setTitle: title => { store.dispatch(setProjectTitle(title)); },
        /** 作品を開く。素材は、エディタが Scratch の配信サーバーから取る */
        load: async (data, {title, secret: hide = false}) => {
            busy = true; secret = hide;
            try {
                await until(settled);
                store.dispatch(requestProjectUpload(gui().projectState.loadingState));
                store.dispatch(openLoadingProject());
                let ok = false;
                try {
                    vm.quit();
                    // 外側のページで作った ArrayBuffer は、枠の中の instanceof では ArrayBuffer と見なされない。枠の中で写し直す
                    await vm.loadProject(new Uint8Array(data).slice().buffer);
                    store.dispatch(setProjectTitle(title));
                    try { vm.renderer.draw(); } catch (e) { console.error(e); } // 描けなくても、中身は読める
                    first = vm.saveProjectSb3DontZip();
                    ok = true;
                } finally {
                    store.dispatch(onLoadedProject(gui().projectState.loadingState, false, ok));
                    store.dispatch(closeLoadingProject());
                }
                // 描画の準備が、読み込みの後に「変わった」と知らせることがある
                await new Promise(r => setTimeout(r));
                store.dispatch(setProjectUnchanged());
                touched = false;
            } finally { busy = false; }
        },
        /** 今の中身。files: ファイル名 → 中身 (project.json は入れない) */
        read: () => {
            const {'project.json': json, ...files} = vm.saveProjectSb3DontZip();
            return {json: new TextDecoder().decode(json), files};
        },
        /** Scratch に送り終えた。送っている間に直していたら、直したままにする */
        saved: json => { if (vm.toJSON() === json) store.dispatch(setProjectUnchanged()); },
        /** 開いたときの中身を、復元ポイントとして残す */
        backup: async title => {
            if (!first) return;
            await RestorePointAPI.createRestorePoint({saveProjectSb3DontZip: () => first, renderer: vm.renderer, runtime: vm.runtime}, title, RestorePointAPI.TYPE_MANUAL);
            first = null;
        },
        /** @returns {Promise<Blob>} 舞台の絵 (PNG) */
        picture: () => new Promise((ok, ng) => {
            const timer = setTimeout(ng, 5000, new Error('picture'));
            vm.postIOData('video', {forceTransparentPreview: true});
            vm.renderer.requestSnapshot(uri => { clearTimeout(timer); vm.postIOData('video', {forceTransparentPreview: false}); ok(dataURItoBlob(uri)); });
            vm.renderer.draw();
        })
    };
    until(settled).then(() => { busy = false; answer({api}); }, error => answer({error}));
}
