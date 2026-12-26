if ('serviceWorker' in navigator) {
	window.addEventListener('load', () => {
		navigator.serviceWorker.register('/sw.js').then((registration) => {
			registration.addEventListener('updatefound', () => {
				const worker = registration.installing;
				if (!worker) {
					return;
				}
				worker.addEventListener('statechange', () => {
					if (worker.state === 'installed' && navigator.serviceWorker.controller) {
						window.dispatchEvent(new CustomEvent('xos-sw-update'));
					}
				});
			});
		}).catch(() => undefined);
	});
}
