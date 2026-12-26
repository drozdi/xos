import { create } from 'zustand';

export type MobileView = 'home' | 'library' | 'app' | 'switcher' | 'notifications';

interface MobileNavState {
	view: MobileView;
	activeWindowId: string | null;
	stack: MobileView[];
	go: (view: MobileView) => void;
	openWindow: (windowId: string) => void;
	back: () => void;
}

export const useMobileNavStore = create<MobileNavState>((set, get) => ({
	view: 'home',
	activeWindowId: null,
	stack: [],
	go: (view) => {
		const current = get().view;
		if (current === view) {
			return;
		}
		set({
			view,
			stack: [...get().stack, current],
		});
	},
	openWindow: (windowId) => {
		const current = get().view;
		set({
			view: 'app',
			activeWindowId: windowId,
			stack: current === 'app' ? get().stack : [...get().stack, current],
		});
	},
	back: () => {
		const stack = [...get().stack];
		const previous = stack.pop() ?? 'home';
		set({
			view: previous === 'app' && !get().activeWindowId ? 'home' : previous,
			stack,
			activeWindowId: previous === 'app' ? get().activeWindowId : get().activeWindowId,
		});
	},
}));
