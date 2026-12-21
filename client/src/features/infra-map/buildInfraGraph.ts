import type { ElementDefinition } from 'cytoscape';

import { opsApi } from '@/core/api/endpoints/opsApi';
import { rdpApi } from '@/core/api/endpoints/rdpApi';
import { sshApi } from '@/core/api/endpoints/sshApi';

export async function buildInfraGraph(): Promise<ElementDefinition[]> {
	const [ssh, rdp, docker, vnc, tunnel, db] = await Promise.all([
		sshApi.list().catch(() => []),
		rdpApi.list().catch(() => []),
		opsApi.list('docker').catch(() => []),
		opsApi.list('vnc').catch(() => []),
		opsApi.list('tunnel').catch(() => []),
		opsApi.list('db').catch(() => []),
	]);
	const elements: ElementDefinition[] = [];
	const hosts = new Set<string>();
	const addHost = (host: string) => {
		if (!host || hosts.has(host)) {
			return;
		}
		hosts.add(host);
		elements.push({ data: { id: `host:${host}`, label: host, kind: 'host' } });
	};
	const add = (id: string, label: string, kind: string, host: string, appId: string, props: Record<string, unknown>) => {
		addHost(host);
		elements.push({ data: { id, label, kind, parent: `host:${host}`, appId, ...props } });
	};
	for (const item of ssh) {
		add(`ssh:${item.id}`, item.name, 'ssh', item.host, 'ssh', { connectionId: item.id });
	}
	for (const item of rdp) {
		add(`rdp:${item.id}`, item.name, 'rdp', item.host, 'rdp', { connectionId: item.id });
	}
	for (const item of vnc) {
		add(`vnc:${item.id}`, item.name, 'vnc', item.host, 'vnc', { linkId: item.id });
	}
	for (const item of docker) {
		add(`docker:${item.id}`, item.name, 'docker', item.host, 'docker', { linkId: item.id });
	}
	for (const item of db) {
		add(`db:${item.id}`, item.name, 'db', item.host, 'db', { linkId: item.id });
	}
	for (const item of tunnel) {
		add(`tunnel:${item.id}`, item.name, 'tunnel', item.target_host || item.host, 'tunnel', { linkId: item.id });
		if (item.ssh_connection_id) {
			elements.push({
				data: {
					id: `edge:${item.id}`,
					source: `ssh:${item.ssh_connection_id}`,
					target: `tunnel:${item.id}`,
				},
			});
		}
	}
	return elements;
}
