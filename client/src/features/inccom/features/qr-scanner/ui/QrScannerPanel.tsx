import { parseFiscalQr, type ParsedFiscalQr } from '@inccom/shared/lib/parse-fiscal-qr';
import { Stack, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';

interface DetectedBarcode {
	rawValue: string;
}

interface BarcodeDetectorInstance {
	detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorInstance;

function barcodeDetector(): BarcodeDetectorCtor | null {
	const ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
	return ctor ?? null;
}

function isFiscal(data: ParsedFiscalQr): boolean {
	return Boolean(data.fn || data.fd || data.fp || data.fpd || data.amount);
}

interface QrScannerPanelProps {
	onParsed: (data: ParsedFiscalQr) => void;
}

export function QrScannerPanel({ onParsed }: QrScannerPanelProps) {
	const videoRef = useRef<HTMLVideoElement>(null);
	const onParsedRef = useRef(onParsed);
	const [error, setError] = useState<string | null>(null);
	onParsedRef.current = onParsed;

	useEffect(() => {
		let stopped = false;
		let stream: MediaStream | null = null;
		let timer = 0;

		async function tick(detector: BarcodeDetectorInstance) {
			if (stopped || !videoRef.current) {
				return;
			}
			try {
				const codes = await detector.detect(videoRef.current);
				const raw = codes[0]?.rawValue;
				if (raw) {
					const parsed = parseFiscalQr(raw);
					if (isFiscal(parsed)) {
						onParsedRef.current(parsed);
						return;
					}
				}
			} catch {
				// Кадр ещё не готов.
			}
			timer = window.setTimeout(() => {
				void tick(detector);
			}, 300);
		}

		async function start() {
			const Detector = barcodeDetector();
			if (!Detector || !navigator.mediaDevices?.getUserMedia) {
				setError('Этот браузер не умеет читать QR с камеры');
				return;
			}
			try {
				stream = await navigator.mediaDevices.getUserMedia({
					video: { facingMode: 'environment' },
				});
			} catch {
				setError('Нет доступа к камере');
				return;
			}
			if (stopped) {
				stream.getTracks().forEach((track) => track.stop());
				return;
			}
			const video = videoRef.current;
			if (!video) {
				return;
			}
			video.srcObject = stream;
			await video.play();
			void tick(new Detector({ formats: ['qr_code'] }));
		}

		void start();

		return () => {
			stopped = true;
			window.clearTimeout(timer);
			stream?.getTracks().forEach((track) => track.stop());
		};
	}, []);

	return (
		<Stack gap="sm" p="sm" h="100%">
			<video
				ref={videoRef}
				muted
				playsInline
				style={{ width: '100%', flex: 1, background: '#000', objectFit: 'cover' }}
			/>
			<Text size="sm" c="dimmed">
				Наведите камеру на QR-код чека
			</Text>
			{error ? (
				<Text size="sm" c="red">
					{error}
				</Text>
			) : null}
		</Stack>
	);
}
