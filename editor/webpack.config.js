// scratch-gui の webpack.config.js を土台に、tonewarp に載せる分だけを組み立てる。
// tools/build-editor.mjs が、scratch-gui の写しの中に置いて使う
const path = require('path');
const webpack = require('webpack');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');

const [base] = require('./webpack.config.js');
const page = (chunk, filename, title) => new HtmlWebpackPlugin({chunks: [chunk], filename, title, root: process.env.ROOT, template: 'src/playground/tonewarp.ejs', minify: false});

module.exports = {
    ...base,
    entry: {editor: './src/playground/tonewarp.jsx', settings: './src/playground/tonewarp-addons.jsx'},
    output: {...base.output, path: path.resolve(__dirname, 'build'), filename: 'js/[name].[contenthash].js', chunkFilename: 'js/[name].[contenthash].js'},
    plugins: [
        // 元の設定から、ブロックの絵の写し・定数だけを引き継ぐ。元のページと static/ は使わない
        ...base.plugins.filter(p => p instanceof webpack.DefinePlugin || (p instanceof CopyWebpackPlugin && JSON.stringify(p.patterns).includes('blocks-media'))),
        new webpack.NormalModuleReplacementPlugin(/[\\/]compiler[\\/]compile$/, path.resolve(__dirname, 'src/compiler/compile.js')),
        new CopyWebpackPlugin({patterns: [{from: 'src/playground/tonewarp.css', to: 'tonewarp.css'}]}),
        page('editor', 'index.html', 'tonewarp'), page('settings', 'addons.html', 'Addons - tonewarp')
    ]
};
