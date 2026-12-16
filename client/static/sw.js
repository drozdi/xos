self.addEventListener('install', (event) => {
	event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		self.caches.keys()
			.then((names) => Promise.all(names.map((name) => self.caches.delete(name))))
			.then(() => self.registration.unregister()),
	);
});
