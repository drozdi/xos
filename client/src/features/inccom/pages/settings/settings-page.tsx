import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { PersonalForm } from '@inccom/features/lk/personal-form';
import { Template } from '@inccom/layouts';
import { FnsSettingsPage } from '@inccom/pages/fns/fns-settings-page';
import { api } from '@inccom/shared/api';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import { Button, Group, Select, Stack, Text, Textarea } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

const SECTIONS = [
	{ value: 'profile', label: 'Профиль' },
	{ value: 'password', label: 'Пароль' },
	{ value: 'receipts', label: 'Проверка чеков' },
	{ value: 'import', label: 'Импорт CSV' },
];

function parseCsv(text: string): Array<{ date: string; amount: string; comment: string }> {
	return text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const [date, amount, comment] = line.split(';');
			return { date: date ?? '', amount: amount ?? '', comment: comment ?? '' };
		});
}

function CsvImportSection() {
	const accounts = useAccountsQuery();
	const types = useEnumsTypeAccount();
	const accountOptions = useMemo(
		() => buildAccountSelectOptions(accounts.data?.items ?? [], types.findLabelByCode),
		[accounts.data?.items, types.findLabelByCode],
	);
	const [accountId, setAccountId] = useState<string | null>(null);
	const [text, setText] = useState('');
	const [report, setReport] = useState<string>('');

	async function send(dryRun: boolean) {
		if (!accountId) {
			return;
		}
		const res = await api.post<{
			dryRun?: boolean;
			valid?: number;
			created?: number;
			errors?: Array<{ line: number; message: string }>;
			preview?: Array<{ date: string; amount: string; comment: string }>;
		}>('/transactions/import', {
			accountId: Number(accountId),
			dryRun,
			rows: parseCsv(text),
		});
		const errors = (res.data.errors ?? []).map((row) => `строка ${row.line}: ${row.message}`).join('; ');
		const preview = (res.data.preview ?? [])
			.map((row) => `${row.date} ${row.amount} ${row.comment}`)
			.join('\n');
		setReport(
			[
				dryRun ? `Распознано ${res.data.valid ?? 0}` : `Записано ${res.data.created ?? 0}`,
				errors,
				preview,
			]
				.filter(Boolean)
				.join('\n'),
		);
	}

	return (
		<Stack>
			<Text size="sm">Формат: дата;сумма;комментарий</Text>
			<AccountSelect
				label="Счёт"
				data={accountOptions}
				value={accountId}
				onChange={setAccountId}
				placeholder="Счёт"
			/>
			<Textarea label="CSV" minRows={6} value={text} onChange={(event) => setText(event.currentTarget.value)} />
			<Group>
				<Button variant="default" onClick={() => void send(true)}>
					Предпросмотр
				</Button>
				<Button onClick={() => void send(false)}>Импортировать</Button>
			</Group>
			{report ? <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{report}</Text> : null}
		</Stack>
	);
}

export function SettingsPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const section = SECTIONS.some((item) => item.value === searchParams.get('section'))
		? (searchParams.get('section') as string)
		: 'profile';

	return (
		<>
			<Template.Title>Настройки</Template.Title>
			<Stack gap="md" maw={720}>
				<Select
					aria-label="Раздел настроек"
					data={SECTIONS}
					value={section}
					allowDeselect={false}
					onChange={(value) => {
						if (!value) {
							return;
						}
						setSearchParams({ section: value }, { replace: true });
					}}
				/>
				{section === 'profile' ? <PersonalForm part="profile" /> : null}
				{section === 'password' ? <PersonalForm part="password" /> : null}
				{section === 'receipts' ? <FnsSettingsPage hideTitle /> : null}
				{section === 'import' ? <CsvImportSection /> : null}
			</Stack>
		</>
	);
}
