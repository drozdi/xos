import { useMediaQuery } from '@mantine/hooks';

import { useSetting } from '@/core/settings/hooks';

export type ShellModeSetting = 'auto' | 'desktop' | 'mobile';
export type ShellMode = 'desktop' | 'mobile';

export const SHELL_MODE_SETTING_KEY = 'shell.mode';

export function useShellMode(): ShellMode {
	const [setting] = useSetting<ShellModeSetting>('USER', SHELL_MODE_SETTING_KEY, 'auto');
	const narrow = useMediaQuery('(max-width: 767px)', false, { getInitialValueInEffect: true });
	const touchPortrait = useMediaQuery(
		'(max-width: 900px) and (orientation: portrait) and (pointer: coarse)',
		false,
		{ getInitialValueInEffect: true },
	);

	if (setting === 'mobile' || setting === 'desktop') {
		return setting;
	}
	return narrow || touchPortrait ? 'mobile' : 'desktop';
}
