import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import {
	useFnsCredentialsQuery,
	useFnsReceiptFetch,
	useFnsReceiptPreview,
} from '@inccom/entities/fns';
import {
	useTransactionCreate,
	useTransactionDelete,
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
	getManualAmountDiscrepancy,
	sumExpenseLineAmounts,
	willBalanceGoNegative,
} from '@inccom/shared/lib/negative-balance';
import { api } from '@inccom/shared/api';
import { uniqueByValue } from '@inccom/shared/lib/unique-by-value';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { formatBalance } from '@inccom/shared/utils/number-format';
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
	Modal,
	NumberInput,
	SegmentedControl,
	Select,
	SimpleGrid,
	Stack,
	Text,
	TextInput,
	TreeSelect,
} from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import { isNotEmpty, useForm } from '@mantine/form';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { buildCategoryTree } from '../lib/category-tree';
import { TransactionItemsEditor } from './TransactionItemsEditor';
import classes from './transaction-form.module.css';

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
	items: Array<{
		itemId: number;
		name?: string;
		itemName?: string;
		categoryId?: number;
		source?: 'receipt' | 'manual';
		sum?: string;
		quantity: string;
		price: string;
	}>;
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
	const navigate = useNavigate();
	const [searchParams, setSearchParams] = useSearchParams();
	const scanRequested = useRef(false);

	const form = useForm<TransactionFormValues>({
		initialValues: {
			type,
			accountId: defaultAccountId ? String(defaultAccountId) : null,
			categoryId: null,
			amount: 0,
			date: new Date(),
			comment: '',
			deviceId: '',
			isManualAmount: true,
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
			categoryId: (value, values) =>
				values.type === 'expense' || value ? null : 'Выберите категорию',
			date: (value) => (value ? null : 'Укажите дату'),
			amount: (value) => (Number(value) > 0 ? null : 'Укажите сумму'),
		},
	});

	const accountId = form.values.accountId ? Number(form.values.accountId) : 0;

	const { data: accountsData, isLoading: isAccountsLoading } = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const { data: categoriesData, isFetching: isCategoriesFetching } =
		useTransactionCategoriesQuery(
		{ accountId, limit: 2000, offset: 0 },
		{ enabled: accountId > 0 },
	);
	const { data: transactionData } = useTransactionQuery(id);
	const createMutation = useTransactionCreate();
	const updateMutation = useTransactionUpdate();
	const deleteMutation = useTransactionDelete();
	const fnsCredentialsQuery = useFnsCredentialsQuery();
	const previewReceiptMutation = useFnsReceiptPreview();
	const fetchReceiptMutation = useFnsReceiptFetch();
	const [previewTicket, setPreviewTicket] = useState<unknown>(null);
	const [receiptOpened, setReceiptOpened] = useState(false);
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
			uniqueByValue(
				(categoriesData?.items ?? [])
					.filter((category) => category.type === type)
					.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label))
					.map((category) => ({
						value: String(category.id),
						label: category.label,
						keywords: category.keywords,
						isDefault: category.isDefault,
						parentId: category.parentId,
						sort: category.sort,
					})),
			),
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

		if (isCurrentValid) {
			return;
		}
		const fallback = (categoriesData?.items ?? []).find(
			(category) => category.type === type && category.isDefault,
		);
		form.setFieldValue('categoryId', fallback ? String(fallback.id) : null);
	}, [accountId, categoriesData?.items, categoryOptions, isCategoriesFetching, type]);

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
				items: transactionData.items.length
					? transactionData.items.map((item) => ({
							itemId: item.itemId,
							itemName: item.itemName,
							quantity: item.quantity,
							price: item.price,
						}))
					: (transactionData.receipt_items ?? []).map((item) => ({
							itemId: 0,
							name: item.name,
							itemName: item.name,
							quantity: item.quantity,
							price: item.price,
						})),
			});
			setPreviewTicket(transactionData.receipt_json ?? null);
			setItemsOpen(
				transactionData.items.length > 0 ||
					(transactionData.receipt_items?.length ?? 0) > 0,
			);
			if (transactionData.has_receipt || transactionData.fn) {
				setReceiptOpen(true);
			}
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

	useEffect(() => {
		if (searchParams.get('scan') !== '1' || scanRequested.current) {
			return;
		}
		scanRequested.current = true;
		setReceiptOpen(true);
		void launchApp('inccom-qr', {
			title: 'Сканер QR',
			skipHistory: true,
			instanceKey: 'scan',
		});
	}, [launchApp, searchParams]);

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
		form.setFieldValue('isManualAmount', true);
		setReceiptOpen(true);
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
			accountId: values.accountId ? Number(values.accountId) : null,
		};
	}

	function applyReceiptLines(result: { items?: unknown; ticket?: unknown }) {
		const raw = Array.isArray(result.items) ? result.items : [];
		const lines = raw.flatMap((row) => {
			if (!row || typeof row !== 'object') {
				return [];
			}
			const item = row as {
				itemId?: number;
				itemName?: string;
				name?: string;
				quantity?: string;
				price?: string;
				categoryId?: number;
				source?: 'receipt' | 'manual';
				sum?: string;
			};
			const name = item.itemName || item.name || '';
			return [{
				itemId: item.itemId && item.itemId > 0 ? item.itemId : 0,
				name,
				itemName: name,
				categoryId: item.categoryId,
				source: 'receipt' as const,
				quantity: String(item.quantity ?? '1'),
				price: String(item.price ?? '0'),
				sum: item.sum,
			}];
		});
		if (lines.length) {
			form.setFieldValue('items', lines);
		}
		if (result.ticket && typeof result.ticket === 'object') {
			setPreviewTicket(result.ticket);
		}
		setReceiptOpen(true);
		setItemsOpen(true);
	}

	async function handleCheckReceipt() {
		if (previewTicket || transactionData?.has_receipt) {
			return;
		}
		if (!fnsConfigured) {
			notification.error('ФНС', 'Сначала подтвердите телефон в настройках ФНС');
			return;
		}
		try {
			const result = id
				? await fetchReceiptMutation.mutateAsync({
						transactionId: id,
						payload: buildReceiptPayload(),
					})
				: await previewReceiptMutation.mutateAsync(buildReceiptPayload());
			applyReceiptLines(result);
			notification.success('Чек', 'Чек получен, товары заполнены');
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
		};

		if (isExpense) {
			payload.isManualAmount = true;
			payload.amount = Number(values.amount).toFixed(2);
			payload.fn = values.fn || null;
			payload.fpd = values.fpd || null;
			payload.fp = values.fp || null;
			payload.fd = values.fd || null;
			payload.mcc = values.mcc.trim() || null;

			const filledItems = values.items
				.filter((item) => item.categoryId || item.itemId > 0 || Boolean(item.name?.trim() || item.itemName?.trim()))
				.map((item) => ({
					itemId: item.itemId,
					categoryId: item.categoryId,
					source: item.source ?? 'manual',
					name: item.name?.trim() || item.itemName?.trim() || '',
					quantity: item.quantity,
					price: Number(item.price).toFixed(2),
					sum: item.sum ?? Number(item.price || 0).toFixed(2),
				}));
			payload.items = filledItems.length
				? filledItems
				: [
						{
							itemId: 0,
							categoryId: values.categoryId ? Number(values.categoryId) : undefined,
							source: 'manual' as const,
							name: '',
							quantity: '1',
							price: Number(values.amount).toFixed(2),
							sum: Number(values.amount).toFixed(2),
						},
					];
			if (
				previewTicket &&
				typeof previewTicket === 'object' &&
				!transactionData?.has_receipt
			) {
				payload.receiptJson = previewTicket as Record<string, unknown>;
			}
		} else {
			payload.amount = Number(values.amount).toFixed(2);
		}

		return payload;
	}

	async function handleSubmit(values: TransactionFormValues, stay = false) {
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

			if (id) {
				notification.success('Операция сохранена');
			} else if (!stay) {
				const createdId = result.id;
				const title = type === 'income' ? 'Доход сохранён' : 'Расход сохранён';
				notifications.show({
					title,
					message: 'Отменить',
					color: 'green',
					autoClose: 8000,
					onClick: () => {
						void deleteMutation.mutateAsync(createdId);
					},
				});
			}
			if (stay) {
				form.setFieldValue('amount', 0);
				form.setFieldValue('comment', '');
				form.setFieldValue('items', []);
				setItemsOpen(false);
				setReceiptOpen(false);
				return;
			}
			onSuccess?.(result);
		} catch (e: unknown) {
			const error = getErrorMessage(e, 'Не удалось сохранить транзакцию');
			notification.error('Ошибка', error);
		}
	}

	const loading = createMutation.isPending || updateMutation.isPending;
	const receiptLoading =
		previewReceiptMutation.isPending || fetchReceiptMutation.isPending;
	const hasReceipt = Boolean(previewTicket) || Boolean(transactionData?.has_receipt);
	const lineTotal = sumExpenseLineAmounts(form.values.items);
	const amountDiscrepancy = getManualAmountDiscrepancy(
		form.values.amount,
		form.values.items,
	);

	const accountIdProps = form.getInputProps('accountId');
	const categoryIdProps = form.getInputProps('categoryId');

	const [requisitesOpen, setRequisitesOpen] = useState(false);
	const [receiptOpen, setReceiptOpen] = useState(false);
	const [itemsOpen, setItemsOpen] = useState(false);
	const [recentArticles, setRecentArticles] = useState<Array<{ value: string; label: string }>>([]);

	useEffect(() => {
		if (accountId <= 0) {
			setRecentArticles([]);
			return;
		}
		let cancelled = false;
		void api
			.get<{ items: Array<{ id: number; label: string }> }>(
				`/accounts/${accountId}/categories/recent`,
				{ params: { type } },
			)
			.then((response) => {
				if (!cancelled) {
					setRecentArticles(
						response.data.items.map((item) => ({
							value: String(item.id),
							label: item.label,
						})),
					);
				}
			})
			.catch(() => {
				if (!cancelled) {
					setRecentArticles([]);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [accountId, type]);

	const categoryTree = useMemo(() => buildCategoryTree(categoryOptions), [categoryOptions]);
	const visibleRecent = useMemo(
		() =>
			uniqueByValue(recentArticles).filter((item) =>
				categoryOptions.some((option) => option.value === item.value),
			),
		[categoryOptions, recentArticles],
	);

	const selectedAccount = (accountsData?.items ?? []).find(
		(account) => String(account.id) === form.values.accountId,
	);
	const currencyLabel = selectedAccount?.currency || '₽';

	function switchOperationType(next: string) {
		if (next === 'transfer') {
			const params = new URLSearchParams();
			if (form.values.accountId) {
				params.set('fromAccountId', form.values.accountId);
			}
			if (form.values.comment) {
				params.set('comment', form.values.comment);
			}
			if (Number(form.values.amount) > 0) {
				params.set('amount', String(form.values.amount));
			}
			navigate(`/transfers/new?${params.toString()}`);
			return;
		}
		const params = new URLSearchParams(searchParams);
		params.set('type', next);
		setSearchParams(params);
	}

	const operationFields = (
		<Stack gap="xs">
			{!id ? (
				<SegmentedControl
					value={type}
					onChange={switchOperationType}
					data={[
						{ value: 'expense', label: 'Расход' },
						{ value: 'income', label: 'Доход' },
						{ value: 'transfer', label: 'Перевод' },
					]}
				/>
			) : null}
			<NumberInput
				label="Сумма"
				size="lg"
				decimalScale={2}
				min={0}
				{...form.getInputProps('amount')}
				required
				w="100%"
				data-autofocus
				rightSection={<Text size="sm">{currencyLabel}</Text>}
				rightSectionWidth={48}
			/>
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
			{visibleRecent.length > 0 ? (
				<Group gap={4}>
					{visibleRecent.map((item) => (
						<Button
							key={item.value}
							type="button"
							size="compact-xs"
							variant={form.values.categoryId === item.value ? 'light' : 'default'}
							onClick={() => form.setFieldValue('categoryId', item.value)}
						>
							{item.label}
						</Button>
					))}
				</Group>
			) : null}
			<TreeSelect
				label="Статья"
				data={categoryTree}
				key={`category-${accountId}`}
				{...categoryIdProps}
				searchable
				allowDeselect={false}
				required
				disabled={accountId <= 0}
				placeholder={accountId <= 0 ? 'Сначала выберите счёт' : 'Без категории'}
				nothingFoundMessage="Статьи не найдены"
				w="100%"
			/>
			<DateTimePicker
				label="Дата"
				{...form.getInputProps('date')}
				required
				w="100%"
			/>
			<Group gap="xs">
				<Button
					type="button"
					size="xs"
					variant="light"
					onClick={() => form.setFieldValue('date', new Date())}
				>
					Сегодня
				</Button>
				<Button
					type="button"
					size="xs"
					variant="default"
					onClick={() => {
						const yesterday = new Date();
						yesterday.setDate(yesterday.getDate() - 1);
						form.setFieldValue('date', yesterday);
					}}
				>
					Вчера
				</Button>
			</Group>
			<TextInput
				label="Комментарий"
				{...form.getInputProps('comment')}
				w="100%"
			/>
			{isExpense && form.values.items.length > 0 && amountDiscrepancy !== 0 ? (
				<Text size="sm" c="yellow.8">
					Сумма позиций {formatBalance(lineTotal)} · введено {formatBalance(Number(form.values.amount) || 0)}.
					Расхождение {formatBalance(amountDiscrepancy)} — в учёт пойдёт введённая сумма.
				</Text>
			) : null}
		</Stack>
	);

	const receiptStatus = hasReceipt ? 'позиции загружены' : form.values.fn ? 'QR прочитан' : 'нет чека';

	const receiptFields = receiptOpen ? (
		<Stack gap="xs">
			<Group justify="space-between">
				<Text fw={600} size="sm">Чек · {receiptStatus}</Text>
				<Button type="button" variant="subtle" size="compact-sm" onClick={() => setReceiptOpen(false)}>
					Свернуть
				</Button>
			</Group>
			<Group gap="xs" wrap="wrap">
				<Button type="button" size="sm" variant="light" onClick={openQrScanner}>
					Сканировать QR
				</Button>
				<Button
					type="button"
					size="sm"
					variant="light"
					onClick={() => void handleCheckReceipt()}
					loading={receiptLoading}
					disabled={!fnsConfigured || hasReceipt}
				>
					Получить позиции из ФНС
				</Button>
				<Button
					type="button"
					size="sm"
					variant="default"
					onClick={() => setReceiptOpened(true)}
					disabled={!hasReceipt}
				>
					Показать ответ ФНС
				</Button>
			</Group>
			{!fnsConfigured ? (
				<Text size="sm" c="dimmed">
					Чтобы получать позиции, подтвердите телефон в{' '}
					<Text span component={Link} to="/fns" c="blue">
						настройках
					</Text>
					.
				</Text>
			) : null}
			{hasReceipt ? (
				<Alert color="green" py={6}>
					Позиции загружены. Повторный запрос в ФНС недоступен.
				</Alert>
			) : null}
			<Button
				type="button"
				variant="subtle"
				size="compact-sm"
				px={0}
				onClick={() => setRequisitesOpen((opened) => !opened)}
			>
				{requisitesOpen ? 'Скрыть реквизиты чека' : 'Реквизиты чека'}
			</Button>
			{requisitesOpen ? (
				<SimpleGrid cols={2} spacing="xs">
					<TextInput label="ФН" {...form.getInputProps('fn')} />
					<TextInput label="ФП" {...form.getInputProps('fp')} />
					<TextInput label="ФД" {...form.getInputProps('fd')} />
					<TextInput
						label="MCC"
						placeholder="Код категории мерчанта"
						{...form.getInputProps('mcc')}
					/>
				</SimpleGrid>
			) : null}
		</Stack>
	) : (
		<Group gap="xs" justify="space-between">
			<Button type="button" variant="subtle" px={0} onClick={() => setReceiptOpen(true)}>
				Чек ▸ {receiptStatus}
			</Button>
			{hasReceipt || form.values.fn ? (
				<Button
					type="button"
					variant="light"
					size="compact-sm"
					onClick={() => {
						if (hasReceipt) {
							setReceiptOpened(true);
							return;
						}
						setReceiptOpen(true);
					}}
				>
					Посмотреть чек
				</Button>
			) : (
				<Button type="button" variant="light" size="compact-sm" onClick={openQrScanner}>
					Сканировать
				</Button>
			)}
		</Group>
	);

	return (
		<>
						<form id="transaction-form" className={classes.form} onSubmit={form.onSubmit((values) => handleSubmit(values))}>
				<Stack>
					{operationFields}
					{isExpense ? receiptFields : null}
					{isExpense ? (
						itemsOpen ? (
							<Stack gap="xs">
								<Group justify="space-between">
									<Text fw={600} size="sm">Состав покупки</Text>
									<Button type="button" variant="subtle" size="compact-sm" onClick={() => setItemsOpen(false)}>
										Свернуть
									</Button>
								</Group>
								<TransactionItemsEditor
									items={form.values.items}
									categories={categoryOptions}
									accountId={accountId}
									onChange={(items) => form.setFieldValue('items', items)}
									onApplyTotal={(total) => form.setFieldValue('amount', total)}
									disabled={loading}
								/>
							</Stack>
						) : (
							<Button type="button" variant="subtle" px={0} onClick={() => setItemsOpen(true)}>
								Состав покупки ▸
							</Button>
						)
					) : null}
					<Group>
						<Button type="submit" loading={loading} color="green">
							Сохранить
						</Button>
						{!id ? (
							<Button
								type="button"
								variant="light"
								loading={loading}
								onClick={() => {
									form.onSubmit((values) => {
										void handleSubmit(values, true);
									})();
								}}
							>
								Сохранить и добавить ещё
							</Button>
						) : null}
						<Button type="button" variant="default" onClick={() => navigate(-1)}>
							Отмена
						</Button>
					</Group>
				</Stack>
			</form>
			<Modal
				opened={receiptOpened}
				onClose={() => setReceiptOpened(false)}
				title="Ответ ФНС"
				size="lg"
			>
				<Code block style={{ maxHeight: 480, overflow: 'auto' }}>
					{previewTicket ? JSON.stringify(previewTicket, null, 2) : ''}
				</Code>
			</Modal>
		</>
	);
}
