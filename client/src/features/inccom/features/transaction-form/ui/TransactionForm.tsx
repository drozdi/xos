import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import {
	useFnsCredentialsQuery,
	useFnsReceiptApplyItems,
	useFnsReceiptFetch,
	useFnsReceiptPreview,
} from '@inccom/entities/fns';
import {
	useTransactionCreate,
	useTransactionQuery,
	useTransactionUpdate,
	type ITransaction,
	type ITransactionPayload,
	type TransactionType,
} from '@inccom/entities/transaction';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { subscribeQrScan } from '@inccom/features/qr-scanner';
import {
	AccountColorDot,
	buildAccountSelectOptions,
	getAccountOptionColor,
	renderAccountSelectOption,
} from '@inccom/shared/lib/format-account-select-label';
import type { ParsedFiscalQr } from '@inccom/shared/lib/parse-fiscal-qr';
import {
	calculateExpenseAmount,
	confirmNegativeBalance,
	getBalanceAfterDebit,
	willBalanceGoNegative,
} from '@inccom/shared/lib/negative-balance';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { userDataApi } from '@/core/api/endpoints/userData';
import { useAppManager } from '@/core/appManager/useAppManager';
import {
	DEFAULT_ACCOUNT_CODE,
	parseDefaultAccountId,
} from '@inccom/shared/lib/default-account';
import {
	Alert,
	Button,
	Code,
	Group,
	NumberInput,
	Select,
	Stack,
	Switch,
	Text,
	TextInput,
} from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { isNotEmpty, useForm } from '@mantine/form';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TransactionItemsEditor } from './TransactionItemsEditor';

interface TransactionFormValues {
	type: TransactionType;
	accountId: string | null;
	categoryId: string | null;
	amount: number | string;
	date: Date | string | null;
	comment: string;
	deviceId: number | '';
	isManualAmount: boolean;
	fn: string;
	fpd: string;
	fp: string;
	fd: string;
	fiscalT: string;
	fiscalN: string;
	mcc: string;
	items: Array<{ itemId: number; quantity: string; price: string }>;
}

interface TransactionFormProps {
	id?: ITransaction['id'];
	type?: TransactionType;
	defaultAccountId?: number;
	onSuccess?: (transaction: ITransaction) => void;
}

function toIsoDate(value: Date | string | null): string {
	const date = value instanceof Date ? value : value ? new Date(value) : new Date();
	return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function toFormDate(value?: string | null): Date | null {
	if (!value) {
		return new Date();
	}
	const parsed = new Date(value);
	return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function TransactionForm({
	id,
	type = 'expense',
	defaultAccountId,
	onSuccess,
}: TransactionFormProps) {
	const isExpense = type === 'expense';
	const launchApp = useAppManager((state) => state.launchApp);

	const form = useForm<TransactionFormValues>({
		initialValues: {
			type,
			accountId: defaultAccountId ? String(defaultAccountId) : null,
			categoryId: null,
			amount: 0,
			date: new Date(),
			comment: '',
			deviceId: '',
			isManualAmount: false,
			fn: '',
			fpd: '',
			fp: '',
			fd: '',
			fiscalT: '',
			fiscalN: '1',
			mcc: '',
			items: [],
		},
		validate: {
			accountId: isNotEmpty('Выберите счёт'),
			categoryId: isNotEmpty('Выберите категорию'),
			date: (value) => (value ? null : 'Укажите дату'),
			amount: (value, values) => {
				if (!isExpense || values.isManualAmount) {
					return Number(value) > 0 ? null : 'Укажите сумму';
				}
				return null;
			},
		},
	});

	const accountId = form.values.accountId ? Number(form.values.accountId) : 0;

	const { data: accountsData, isLoading: isAccountsLoading } = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const { data: categoriesData, isFetching: isCategoriesFetching } =
		useTransactionCategoriesQuery(
		{ accountId, limit: 100, offset: 0 },
		{ enabled: accountId > 0 },
	);
	const { data: transactionData } = useTransactionQuery(id);
	const createMutation = useTransactionCreate();
	const updateMutation = useTransactionUpdate();
	const fnsCredentialsQuery = useFnsCredentialsQuery();
	const previewReceiptMutation = useFnsReceiptPreview();
	const fetchReceiptMutation = useFnsReceiptFetch();
	const applyItemsMutation = useFnsReceiptApplyItems();
	const [previewTicket, setPreviewTicket] = useState<unknown>(null);
	const fnsConfigured = Boolean(fnsCredentialsQuery.data?.configured);

	const accountOptions = useMemo(
		() =>
			buildAccountSelectOptions(
				accountsData?.items ?? [],
				accountTypes.findLabelByCode,
			),
		[accountsData?.items, accountTypes.findLabelByCode],
	);

	const categoryOptions = useMemo(
		() =>
			(categoriesData?.items ?? [])
				.filter((category) => category.type === type)
				.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label))
				.map((category) => ({
					value: String(category.id),
					label: category.label,
				})),
		[categoriesData?.items, type],
	);

	useEffect(() => {
		if (accountId <= 0) {
			if (form.values.categoryId !== null) {
				form.setFieldValue('categoryId', null);
			}
			return;
		}

		if (isCategoriesFetching) {
			return;
		}

		if (categoryOptions.length === 0) {
			if (form.values.categoryId !== null) {
				form.setFieldValue('categoryId', null);
			}
			return;
		}

		const currentCategoryId = form.values.categoryId;
		const isCurrentValid = categoryOptions.some(
			(option) => option.value === currentCategoryId,
		);

		if (!isCurrentValid) {
			const firstCategory = categoryOptions[0];
			if (firstCategory) {
				form.setFieldValue('categoryId', firstCategory.value);
			}
		}
	}, [accountId, categoryOptions, isCategoriesFetching]);

	useEffect(() => {
		if (transactionData?.id && id) {
			form.setValues({
				type: transactionData.type,
				accountId: String(transactionData.accountId),
				categoryId: transactionData.categoryId
					? String(transactionData.categoryId)
					: null,
				amount: Number(transactionData.amount),
				date: toFormDate(transactionData.date),
				comment: transactionData.comment ?? '',
				deviceId: transactionData.deviceId ?? '',
				isManualAmount: transactionData.isManualAmount,
				fn: transactionData.fn ?? '',
				fpd: transactionData.fpd ?? '',
				fp: transactionData.fp ?? '',
				fd: transactionData.fd ?? '',
				fiscalT: '',
				fiscalN: '1',
				mcc: transactionData.mcc ?? '',
				items: transactionData.items.map((item) => ({
					itemId: item.itemId,
					quantity: item.quantity,
					price: item.price,
				})),
			});
			return;
		}

		if (!id && defaultAccountId && !form.getValues().accountId) {
			form.setFieldValue('accountId', String(defaultAccountId));
		}
	}, [transactionData, id, defaultAccountId]);

	useEffect(() => {
		if (id || defaultAccountId) {
			return;
		}
		let cancelled = false;
		void userDataApi.getOptional(DEFAULT_ACCOUNT_CODE).then((row) => {
			if (cancelled || form.getValues().accountId) {
				return;
			}
			const saved = parseDefaultAccountId(row?.value);
			if (saved) {
				form.setFieldValue('accountId', String(saved));
			}
		});
		return () => {
			cancelled = true;
		};
	}, [id, defaultAccountId]);

	const applyQrDataRef = useRef(applyQrData);
	applyQrDataRef.current = applyQrData;

	useEffect(() => subscribeQrScan((data) => applyQrDataRef.current(data)), []);

	function openQrScanner() {
		void launchApp('inccom-qr', {
			title: 'Сканер QR',
			skipHistory: true,
			instanceKey: 'scan',
		});
	}

	function applyQrData(data: ParsedFiscalQr) {
		if (data.fn) {form.setFieldValue('fn', data.fn);}
		if (data.fpd) {form.setFieldValue('fpd', data.fpd);}
		if (data.fp) {form.setFieldValue('fp', data.fp);}
		if (data.fd) {form.setFieldValue('fd', data.fd);}
		if (data.amount) {form.setFieldValue('amount', Number(data.amount));}
		if (data.date) {form.setFieldValue('date', toFormDate(data.date));}
		form.setFieldValue('fiscalT', data.t ?? '');
		form.setFieldValue('fiscalN', data.n ?? '1');
	}

	function buildReceiptPayload() {
		const values = form.values;
		const amount = calculateExpenseAmount(
			values.amount,
			values.isManualAmount,
			values.items,
		);
		return {
			fn: values.fn || null,
			fd: values.fd || null,
			fp: values.fp || null,
			fpd: values.fpd || null,
			amount: amount > 0 ? amount.toFixed(2) : null,
			date: toIsoDate(values.date),
			t: values.fiscalT || null,
			n: values.fiscalN || '1',
			type,
		};
	}

	async function handleApplyReceiptItems() {
		if (!id) {
			return;
		}
		try {
			await applyItemsMutation.mutateAsync(id);
			notification.success('Чек', 'Позиции заполнены из чека');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	async function handleCheckReceipt() {
		if (!fnsConfigured) {
			notification.error('ФНС', 'Сначала подтвердите телефон в настройках ФНС');
			return;
		}
		try {
			if (id) {
				const result = await fetchReceiptMutation.mutateAsync({
					transactionId: id,
					payload: { ...buildReceiptPayload(), fill_items: true },
				});
				setPreviewTicket(result.ticket);
				notification.success('Чек', 'Чек проверен, сохранён и позиции заполнены');
			} else {
				const result = await previewReceiptMutation.mutateAsync(buildReceiptPayload());
				setPreviewTicket(result.ticket);
				notification.success('Чек', 'Чек получен (сохранится после создания расхода)');
			}
		} catch (error) {
			notification.error('Ошибка ФНС', getErrorMessage(error));
		}
	}

	function buildPayload(values: TransactionFormValues): ITransactionPayload {
		const payload: ITransactionPayload = {
			type,
			accountId: Number(values.accountId),
			categoryId: values.categoryId ? Number(values.categoryId) : null,
			date: toIsoDate(values.date),
			comment: values.comment || null,
			deviceId:
				typeof values.deviceId === 'number' && values.deviceId > 0
					? values.deviceId
					: null,
		};

		if (isExpense) {
			payload.isManualAmount = values.isManualAmount;
			payload.fn = values.fn || null;
			payload.fpd = values.fpd || null;
			payload.fp = values.fp || null;
			payload.fd = values.fd || null;
			payload.mcc = values.mcc.trim() || null;

			if (values.isManualAmount) {
				payload.amount = Number(values.amount).toFixed(2);
			} else {
				payload.items = values.items
					.filter((item) => item.itemId > 0)
					.map((item) => ({
						itemId: item.itemId,
						quantity: item.quantity,
						price: Number(item.price).toFixed(2),
					}));
			}
		} else {
			payload.amount = Number(values.amount).toFixed(2);
		}

		return payload;
	}

	async function handleSubmit(values: TransactionFormValues) {
		const payload = buildPayload(values);

		if (isExpense) {
			const account = (accountsData?.items ?? []).find(
				(item) => item.id === Number(values.accountId),
			);

			if (account) {
				const debitAmount = calculateExpenseAmount(
					values.amount,
					values.isManualAmount,
					values.items,
				);
				const previousDebit =
					id &&
					transactionData?.accountId === Number(values.accountId)
						? Number(transactionData.amount)
						: 0;

				if (
					willBalanceGoNegative(account.balance, debitAmount, previousDebit)
				) {
					const projectedBalance = getBalanceAfterDebit(
						account.balance,
						debitAmount,
						previousDebit,
					);
					const confirmed = await confirmNegativeBalance({
						accountLabel: account.label,
						projectedBalance,
					});
					if (!confirmed) {
						return;
					}
				}
			}
		}

		try {
			const result = id
				? await updateMutation.mutateAsync({ id, ...payload })
				: await createMutation.mutateAsync(payload);

			notification.success(
				id ? 'Транзакция обновлена' : 'Транзакция создана',
			);
			onSuccess?.(result);
		} catch (e: unknown) {
			const error = getErrorMessage(e, 'Не удалось сохранить транзакцию');
			notification.error('Ошибка', error);
		}
	}

	const loading = createMutation.isPending || updateMutation.isPending;
	const isManualAmount = form.values.isManualAmount;

	const accountIdProps = form.getInputProps('accountId');
	const categoryIdProps = form.getInputProps('categoryId');

	return (
		<>
			<form onSubmit={form.onSubmit(handleSubmit)}>
				<Stack>
				<Select
					label="Счёт"
					data={accountOptions}
					{...accountIdProps}
					searchable
					required
					renderOption={renderAccountSelectOption}
					leftSection={
						<AccountColorDot
							color={getAccountOptionColor(
								accountOptions,
								form.values.accountId,
							)}
						/>
					}
					leftSectionPointerEvents="none"
					placeholder={
						isAccountsLoading && !accountOptions.length
							? 'Загрузка…'
							: 'Выберите счёт'
					}
					nothingFoundMessage="Счета не найдены"
					w="100%"
				/>
				<Select
					label="Категория"
					data={categoryOptions}
					key={`category-${accountId}`}
					{...categoryIdProps}
					searchable
					required
					disabled={accountId <= 0}
					placeholder={accountId <= 0 ? 'Сначала выберите счёт' : 'Выберите категорию'}
					nothingFoundMessage="Категории не найдены"
					w="100%"
				/>
				<DateTimePicker
					label="Дата"
					{...form.getInputProps('date')}
					required
					w="100%"
				/>
				{isExpense ? (
					<>
						<Group>
							<Button variant="light" onClick={openQrScanner}>
								Сканировать QR
							</Button>
							<Button
								variant="light"
								onClick={() => void handleCheckReceipt()}
								loading={
									previewReceiptMutation.isPending || fetchReceiptMutation.isPending
								}
								disabled={!fnsConfigured}
							>
								{id ? 'Проверить и сохранить чек' : 'Проверить чек'}
							</Button>
						</Group>
						{!fnsConfigured ? (
							<Text size="sm" c="dimmed">
								Чтобы проверять чеки, подтвердите телефон в{' '}
								<Text span component={Link} to="/fns" c="blue">
									настройках
								</Text>
								.
							</Text>
						) : null}
						{transactionData?.has_receipt ? (
							<Stack gap="xs">
								<Alert color="green" title="Чек загружен">
									{transactionData.receipt_checked_at
										? `Сохранён: ${transactionData.receipt_checked_at}`
										: 'Данные чека есть в транзакции'}
								</Alert>
								<Button
									variant="light"
									onClick={() => void handleApplyReceiptItems()}
									loading={applyItemsMutation.isPending}
									disabled={!id}
								>
									Заполнить позиции из чека
								</Button>
							</Stack>
						) : null}
						{previewTicket ? (
							<Stack gap={4}>
								<Text size="sm" fw={500}>
									Ответ ФНС
								</Text>
								<Code block style={{ maxHeight: 180, overflow: 'auto' }}>
									{JSON.stringify(previewTicket, null, 2)}
								</Code>
							</Stack>
						) : null}
						<TextInput
							label="ФН"
							{...form.getInputProps('fn')}
							w="100%"
						/>
						<TextInput
							label="ФП"
							{...form.getInputProps('fp')}
							w="100%"
						/>
						<TextInput
							label="ФД"
							{...form.getInputProps('fd')}
							w="100%"
						/>
						<TextInput
							label="MCC"
							description="Необязательно"
							placeholder="Код категории мерчанта"
							{...form.getInputProps('mcc')}
							w="100%"
						/>
						<Switch
							label="Ручной ввод суммы"
							{...form.getInputProps('isManualAmount', { type: 'checkbox' })}
						/>
						{isManualAmount ? (
							<NumberInput
								label="Сумма"
								decimalScale={2}
								min={0}
								{...form.getInputProps('amount')}
								required
								w="100%"
							/>
						) : (
							<TransactionItemsEditor
								items={form.values.items}
								onChange={(items) => form.setFieldValue('items', items)}
								disabled={loading}
							/>
						)}
					</>
				) : (
					<NumberInput
						label="Сумма"
						decimalScale={2}
						min={0}
						{...form.getInputProps('amount')}
						required
						w="100%"
					/>
				)}
				<TextInput
					label="Комментарий"
					{...form.getInputProps('comment')}
					w="100%"
				/>
				{isExpense ? null : (
					<NumberInput
						label="ID устройства (Device)"
						description="Мягкая связь с каталогом устройств"
						min={1}
						allowDecimal={false}
						{...form.getInputProps('deviceId')}
						w="100%"
					/>
				)}
				<Group>
					<Button type="submit" loading={loading} color="green">
						{id ? 'Сохранить' : 'Создать'}
					</Button>
				</Group>
				</Stack>
			</form>
		</>
	);
}
