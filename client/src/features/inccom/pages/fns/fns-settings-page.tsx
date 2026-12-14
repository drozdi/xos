import {
	useFnsAuthRequest,
	useFnsAuthVerify,
	useFnsCredentialsDelete,
	useFnsCredentialsQuery,
} from '@inccom/entities/fns';
import { useAccountsQuery } from '@inccom/entities/account';
import { useStoreUserProfile } from '@inccom/entities/user';
import { PersonalForm } from '@inccom/features/lk/personal-form';
import { api } from '@inccom/shared/api';
import { userDataApi } from '@/core/api/endpoints/userData';
import { Template } from '@inccom/layouts';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { useThemePreference } from '@/core/theme';
import { Alert, Button, FileButton, Group, PasswordInput, Select, Stack, Table, Text, TextInput } from '@mantine/core';
import { isNotEmpty, useForm } from '@mantine/form';
import { useEffect, useState } from 'react';

export function FnsSettingsPage() {
	const credentialsQuery = useFnsCredentialsQuery();
	const requestMutation = useFnsAuthRequest();
	const verifyMutation = useFnsAuthVerify();
	const deleteMutation = useFnsCredentialsDelete();

	const form = useForm({
		initialValues: {
			phone: '',
			code: '',
		},
		validate: {
			phone: isNotEmpty('Укажите телефон'),
			code: isNotEmpty('Укажите код из SMS'),
		},
	});

	async function handleRequestCode() {
		if (!form.values.phone.trim()) {
			form.setFieldError('phone', 'Укажите телефон');
			return;
		}
		form.clearFieldError('phone');
		try {
			await requestMutation.mutateAsync(form.values.phone.trim());
			notification.success('SMS', 'Код отправлен отправителем kkt.nalog');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	async function handleVerify() {
		const result = form.validate();
		if (result.hasErrors) {
			return;
		}
		try {
			await verifyMutation.mutateAsync({
				phone: form.values.phone.trim(),
				code: form.values.code.trim(),
			});
			form.setFieldValue('code', '');
			notification.success('Сохранено', 'Телефон ФНС подтверждён');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	async function handleDelete() {
		try {
			await deleteMutation.mutateAsync();
			form.setValues({ phone: '', code: '' });
			notification.success('Удалено', 'Привязка ФНС сброшена');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	const configured = Boolean(credentialsQuery.data?.configured);
	const phone = credentialsQuery.data?.phone;
	const [section, setSection] = useState('profile');
	const [oldPassword, setOldPassword] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [defaultAccount, setDefaultAccount] = useState<string | null>(null);
	const [importAccount, setImportAccount] = useState<string | null>(null);
	const [importRows, setImportRows] = useState<Array<Record<string, string>>>([]);
	const [importPreview, setImportPreview] = useState<string | null>(null);
	const accounts = useAccountsQuery();
	const profile = useStoreUserProfile();
	const { setTheme } = useThemePreference();
	const accountOptions = (accounts.data?.items ?? []).map((account) => ({
		value: String(account.id),
		label: account.label,
	}));

	useEffect(() => {
		void (async () => {
			const current = await userDataApi.getOptional('inccom.defaultAccountId');
			const legacy = await userDataApi.getOptional('inccom.default-account-id');
			const raw = current?.value ?? legacy?.value;
			const id = typeof raw === 'number' ? raw : Number(raw);
			if (id > 0) {
				setDefaultAccount(String(id));
			}
		})();
	}, []);

	return (
		<>
			<Template.Title>Настройки</Template.Title>
			<Stack gap="md" maw={520}>
				<Select
					value={section}
					onChange={(value) => setSection(value ?? 'profile')}
					data={[
						{ value: 'profile', label: 'Профиль' },
						{ value: 'password', label: 'Пароль' },
						{ value: 'receipts', label: 'Чеки' },
						{ value: 'account', label: 'Счёт по умолчанию' },
						{ value: 'import', label: 'Импорт CSV' },
						{ value: 'theme', label: 'Оформление' },
					]}
				/>
				{section === 'password' ? (
					<Stack>
						<PasswordInput label="Текущий пароль" value={oldPassword} onChange={(event) => setOldPassword(event.currentTarget.value)} />
						<PasswordInput label="Новый пароль" value={newPassword} onChange={(event) => setNewPassword(event.currentTarget.value)} />
						<Button
							onClick={() =>
								void profile.updatePassword(oldPassword, newPassword).then((ok) => {
									if (ok) {
										notification.success('Сохранено', 'Пароль изменён');
									}
								})
							}
						>
							Сохранить пароль
						</Button>
					</Stack>
				) : null}
				{section === 'account' ? (
					<Stack>
						<Select label="Счёт по умолчанию" data={accountOptions} value={defaultAccount} onChange={setDefaultAccount} clearable />
						<Button
							onClick={() =>
								void userDataApi
									.upsert({ code: 'inccom.defaultAccountId', value: Number(defaultAccount) })
									.then(() => notification.success('Сохранено', 'Счёт по умолчанию обновлён'))
							}
							disabled={!defaultAccount}
						>
							Сохранить
						</Button>
					</Stack>
				) : null}
				{section === 'import' ? (
					<Stack>
						<Select label="Счёт" data={accountOptions} value={importAccount} onChange={setImportAccount} />
						<FileButton
							accept=".csv,text/csv"
							onChange={(file) => {
								if (!file) {
									return;
								}
								void file.text().then((text) => {
									const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
									const rows = lines.slice(1).map((line) => {
										const [date, amount, comment, categoryId] = line.split(';');
										return {
											date: date?.trim() ?? '',
											amount: amount?.trim() ?? '',
											comment: comment?.trim() ?? '',
											categoryId: categoryId?.trim() ?? '',
										};
									});
									setImportRows(rows);
									void api
										.post<{ preview: Array<Record<string, string>>; errors: Array<{ line: number; message: string }>; valid: number }>(
											'/transactions/import',
											{ accountId: Number(importAccount), dryRun: true, rows },
										)
										.then((response) => {
											setImportPreview(
												`Готово строк: ${response.data.valid}. Ошибок: ${response.data.errors.length}`,
											);
										})
										.catch((error) => notification.error('Импорт', getErrorMessage(error)));
								});
							}}
						>
							{(props) => <Button variant="default" {...props}>Выбрать CSV</Button>}
						</FileButton>
						{importPreview ? <Text size="sm">{importPreview}</Text> : null}
						{importRows.length > 0 ? (
							<Table>
								<Table.Thead>
									<Table.Tr>
										<Table.Th>Дата</Table.Th>
										<Table.Th>Сумма</Table.Th>
										<Table.Th>Комментарий</Table.Th>
									</Table.Tr>
								</Table.Thead>
								<Table.Tbody>
									{importRows.slice(0, 10).map((row, index) => (
										<Table.Tr key={`${row.date}-${index}`}>
											<Table.Td>{row.date}</Table.Td>
											<Table.Td>{row.amount}</Table.Td>
											<Table.Td>{row.comment}</Table.Td>
										</Table.Tr>
									))}
								</Table.Tbody>
							</Table>
						) : null}
						<Button
							disabled={!importAccount || importRows.length === 0}
							onClick={() =>
								void api
									.post('/transactions/import', {
										accountId: Number(importAccount),
										dryRun: false,
										rows: importRows,
									})
									.then(() => notification.success('Импорт', 'Операции записаны'))
									.catch((error) => notification.error('Импорт', getErrorMessage(error)))
							}
						>
							Записать
						</Button>
					</Stack>
				) : null}
				{section === 'theme' ? (
					<Group>
						<Button variant="default" onClick={() => setTheme('light')}>
							Светлая
						</Button>
						<Button variant="default" onClick={() => setTheme('dark')}>
							Тёмная
						</Button>
					</Group>
				) : null}
				{section === 'profile' ? <PersonalForm /> : null}
				{section === 'receipts' ? (
			<Stack gap="md">
				<Text size="sm" c="dimmed">
					Подтвердите телефон из приложения «Проверка чеков». Пароль не хранится: после SMS
					остаётся только токен обновления сессии.
				</Text>
				{configured ? (
					<Alert color="green" title="Привязан номер">
						{phone}
					</Alert>
				) : (
					<Alert color="yellow" title="Не настроено">
						Укажите телефон и код из SMS от kkt.nalog. После этого в расходах можно
						проверять чеки.
					</Alert>
				)}
				<Stack gap="sm">
					<TextInput
						label="Телефон"
						placeholder="+7XXXXXXXXXX"
						value={form.values.phone}
						error={form.errors.phone}
						onChange={(event) => form.setFieldValue('phone', event.currentTarget.value)}
					/>
					<Group>
						<Button
							variant="light"
							loading={requestMutation.isPending}
							onClick={() => void handleRequestCode()}
						>
							Получить код
						</Button>
					</Group>
					<TextInput
						label="Код из SMS"
						description="Приходит от kkt.nalog"
						{...form.getInputProps('code')}
					/>
					<Button loading={verifyMutation.isPending} onClick={() => void handleVerify()}>
						Подтвердить
					</Button>
					{configured ? (
						<Button
							variant="subtle"
							color="red"
							loading={deleteMutation.isPending}
							onClick={() => void handleDelete()}
						>
							Сбросить
						</Button>
					) : null}
				</Stack>
			</Stack>
				) : null}
			</Stack>
		</>
	);
}
