export type DendyAction = 'open' | 'pause' | 'reset' | 'fullscreen' | 'keys';

type Handler = (action: DendyAction) => void;

const handlers = new Map<string, Handler>();

export function bindDendy(windowId: string, handler: Handler): () => void {
	handlers.set(windowId, handler);
	return () => {
		if (handlers.get(windowId) === handler) {
			handlers.delete(windowId);
		}
	};
}

export function dispatchDendy(windowId: string, action: DendyAction): void {
	handlers.get(windowId)?.(action);
}
