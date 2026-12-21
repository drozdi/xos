import { Button, Group, Select, Stack, Text } from '@mantine/core';
import type { Core, ElementDefinition } from 'cytoscape';
import { useEffect, useRef, useState } from 'react';
import CytoscapeComponent from 'react-cytoscapejs';

import { useAppManager } from '@/core/appManager/useAppManager';
import { userDataApi } from '@/core/api/endpoints/userData';
import { opsApi } from '@/core/api/endpoints/opsApi';
import { buildInfraGraph } from '@/features/infra-map/buildInfraGraph';
import { buildInfraGraphStyles, useInfraColorScheme } from '@/features/infra-map/infraGraphStyles';

export default function InfraMapApp() {
	const launchApp = useAppManager((s) => s.launchApp);
	const [elements, setElements] = useState<ElementDefinition[]>([]);
	const [layout, setLayout] = useState('cose');
	const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
	const [kind, setKind] = useState('all');
	const [query, setQuery] = useState('');
	const cyRef = useRef<Core | null>(null);
	const scheme = useInfraColorScheme();

	const reload = () => {
		void buildInfraGraph().then(setElements);
	};

	useEffect(() => {
		reload();
		void userDataApi.getOptional('infra-map.layout').then((row) => {
			if (!Array.isArray(row?.value) || !cyRef.current) {
				return;
			}
			for (const item of row.value as Array<{ id: string; position: { x: number; y: number } }>) {
				cyRef.current.getElementById(item.id).position(item.position);
			}
		});
	}, []);

	useEffect(() => {
		cyRef.current?.layout({ name: layout }).run();
	}, [layout, elements]);

	return (
		<Group align="stretch" gap="sm" p="sm" h="100%" wrap="nowrap">
			<Stack gap="sm" style={{ flex: 1, minWidth: 0 }}>
				<Group>
					<Select
						data={['cose', 'breadthfirst', 'grid', 'preset']}
						value={layout}
						onChange={(value) => setLayout(value ?? 'cose')}
					/>
					<Select
						data={['all', 'ssh', 'rdp', 'vnc', 'docker', 'db', 'tunnel']}
						value={kind}
						onChange={(value) => setKind(value ?? 'all')}
					/>
					<input
						value={query}
						placeholder="Поиск"
						onChange={(event) => {
							const value = event.currentTarget.value;
							setQuery(value);
							const node = cyRef.current?.nodes().filter((item) => String(item.data('label')).toLowerCase().includes(value.toLowerCase()));
							if (value && node && node.length > 0) {
								cyRef.current?.fit(node, 40);
							}
						}}
					/>
					<Button size="xs" onClick={reload}>
						Обновить
					</Button>
					<Button size="xs" variant="light" onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) * 1.2)}>
						+
					</Button>
					<Button size="xs" variant="light" onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) / 1.2)}>
						−
					</Button>
					<Button
						size="xs"
						variant="light"
						onClick={() => {
							const positions = cyRef.current?.nodes().map((node) => ({ id: node.id(), position: node.position() }));
							void userDataApi.upsert({ code: 'infra-map.layout', value: positions ?? [] });
						}}
					>
						Сохранить раскладку
					</Button>
				</Group>
				<CytoscapeComponent
					elements={elements.filter((item) => {
						const data = item.data ?? {};
						if (data.source) {
							return true;
						}
						if (kind !== 'all' && data.kind !== kind && data.kind !== 'host') {
							return false;
						}
						return true;
					})}
					style={{ width: '100%', height: '100%', minHeight: 420 }}
					cy={(cy) => {
						cyRef.current = cy;
						cy.on('tap', 'node', (event) => setSelected(event.target.data() as Record<string, unknown>));
						cy.on('dbltap', 'node', (event) => {
							const data = event.target.data() as { appId?: string; connectionId?: number; linkId?: number };
							if (data.appId) {
								void launchApp(data.appId, { props: { connectionId: data.connectionId, linkId: data.linkId } });
							}
						});
					}}
					stylesheet={buildInfraGraphStyles(scheme === 'dark')}
				/>
			</Stack>
			<Stack w={220} gap="xs">
				<Text fw={600}>Узел</Text>
				{selected ? <Text size="sm">{String(selected.label ?? '')}</Text> : <Text size="sm">Выберите узел</Text>}
				{selected?.kind === 'docker' ? (
					<Button
						size="xs"
						variant="light"
						onClick={() => {
							const dockerId = Number(String(selected.id).slice('docker:'.length));
							void opsApi.containers(dockerId).then((containers) => {
								setElements((current) => [
									...current.filter((item) => !String(item.data?.id ?? '').startsWith(`container:${dockerId}:`)),
									...containers.map((container) => ({
										data: {
											id: `container:${dockerId}:${container.id}`,
											label: container.name,
											kind: 'container',
											parent: String(selected.id),
											state: container.state,
										},
									})),
								]);
							});
						}}
					>
						Раскрыть контейнеры
					</Button>
				) : null}
				{selected?.appId ? (
					<Button
						size="xs"
						onClick={() =>
							void launchApp(String(selected.appId), {
								props: { connectionId: selected.connectionId, linkId: selected.linkId },
							})
						}
					>
						Открыть
					</Button>
				) : null}
			</Stack>
		</Group>
	);
}
