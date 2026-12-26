import { SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';

import { ensureCatalogLoaded, useAppManager } from '@/core/appManager';
import { AppRegistry } from '@/core/appManager/AppRegistry';
import { AppIcon } from '@/core/taskbar/taskbarUtils';
import {
	DEFAULT_PINNED_APPS,
} from '@/core/taskbar/startMenu/defaults';
import { resolvePinnedApps } from '@/core/taskbar/startMenu/buildAppTree';
import { START_MENU_SETTING_KEYS } from '@/core/taskbar/startMenu/types';
import { DESKTOP_WIDGETS_SETTING_KEY, normalizeDesktopWidgets } from '@/core/desktop/desktopWidgets';
import { useSetting, useSetState } from '@/core/settings/hooks';
import { AppWindowContent } from '@/core/windowManager/WindowManager';
import { useWmStore } from '@/core/windowManager/useWmStore';
import { selectContentWindow } from '@/core/windowManager/windowSelectors';

import { LongPressMenu } from './LongPressMenu';
import { useMobileNavStore } from './mobileNavStore';

export function MobileHome() {
	const registry = useAppManager((state) => state.registry);
	const launchApp = useAppManager((state) => state.launchApp);
	const openWindow = useMobileNavStore((state) => state.openWindow);
	const windows = useWmStore((state) => state.windows);
	const [pinnedIds, setPinnedIds] = useSetState<string[]>(
		'USER',
		START_MENU_SETTING_KEYS.pinnedApps,
		DEFAULT_PINNED_APPS,
	);
	const [widgetCatalog] = useSetting<unknown>('USER', DESKTOP_WIDGETS_SETTING_KEY, []);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		void ensureCatalogLoaded().then(() => setReady(true));
	}, []);

	const available = useMemo(() => AppRegistry.getAvailable(), [registry, ready]);
	const pinned = resolvePinnedApps(pinnedIds, available);
	const homeApps = pinned.length > 0 ? pinned : available.filter((app) => app.shellRole !== 'widget' && app.startMenu !== false).slice(0, 8);
	const widgets = normalizeDesktopWidgets(widgetCatalog).filter((entry) => entry.enabled);
	const widgetKey = widgets.map((entry) => `${entry.appId}:${entry.instanceKey}`).join('|');

	useEffect(() => {
		for (const entry of widgets) {
			void launchApp(entry.appId, { instanceKey: entry.instanceKey, skipHistory: true });
		}
		// widgetKey tracks catalog membership without a new array identity each render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [launchApp, widgetKey]);

	return (
		<Stack p="md" gap="md">
			<SimpleGrid cols={4} spacing="sm">
				{homeApps.map((app) => (
					<LongPressMenu
						key={app.id}
						items={[
							{
								label: 'Открепить',
								onClick: () => setPinnedIds((prev) => prev.filter((id) => id !== app.id)),
							},
						]}
					>
						<UnstyledButton
							onClick={() => {
								void launchApp(app.id).then((windowId) => {
									if (windowId) {
										openWindow(windowId);
									}
								});
							}}
							style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minHeight: 72 }}
						>
							<AppIcon icon={app.icon} size={56} />
							<Text size="xs" ta="center" lineClamp={2}>
								{app.name}
							</Text>
						</UnstyledButton>
					</LongPressMenu>
				))}
			</SimpleGrid>
			{widgets.map((entry) => {
				const windowId = `${entry.appId}__${entry.instanceKey}`;
				const content = selectContentWindow(windows[windowId]);
				if (!content) {
					return null;
				}
				return (
					<div key={windowId} style={{ width: '100%', minHeight: 120 }}>
						<AppWindowContent window={{ ...content, visible: true }} />
					</div>
				);
			})}
		</Stack>
	);
}
