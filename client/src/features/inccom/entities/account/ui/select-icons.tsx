import { ACCOUNT_ICONS, useEnumsIcons } from '@inccom/entities/account/hooks/use-enums-icons';
import { Text, ThemeIcon, Tooltip, UnstyledButton } from '@mantine/core';

export function SelectIcons({
	value,
	onChange,
	color,
	label = 'Иконка',
}: {
	value?: string | null;
	onChange?: (value: string) => void;
	color?: string;
	label?: string;
}) {
	const icons = useEnumsIcons();
	const selected = value && ACCOUNT_ICONS[value] ? value : 'cards';

	return (
		<div>
			{label ? (
				<Text size="sm" fw={500} mb={6}>
					{label}
				</Text>
			) : null}
			<div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
				{icons.dataSelect.map((item) => {
					const Icon = icons.findByCode(item.value);
					const active = item.value === selected;
					return (
						<Tooltip key={item.value} label={item.label}>
							<UnstyledButton
								aria-label={item.label}
								aria-pressed={active}
								onClick={() => onChange?.(item.value)}
							>
								<ThemeIcon
									size={36}
									radius="xl"
									variant={active ? 'filled' : 'light'}
									style={
										active
											? { background: color || '#228be6' }
											: undefined
									}
								>
									<Icon size={18} color={active ? '#fff' : undefined} />
								</ThemeIcon>
							</UnstyledButton>
						</Tooltip>
					);
				})}
			</div>
		</div>
	);
}
