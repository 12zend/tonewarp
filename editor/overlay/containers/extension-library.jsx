// 拡張機能の一覧。公式の Scratch でも開けるものだけを出す (外から読み込む拡張機能は、Scratch に保存すると開けなくなる)
import PropTypes from 'prop-types';
import React from 'react';
import VM from 'scratch-vm';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import LibraryComponent from '../components/library/library.jsx';
import extensionIcon from '../components/action-menu/icon--sprite.svg';
import content from '../lib/libraries/extensions/index.jsx';
import log from '../lib/log';

const messages = defineMessages({
    extensionTitle: {
        defaultMessage: 'Choose an Extension',
        description: 'Heading for the extension library',
        id: 'gui.extensionLibrary.chooseAnExtension'
    }
});
const library = content
    .filter(e => typeof e === 'object' && !e.incompatibleWithScratch && e.extensionId !== 'custom_extension')
    .map(e => ({rawURL: e.iconURL || extensionIcon, ...e}));

const ExtensionLibrary = ({intl, onCategorySelected, onRequestClose, visible, vm}) => {
    const select = async ({extensionId, disabled}) => {
        if (disabled) return;
        try {
            if (!vm.extensionManager.isExtensionLoaded(extensionId)) await vm.extensionManager.loadExtensionURL(extensionId);
            onCategorySelected(extensionId);
        } catch (e) { log.error(e); }
    };
    return (
        <LibraryComponent
            data={library}
            filterable={false}
            id="extensionLibrary"
            title={intl.formatMessage(messages.extensionTitle)}
            visible={visible}
            onItemSelected={select}
            onRequestClose={onRequestClose}
        />
    );
};
ExtensionLibrary.propTypes = {
    intl: intlShape.isRequired,
    onCategorySelected: PropTypes.func,
    onRequestClose: PropTypes.func,
    visible: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired
};
export default injectIntl(ExtensionLibrary);
