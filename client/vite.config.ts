import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
	plugins: [
		react(),
		tailwindcss(),
		mode !== 'test' &&
			VitePWA({
				registerType: 'autoUpdate',
				selfDestroying: true,
				devOptions: {
					enabled: false,
				},
			}),
		mode === 'analyze' &&
			visualizer({
				filename: 'public/stats.html',
				gzipSize: true,
				brotliSize: true,
				open: false,
			}),
	].filter(Boolean),
	resolve: {
		alias: [
			{ find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
			{ find: '@inccom', replacement: path.resolve(import.meta.dirname, 'src/features/inccom') },
			{ find: '#dev/vitest/render', replacement: path.resolve(import.meta.dirname, 'src/test/render.tsx') },
			{ find: /^rrule$/, replacement: path.resolve(import.meta.dirname, 'src/shims/rrule.ts') },
		],
	},
	define: {
		'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development'),
		'process.env.DRAGGABLE_DEBUG': JSON.stringify(''),
	},
	test: {
		globals: true,
		environment: 'node',
		include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
		setupFiles: ['src/test/setup.ts'],
		coverage: {
			provider: 'v8',
			include: ['src/**'],
			thresholds: {
				statements: 1,
				lines: 1,
			},
		},
	},
	server: {
		port: 5173,
		proxy: {
			'/api': 'http://localhost:8000',
			'/uploads': 'http://localhost:8000',
		},
	},
	publicDir: 'static',
	build: {
		outDir: 'public',
		emptyOutDir: true,
		target: 'es2022',
		modulePreload: false,
		rollupOptions: {
			output: {
				manualChunks(id) {
					const normalized = id.replace(/\\/g, '/');
					// Only isolate React. App/shared/editor manual chunks make Rolldown
					// place shared modules into TipTap-bearing chunks that the entry
					// then loads statically — breaking the 250 KB startup budget.
					if (
						normalized.includes('/node_modules/react/')
						|| normalized.includes('/node_modules/react-dom/')
						|| normalized.includes('/node_modules/scheduler/')
					) {
						return 'react';
					}
				},
			},
		},
	},
}));
