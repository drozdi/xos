import { userDataApi } from '@/core/api/endpoints/userData';
import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import {
	buildAccountSelectOptions,
	AccountColorDot,
	getAccountOptionColor,
	renderAccountSelectOption,
} from '@inccom/shared/lib/format-account-select-label';
import {
	DEFAULT_ACCOUNT_CODE,
	parseDefaultAccountId,
} from '@inccom/shared/lib/default-account';
import { transactionNewUrl } from '@inccom/shared/lib/transaction-url';
import { Button, Group, Select } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

export function DefaultAccountBar() {
	const { data, isLoading } = useAccountsQuery();
	const types = useEnumsTypeAccount();
	const [accountId, setAccountId] = useState<string | null>(null);

	useEffect(() => {
		void userDataApi.getOptional(DEFAULT_ACCOUNT_CODE).then((row) => {
			const id = parseDefaultAccountId(row?.value);
			if (id) {
				setAccountId(String(id));
			}
		});
	}, []);

	const options = useMemo(
		() =>
			buildAccountSelectOptions(data?.items ?? [], types.findLabelByCode),
		[data?.items, types.findLabelByCode],
	);

	const selectedId = parseDefaultAccountId(accountId);

	function save(value: string | null) {
		setAccountId(value);
		const id = parseDefaultAccountId(value);
		void userDataApi.upsert({
			code: DEFAULT_ACCOUNT_CODE,
			value: id ?? null,
		});
	}

	return (
		<Group align="flex-end" wrap="wrap">
			<Select
				label="Счёт по умолчанию"
				description="Свой или чужой, к которому есть доступ"
				data={options}
				value={accountId}
				onChange={save}
				searchable
				clearable
				renderOption={renderAccountSelectOption}
				leftSection={
					<AccountColorDot color={getAccountOptionColor(options, accountId)} />
				}
				leftSectionPointerEvents="none"
				placeholder={isLoading ? 'Загрузка…' : 'Не выбран'}
				nothingFoundMessage="Счета не найдены"
				w={320}
			/>
			<Button component={Link} to={transactionNewUrl('expense', selectedId)}>
				Добавить чек
			</Button>
		</Group>
	);
}
