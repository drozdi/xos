const VERSION = 'xos-sw-1';
const ASSET_CACHE = `${VERSION}-assets`;

self.addEventListener('install', (event) => {
	event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		self.caches.keys().then((names) =>
			Promise.all(names.filter((name) => !name.startsWith(VERSION)).map((name) => self.caches.delete(name))),
		).then(() => self.clients.claim()),
	);
});

self.addEventListener('message', (event) => {
	if (event.data === 'skipWaiting') {
		self.skipWaiting();
	}
});

self.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (event.request.method !== 'GET') {
		return;
	}
	if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) {
		return;
	}
	if (url.pathname.startsWith('/mudesk/') || url.pathname.startsWith('/retro/')) {
		return;
	}

	if (url.pathname.startsWith('/assets/')) {
		event.respondWith(
			caches.open(ASSET_CACHE).then(async (cache) => {
				const cached = await cache.match(event.request);
				if (cached) {
					return cached;
				}
				const response = await fetch(event.request);
				if (response.ok) {
					cache.put(event.request, response.clone());
				}
				return response;
			}),
		);
		return;
	}

	if (event.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
		event.respondWith(
			fetch(event.request)
				.then((response) => {
					const copy = response.clone();
					void caches.open(VERSION).then((cache) => cache.put('/', copy));
					return response;
				})
				.catch(() => caches.match('/').then((cached) => cached || Response.error())),
		);
	}
});
