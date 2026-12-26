import { useEffect } from 'react';

import { useMobileNavStore } from './mobileNavStore';

export function useMobileGestures(): void {
	const back = useMobileNavStore((state) => state.back);
	const go = useMobileNavStore((state) => state.go);

	useEffect(() => {
		let startX = 0;
		let startY = 0;
		let tracking = false;

		const onDown = (event: PointerEvent) => {
			startX = event.clientX;
			startY = event.clientY;
			tracking = startX < 24 || startY > window.innerHeight - 28;
		};
		const onUp = (event: PointerEvent) => {
			if (!tracking) {
				return;
			}
			tracking = false;
			const dx = event.clientX - startX;
			const dy = event.clientY - startY;
			if (startX < 24 && dx > 60 && Math.abs(dy) < 40) {
				back();
				return;
			}
			if (startY > window.innerHeight - 28 && dy < -60 && Math.abs(dx) < 40) {
				go('switcher');
			}
		};

		window.addEventListener('pointerdown', onDown);
		window.addEventListener('pointerup', onUp);
		return () => {
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
		};
	}, [back, go]);
}
