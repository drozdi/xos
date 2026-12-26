import { Select, type SelectProps } from '@mantine/core';
import { useEffect, useMemo } from 'react';
import {
	AccountColorDot,
	getAccountOptionColor,
	pinDefaultAccountOption,
	renderAccountSelectOption,
	type AccountSelectOption,
} from '@inccom/shared/lib/format-account-select-label';
import { useDefaultAccountId } from '@inccom/shared/lib/use-default-account-id';

function allowsAllAccounts(
	data: AccountSelectOption[],
	placeholder: string | undefined,
	clearable: boolean | undefined,
): boolean {
	return (
		Boolean(clearable) ||
		placeholder === 'Все счета' ||
		data.some((option) => option.value === '' || option.label === 'Все счета')
	);
}

export function AccountSelect({
	data,
	value,
	placeholder = 'Счёт',
	nothingFoundMessage = 'Счета не найдены',
	searchable = true,
	...props
}: Omit<SelectProps, 'data' | 'renderOption'> & {
	data: AccountSelectOption[];
}) {
	const selected = typeof value === 'string' ? value : null;
	const { data: defaultAccountId } = useDefaultAccountId();
	const options = useMemo(
		() => pinDefaultAccountOption(data, defaultAccountId),
		[data, defaultAccountId],
	);
	const { onChange, clearable } = props;

	useEffect(() => {
		if (allowsAllAccounts(data, placeholder, clearable)) {
			return;
		}
		if (selected) {
			return;
		}
		if (!defaultAccountId) {
			return;
		}
		const next = String(defaultAccountId);
		if (!options.some((option) => option.value === next)) {
			return;
		}
		onChange?.(next, options.find((option) => option.value === next)!);
	}, [clearable, data, defaultAccountId, onChange, options, placeholder, selected]);

	return (
		<Select
			aria-label={props['aria-label'] ?? (typeof props.label === 'string' ? props.label : 'Счёт')}
			placeholder={placeholder}
			nothingFoundMessage={nothingFoundMessage}
			searchable={searchable}
			data={options}
			value={value}
			renderOption={renderAccountSelectOption}
			leftSection={
				<AccountColorDot color={getAccountOptionColor(options, selected)} />
			}
			leftSectionPointerEvents="none"
			{...props}
		/>
	);
}
