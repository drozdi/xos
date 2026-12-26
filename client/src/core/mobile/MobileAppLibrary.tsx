import { Accordion, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';

import { ensureCatalogLoaded, useAppManager } from '@/core/appManager';
import { AppRegistry } from '@/core/appManager/AppRegistry';
import { AppIcon } from '@/core/taskbar/taskbarUtils';
import { buildAppTree } from '@/core/taskbar/startMenu/buildAppTree';
import { START_MENU_SETTING_KEYS } from '@/core/taskbar/startMenu/types';
import { DEFAULT_PINNED_APPS } from '@/core/taskbar/startMenu/defaults';
import { useSetState } from '@/core/settings/hooks';

import { LongPressMenu } from './LongPressMenu';
import { useMobileNavStore } from './mobileNavStore';

export function MobileAppLibrary() {
	const registry = useAppManager((state) => state.registry);
	const launchApp = useAppManager((state) => state.launchApp);
	const openWindow = useMobileNavStore((state) => state.openWindow);
	const [query, setQuery] = useState('');
	const [, setPinnedIds] = useSetState<string[]>(
		'USER',
		START_MENU_SETTING_KEYS.pinnedApps,
		DEFAULT_PINNED_APPS,
	);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		void ensureCatalogLoaded().then(() => setReady(true));
	}, []);

	const groups = useMemo(() => {
		const apps = AppRegistry.getAvailable().filter((app) => app.shellRole !== 'widget');
		const needle = query.trim().toLocaleLowerCase('ru');
		const filtered = needle
			? apps.filter((app) => app.name.toLocaleLowerCase('ru').includes(needle))
			: apps;
		return buildAppTree(filtered);
	}, [query, registry, ready]);

	return (
		<Stack p="md" gap="sm">
			<TextInput
				placeholder="Поиск приложений"
				value={query}
				onChange={(event) => setQuery(event.currentTarget.value)}
			/>
			<Accordion multiple defaultValue={groups.map((group) => group.id)}>
				{groups.map((group) => (
					<Accordion.Item key={group.id} value={group.id}>
						<Accordion.Control>{group.label}</Accordion.Control>
						<Accordion.Panel>
							<Stack gap={0}>
								{group.apps.map((item) => {
									const manifest = AppRegistry.get(item.id);
									if (!manifest) {
										return null;
									}
									return (
										<LongPressMenu
											key={item.id}
											items={[
												{
													label: 'Закрепить на главном',
													onClick: () =>
														setPinnedIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id])),
												},
											]}
										>
											<UnstyledButton
												onClick={() => {
													void launchApp(item.id).then((windowId) => {
														if (windowId) {
															openWindow(windowId);
														}
													});
												}}
												style={{
													display: 'flex',
													alignItems: 'center',
													gap: 12,
													minHeight: 48,
													width: '100%',
												}}
											>
												<AppIcon icon={manifest.icon} size={28} />
												<Text>{item.name}</Text>
											</UnstyledButton>
										</LongPressMenu>
									);
								})}
							</Stack>
						</Accordion.Panel>
					</Accordion.Item>
				))}
			</Accordion>
		</Stack>
	);
}
