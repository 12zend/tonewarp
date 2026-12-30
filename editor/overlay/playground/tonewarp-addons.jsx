// アドオンの設定。中身は scratch-gui のもの
import React from 'react';
import downloadBlob from '../lib/download-blob.js';
import Settings from '../addons/settings/settings.jsx';
import render from './app-target';

render(<Settings onExportSettings={settings => downloadBlob('tonewarp-addon-settings.json', new Blob([JSON.stringify(settings)]))} />);
