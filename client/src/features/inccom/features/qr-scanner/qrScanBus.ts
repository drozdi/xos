import type { ParsedFiscalQr } from '@inccom/shared/lib/parse-fiscal-qr';

type QrScanHandler = (data: ParsedFiscalQr) => void;

const handlers = new Set<QrScanHandler>();

export function publishQrScan(data: ParsedFiscalQr): void {
	for (const handler of handlers) {
		handler(data);
	}
}

export function subscribeQrScan(handler: QrScanHandler): () => void {
	handlers.add(handler);
	return () => {
		handlers.delete(handler);
	};
}
