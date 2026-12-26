import { useEffect, useRef } from 'react';

import { useMobileNavStore } from './mobileNavStore';

export function useHistoryBack(): void {
	const view = useMobileNavStore((state) => state.view);
	const back = useMobileNavStore((state) => state.back);
	const skip = useRef(false);

	useEffect(() => {
		if (view === 'home') {
			return;
		}
		history.pushState({ xos: view }, '');
	}, [view]);

	useEffect(() => {
		const onPop = () => {
			if (useMobileNavStore.getState().view === 'home') {
				return;
			}
			skip.current = true;
			back();
		};
		window.addEventListener('popstate', onPop);
		return () => window.removeEventListener('popstate', onPop);
	}, [back]);
}
