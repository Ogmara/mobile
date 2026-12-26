/**
 * The dialogs around an on-chain transaction: ask before, explain after.
 */
import { Linking } from 'react-native';
import i18n from '../i18n/init';
import { getExplorerTxUrl } from '../lib/kleverTx';
import { TxUnknownError } from '../lib/txGuard';
import { showAlert } from './AlertHost';

/** Show what is about to be sent, exactly as it was read, and send it only on "Send". */
export function confirmSend(text: string, onConfirm: () => void): void {
  showAlert(i18n.t('tx_confirm_title'), text, [
    { text: i18n.t('cancel'), style: 'cancel' },
    { text: i18n.t('transfer_send'), onPress: onConfirm },
  ]);
}

/** `failedTitle`, unless it is not known whether the transaction went through. */
export async function showTxError(e: unknown, failedTitle: string): Promise<void> {
  if (e instanceof TxUnknownError) {
    const url = await getExplorerTxUrl(e.txHash);
    showAlert(i18n.t('tx_unknown_title'), e.message, [
      { text: i18n.t('tip_view_tx'), onPress: () => Linking.openURL(url) },
      { text: i18n.t('done'), style: 'cancel' },
    ]);
    return;
  }
  showAlert(failedTitle, e instanceof Error ? e.message.slice(0, 220) : '');
}
