import type { StylesheetStyle } from 'cytoscape';
import { useSyncExternalStore } from 'react';

function readDocumentColorScheme(): 'light' | 'dark' {
	if (typeof document === 'undefined') {
		return 'dark';
	}
	const attr = document.documentElement.getAttribute('data-mantine-color-scheme');
	if (attr === 'light' || attr === 'dark') {
		return attr;
	}
	return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function subscribeDocumentColorScheme(onStoreChange: () => void): () => void {
	const observer = new MutationObserver(onStoreChange);
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-mantine-color-scheme'],
	});
	const media = window.matchMedia('(prefers-color-scheme: dark)');
	media.addEventListener('change', onStoreChange);
	return () => {
		observer.disconnect();
		media.removeEventListener('change', onStoreChange);
	};
}

export function useInfraColorScheme(): 'light' | 'dark' {
	return useSyncExternalStore(subscribeDocumentColorScheme, readDocumentColorScheme, () => 'dark');
}

export function buildInfraGraphStyles(isDark: boolean): StylesheetStyle[] {
	const text = isDark ? '#e2e8f0' : '#0f172a';
	return [
		{ selector: 'node', style: { label: 'data(label)', color: text, 'font-size': 10, 'text-valign': 'bottom' } },
		{ selector: 'node[kind = "host"]', style: { 'background-color': isDark ? '#334155' : '#cbd5e1', 'background-opacity': 0.35 } },
		{ selector: 'node[kind = "ssh"]', style: { 'background-color': '#2563eb' } },
		{ selector: 'node[kind = "rdp"]', style: { 'background-color': '#7c3aed' } },
		{ selector: 'node[kind = "vnc"]', style: { 'background-color': '#0891b2' } },
		{ selector: 'node[kind = "docker"]', style: { 'background-color': '#0f766e' } },
		{ selector: 'node[kind = "db"]', style: { 'background-color': '#b45309' } },
		{ selector: 'node[kind = "tunnel"]', style: { 'background-color': '#475569' } },
		{ selector: 'node[kind = "container"][state = "running"]', style: { 'background-color': '#16a34a' } },
		{ selector: 'node[kind = "container"][state = "exited"]', style: { 'background-color': '#dc2626' } },
		{
			selector: 'edge',
			style: {
				width: 2,
				'target-arrow-shape': 'triangle',
				'curve-style': 'bezier',
				'line-color': isDark ? '#94a3b8' : '#64748b',
				'target-arrow-color': isDark ? '#94a3b8' : '#64748b',
			},
		},
	];
}
