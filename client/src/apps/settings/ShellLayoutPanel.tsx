import { Alert, Select, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';

import { HKEY_CONFIG_DEFAULTS } from '@/config/defaults';
import { useSetting } from '@/core/settings/hooks';
import { useIsMobileShell } from '@/core/shell/ShellModeContext';
import { SHELL_MODE_SETTING_KEY, type ShellModeSetting } from '@/core/shell/useShellMode';

const LAYOUT_PRESETS = [
	{ value: 'h m f', label: 'h m f — header / main / footer' },
	{ value: 'hhh lmr fff', label: 'hhh lmr fff — с боковыми панелями' },
];

export function ShellLayoutPanel() {
	const mobileShell = useIsMobileShell();
	const narrow = useMediaQuery('(max-width: 767px)', false, { getInitialValueInEffect: true });
	const isMobile = mobileShell || Boolean(narrow);
	const [view, setView] = useSetting<string>(
		'USER',
		'layout.view',
		HKEY_CONFIG_DEFAULTS.layout.view,
	);
	const [mobileView, setMobileView] = useSetting<string>(
		'USER',
		'layout.mobileView',
		HKEY_CONFIG_DEFAULTS.layout.mobileView,
	);
	const [shellMode, setShellMode] = useSetting<ShellModeSetting>('USER', SHELL_MODE_SETTING_KEY, 'auto');

	return (
		<Stack gap="md">
			<Text size="sm" c="dimmed">
				Раскладка оболочки (USER, sync через desktop-state).
			</Text>
			{isMobile ? (
				<Alert color="blue" title="Мобильный режим">
					Активен мобильный макет. Класс <code>xos-mobile</code> на body.
				</Alert>
			) : (
				<Alert color="gray" title="Десктоп">
					Мобильный breakpoint: max-width 767px.
				</Alert>
			)}
			<Select
				label="Режим интерфейса"
				description="Авто, компьютер или телефон"
				data={[
					{ value: 'auto', label: 'Авто' },
					{ value: 'desktop', label: 'Компьютер' },
					{ value: 'mobile', label: 'Телефон' },
				]}
				value={shellMode ?? 'auto'}
				onChange={(value) => {
					if (value === 'auto' || value === 'desktop' || value === 'mobile') {
						setShellMode(value);
					}
				}}
				allowDeselect={false}
			/>
			<Select
				label="layout.view"
				description="Десктопный макет"
				data={LAYOUT_PRESETS}
				value={view ?? HKEY_CONFIG_DEFAULTS.layout.view}
				onChange={(value) => {
					if (value) {
						setView(value);
					}
				}}
				searchable
				allowDeselect={false}
			/>
			<Select
				label="layout.mobileView"
				description="Макет на мобильных"
				data={LAYOUT_PRESETS}
				value={mobileView ?? HKEY_CONFIG_DEFAULTS.layout.mobileView}
				onChange={(value) => {
					if (value) {
						setMobileView(value);
					}
				}}
				searchable
				allowDeselect={false}
			/>
		</Stack>
	);
}
