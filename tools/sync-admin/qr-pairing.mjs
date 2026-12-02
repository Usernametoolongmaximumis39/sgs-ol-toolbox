import qrcode from 'qrcode-generator';
import { syncQrCode } from '../../src/shared/sync-qr-code.js';

export function pairingQrImage(data) {
  const qr = qrcode(0, 'M');
  qr.addData(syncQrCode(data));
  qr.make();
  return qr.createDataURL(4, 16);
}
