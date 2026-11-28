import { QrScannerPanel } from '@inccom/features/qr-scanner/ui/QrScannerPanel';
import { publishQrScan } from '@inccom/features/qr-scanner/qrScanBus';

import { useAppContext } from '@/core/context/AppContext';
import { getWindowApi } from '@/core/windowManager/windowApiRegistry';

export default function IncComQrApp() {
	const { windowId } = useAppContext();

	return (
		<div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
			<QrScannerPanel
				onParsed={(data) => {
					publishQrScan(data);
					void getWindowApi(windowId)?.close(true);
				}}
			/>
		</div>
	);
}
