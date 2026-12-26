import { useEffect, useState } from 'react';

const BACKOFF_MS = [60_000, 120_000, 180_000];

/** Visible-tab polling with backoff. Hidden tabs do not refetch. */
export function useVisiblePolling(changed: boolean): {
	visible: boolean;
	interval: number | false;
} {
	const [visible, setVisible] = useState(
		() => typeof document === 'undefined' || document.visibilityState !== 'hidden',
	);
	const [step, setStep] = useState(0);

	useEffect(() => {
		const onVisibility = () => {
			const next = document.visibilityState !== 'hidden';
			setVisible(next);
			if (next) {
				setStep(0);
			}
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => document.removeEventListener('visibilitychange', onVisibility);
	}, []);

	useEffect(() => {
		if (changed) {
			setStep(0);
			return;
		}
		setStep((current) => Math.min(current + 1, BACKOFF_MS.length - 1));
	}, [changed]);

	return {
		visible,
		interval: visible ? (BACKOFF_MS[step] ?? 60_000) : false,
	};
}
