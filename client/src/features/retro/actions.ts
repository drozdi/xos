export type RetroAction = 'restart' | 'toggle-mute' | 'fullscreen' | 'clear';

type Handler = (action: RetroAction) => void;

const handlers = new Map<string, Handler>();

export function bindRetroActions(gameId: string, handler: Handler): () => void {
	handlers.set(gameId, handler);
	return () => {
		if (handlers.get(gameId) === handler) {
			handlers.delete(gameId);
		}
	};
}

export function dispatchRetroAction(gameId: string, action: RetroAction): void {
	handlers.get(gameId)?.(action);
}
