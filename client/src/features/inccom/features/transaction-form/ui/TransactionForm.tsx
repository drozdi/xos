import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import {
	useTransactionCreate,
	useTransactionQuery,
	useTransactionUpdate,
	type ITransaction,
	type ITransactionPayload,
	type TransactionType,
} from '@inccom/entities/transaction';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { requestTransactionDelete } from '@inccom/entities/transaction';
import {
	useFnsCredentialsQuery,
	useFnsReceiptFetch,
	useFnsReceiptPreview,
	type FnsReceiptItem,
	type FnsReceiptPayload,
} from '@inccom/entities/fns';
import { subscribeQrScan } from '@inccom/features/qr-scanner';
import { useAppManager } from '@/core/appManager/useAppManager';
import { buildFiscalQr } from '@inccom/shared/lib/build-fiscal-qr';
import { parseFiscalQr, type ParsedFiscalQr } from '@inccom/shared/lib/parse-fiscal-qr';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import {
	calculateExpenseAmount,
	confirmNegativeBalance,
	getBalanceAfterDebit,
	getManualAmountDiscrepancy,
	sumExpenseLineAmounts,
	willBalanceGoNegative,
} from '@inccom/shared/lib/negative-balance';
import type { OperationDraft } from '@inccom/shared/lib/transaction-url';
import { api } from '@inccom/shared/api';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { formatMoney, moneyInputProps } from '@inccom/shared/utils/number-format';
import {
	Alert,
	Button,
	Code,
	Group,
	Modal,
	NumberInput,
	SimpleGrid,
	Stack,
	Text,
	TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { DateTimePicker } from '@mantine/dates';
import dayjs from 'dayjs';
import { isNotEmpty, useForm } from '@mantine/form';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TbQrcode } from 'react-icons/tb';
import { uniqueByValue } from '@inccom/shared/lib/unique-by-value';
import { CategoryTreePicker } from './CategoryTreePicker';
import { TransactionItemsEditor } from './TransactionItemsEditor';
import classes from './transaction-form.module.css';

interface TransactionFormValues {
	type: TransactionType;
	accountId: string | null;
	categoryId: string | null;
	amount: number | string;
	date: Date | null;
	comment: string;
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
		categoryId?: number | null;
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
	seed?: OperationDraft | null;
	onDraft?: (draft: OperationDraft) => void;
	onSuccess?: (transaction: ITransaction) => void;
}

function toIsoDate(value: Date | null): string {
	return (value ?? new Date()).toISOString();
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
	seed,
	onDraft,
	onSuccess,
}: TransactionFormProps) {
	const [searchParams] = useSearchParams();
	const amountInputRef = useRef<HTMLInputElement>(null);
	const launchApp = useAppManager((state) => state.launchApp);
	const scanRequested = useRef(false);
	const [receiptJson, setReceiptJson] = useState<Record<string, unknown> | null>(null);
	const [receiptOpened, setReceiptOpened] = useState(false);
	const [receiptOpen, setReceiptOpen] = useState(searchParams.get('scan') === '1');
	const [requisitesOpen, setRequisitesOpen] = useState(false);
	const [itemsOpen, setItemsOpen] = useState(false);
	const navigate = useNavigate();
	const isExpense = type === 'expense';

	const form = useForm<TransactionFormValues>({
		initialValues: {
			type,
			accountId: seed
				? seed.accountId
				: defaultAccountId
					? String(defaultAccountId)
					: null,
			categoryId: null,
			amount: seed?.amount ?? 0,
			date: seed?.date ?? new Date(),
			comment: seed?.comment ?? '',
			isManualAmount: isExpense,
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
				values.type === 'expense' || value ? null : 'Выберите статью',
			date: (value) => (value ? null : 'Укажите дату'),
			amount: (value) => (Number(value) > 0 ? null : 'Укажите сумму'),
		},
	});

	useEffect(() => {
		onDraft?.({
			accountId: form.values.accountId,
			amount: form.values.amount,
			date: form.values.date,
			comment: form.values.comment,
		});
	}, [
		form.values.accountId,
		form.values.amount,
		form.values.date,
		form.values.comment,
		onDraft,
	]);

	const accountId = form.values.accountId ? Number(form.values.accountId) : 0;

	const { data: accountsData, isLoading: isAccountsLoading } = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const { data: categoriesData, isFetching: isCategoriesFetching } =
		useTransactionCategoriesQuery(
		{ accountId, limit: 2000, offset: 0 },
		{ enabled: accountId > 0 },
	);
	const { data: transactionData } = useTransactionQuery(id);
	const fnsCredentialsQuery = useFnsCredentialsQuery();
	const previewReceiptMutation = useFnsReceiptPreview();
	const fetchReceiptMutation = useFnsReceiptFetch();
	const appliedStoredRef = useRef(false);
	const createMutation = useTransactionCreate();
	const updateMutation = useTransactionUpdate();

	const accountOptions = useMemo(
		() =>
			buildAccountSelectOptions(
				accountsData?.items ?? [],
				accountTypes.findLabelByCode,
			),
		[accountsData?.items, accountTypes.findLabelByCode],
	);

	const recentQuery = useQuery({
		queryKey: ['categories-recent', accountId, type],
		enabled: accountId > 0,
		queryFn: async () => {
			const res = await api.get<{ items: Array<{ id: number; label: string }> }>(
				`/accounts/${accountId}/categories/recent`,
				{ params: { type } },
			);
			return res.data.items ?? [];
		},
	});

	const categoryOptions = useMemo(
		() =>
			uniqueByValue(
				(categoriesData?.items ?? [])
					.filter((category) => category.type === type)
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
	const visibleRecent = useMemo(
		() =>
			(recentQuery.data ?? [])
				.filter((item) => categoryOptions.some((option) => option.value === String(item.id)))
				.map((item) => ({ value: String(item.id), label: item.label })),
		[categoryOptions, recentQuery.data],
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

		const currentCategoryId = form.values.categoryId;
		if (currentCategoryId === null) {
			const fallback = (categoriesData?.items ?? []).find(
				(category) => category.type === type && category.isDefault,
			);
			if (fallback) {
				form.setFieldValue('categoryId', String(fallback.id));
			}
			return;
		}

		const isCurrentValid = categoryOptions.some(
			(option) => option.value === currentCategoryId,
		);

		if (!isCurrentValid) {
			form.setFieldValue('categoryId', null);
		}
	}, [accountId, categoryOptions, form.values.categoryId, isCategoriesFetching]);

	useEffect(() => {
		if (transactionData?.id && id) {
			const parsedQr = parseFiscalQr(transactionData.receiptQr ?? '');
			form.setValues({
				type: transactionData.type,
				accountId: String(transactionData.accountId),
				categoryId: transactionData.categoryId
					? String(transactionData.categoryId)
					: null,
				amount: Number(transactionData.amount),
				date: toFormDate(transactionData.date),
				comment: transactionData.comment ?? '',
				isManualAmount: transactionData.isManualAmount,
				fn: transactionData.fn ?? '',
				fpd: transactionData.fpd ?? '',
				fp: transactionData.fp ?? '',
				fd: transactionData.fd ?? '',
				fiscalT: parsedQr.t ?? '',
				fiscalN: parsedQr.n ?? '1',
				mcc: transactionData.mcc ?? '',
				items: transactionData.items.map((item) => ({
					itemId: item.itemId ?? 0,
					name: item.name ?? item.itemName,
					itemName: item.itemName || item.name,
					categoryId: item.categoryId ?? null,
					source: item.source === 'receipt' ? 'receipt' : 'manual',
					quantity: item.quantity ?? '1',
					price: item.price ?? item.sum ?? '0',
				})),
			});
			setReceiptJson(transactionData.receiptJson ?? null);
			setItemsOpen(transactionData.items.length > 0);
			if (transactionData.hasReceipt || transactionData.fn) {
				setReceiptOpen(true);
			}
			return;
		}

		if (!id && defaultAccountId) {
			form.setFieldValue('accountId', String(defaultAccountId));
		}
	}, [transactionData, id, defaultAccountId]);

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

	useEffect(() => {
		if (id || searchParams.get('scan') === '1') {
			return;
		}
		const timer = window.setTimeout(() => {
			amountInputRef.current?.focus();
			amountInputRef.current?.select();
		}, 0);
		return () => window.clearTimeout(timer);
	}, [id, type, searchParams]);

	useEffect(() => {
		if (!id || appliedStoredRef.current || !categoriesData) {
			return;
		}
		if (!transactionData?.hasReceipt || (transactionData.items?.length ?? 0) > 0) {
			return;
		}
		const receiptItems = transactionData.receiptItems ?? [];
		if (!receiptItems.length) {
			return;
		}
		appliedStoredRef.current = true;
		form.setFieldValue(
			'items',
			receiptItems.map((item) => {
				const name = item.name;
				return {
					itemId: 0,
					name,
					itemName: name,
					categoryId: categoryIdForReceiptName(name),
					source: 'receipt' as const,
					quantity: item.quantity,
					price: item.price,
				};
			}),
		);
		setItemsOpen(true);
	}, [id, transactionData, categoriesData]);

	function applyQrData(data: ParsedFiscalQr) {
		if (data.fn) {form.setFieldValue('fn', data.fn);}
		if (data.fpd) {form.setFieldValue('fpd', data.fpd);}
		if (data.fp) {form.setFieldValue('fp', data.fp);}
		if (data.fd) {form.setFieldValue('fd', data.fd);}
		if (data.t) {form.setFieldValue('fiscalT', data.t);}
		if (data.n) {form.setFieldValue('fiscalN', data.n);}
		if (data.date) {form.setFieldValue('date', toFormDate(data.date));}
		if (data.amount) {form.setFieldValue('amount', Number(data.amount));}
		form.setFieldValue('isManualAmount', true);
		setReceiptOpen(true);
	}

	function buildReceiptPayload(): FnsReceiptPayload {
		const values = form.values;
		const amount = Number(values.amount);
		return {
			fn: values.fn || null,
			fd: values.fd || null,
			fp: values.fp || null,
			fpd: values.fpd || null,
			amount: amount > 0 ? amount.toFixed(2) : null,
			date: toIsoDate(values.date),
			t: values.fiscalT || null,
			n: values.fiscalN || '1',
			accountId: Number(values.accountId) > 0 ? Number(values.accountId) : null,
		};
	}

	function categoryIdForReceiptName(name: string | undefined): number | undefined {
		const haystack = (name ?? '').toLowerCase();
		let best: { id: number; length: number } | null = null;
		for (const category of categoriesData?.items ?? []) {
			if (category.type !== type || category.isDefault) {
				continue;
			}
			const words = (category.keywords ?? '')
				.split(/[,;\n]/)
				.map((word) => word.trim().toLowerCase())
				.filter(Boolean);
			const label = category.label.trim().toLowerCase();
			if (label) {
				words.push(label);
			}
			for (const word of words) {
				if (haystack.includes(word) && (best === null || word.length > best.length)) {
					best = { id: category.id, length: word.length };
				}
			}
		}
		if (best) {
			return best.id;
		}
		return (categoriesData?.items ?? []).find(
			(category) => category.type === type && category.isDefault,
		)?.id;
	}

	function applyReceiptItems(
		items: FnsReceiptItem[],
		ticket: Record<string, unknown>,
	) {
		if (items.length) {
			form.setFieldValue(
				'items',
				items.map((item) => {
					const name = item.itemName || item.name || '';
					return {
						itemId: item.itemId ?? 0,
						name,
						itemName: name,
						categoryId: item.categoryId ?? categoryIdForReceiptName(name),
						source: 'receipt' as const,
						quantity: item.quantity,
						price: item.price,
					};
				}),
			);
		}
		setReceiptJson(ticket);
		setReceiptOpen(true);
		setItemsOpen(true);
	}

	async function handleCheckReceipt() {
		if (receiptJson || transactionData?.hasReceipt) {
			return;
		}
		if (!fnsCredentialsQuery.data?.configured) {
			notification.error('ФНС', 'Сначала подтвердите телефон в настройках ФНС');
			return;
		}
		try {
			const payload = buildReceiptPayload();
			const result = id
				? await fetchReceiptMutation.mutateAsync({ transactionId: id, payload })
				: await previewReceiptMutation.mutateAsync(payload);
			applyReceiptItems(result.items ?? [], result.ticket);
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
			const amount = Number(values.amount).toFixed(2);
			payload.isManualAmount = true;
			payload.amount = amount;
			payload.fn = values.fn || null;
			payload.fpd = values.fpd || null;
			payload.fp = values.fp || null;
			payload.fd = values.fd || null;
			payload.mcc = values.mcc.trim() || null;

			const fallbackCategoryId = values.categoryId
				? Number(values.categoryId)
				: categoryOptions.find((option) => option.isDefault)?.value
					? Number(categoryOptions.find((option) => option.isDefault)?.value)
					: null;
			payload.items = values.items
				.filter(
					(item) =>
						item.categoryId ||
						item.itemId > 0 ||
						Boolean(item.name?.trim() || item.itemName?.trim()),
				)
				.map((item) => {
					const name = item.name?.trim() || item.itemName?.trim() || '';
					const categoryId =
						item.categoryId ??
						categoryIdForReceiptName(name) ??
						fallbackCategoryId;
					return {
						itemId: item.itemId,
						categoryId,
						source: item.source ?? 'manual',
						name,
						itemName: item.itemName,
						quantity: item.quantity,
						price: Number(item.price).toFixed(2),
						sum: item.sum ?? Number(item.price || 0).toFixed(2),
					};
				});
			if (payload.items.length === 0) {
				const article =
					categoryOptions.find((option) => option.value === values.categoryId)?.label ??
					'';
				payload.items = [
					{
						itemId: 0,
						categoryId: fallbackCategoryId,
						source: 'manual',
						name: article,
						itemName: article,
						quantity: '1',
						price: amount,
						sum: amount,
					},
				];
			}
			if (receiptJson && !transactionData?.hasReceipt) {
				payload.receiptJson = receiptJson;
			}
			const receiptQr = buildFiscalQr({
				fn: values.fn,
				fd: values.fd,
				fp: values.fp,
				fpd: values.fpd,
				amount: values.amount,
				date: values.date,
				t: values.fiscalT,
				n: values.fiscalN,
			});
			if (receiptQr) {
				payload.receiptQr = receiptQr;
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
			} else if (!stay && result.id) {
				notifications.show({
					title: type === 'income' ? 'Доход сохранён' : 'Расход сохранён',
					message: 'Отменить',
					color: 'green',
					autoClose: 8000,
					onClick: () => {
						void requestTransactionDelete(result.id);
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
			const error = getErrorMessage(e, 'Не удалось сохранить операцию');
			notification.error('Ошибка', error);
		}
	}

	const loading = createMutation.isPending || updateMutation.isPending;
	const receiptLoading =
		previewReceiptMutation.isPending || fetchReceiptMutation.isPending;
	const fnsConfigured = Boolean(fnsCredentialsQuery.data?.configured);
	const hasReceipt = Boolean(receiptJson) || Boolean(transactionData?.hasReceipt);
	const lineTotal = sumExpenseLineAmounts(form.values.items);
	const amountDiscrepancy = getManualAmountDiscrepancy(
		form.values.amount,
		form.values.items,
	);
	const accountIdProps = form.getInputProps('accountId');
	const categoryIdProps = form.getInputProps('categoryId');
	const currencyLabel =
		(accountsData?.items ?? []).find((account) => String(account.id) === form.values.accountId)
			?.currency || '₽';
	const receiptStatus = hasReceipt ? 'позиции загружены' : form.values.fn ? 'QR прочитан' : 'нет чека';

	const operationFields = (
		<Stack gap="xs">
			<NumberInput
				label="Сумма"
				size="lg"
				min={0}
				{...moneyInputProps}
				{...form.getInputProps('amount')}
				required
				w="100%"
				ref={amountInputRef}
				data-autofocus
				rightSection={<Text size="sm">{currencyLabel}</Text>}
				rightSectionWidth={48}
			/>
			<AccountSelect
				label="Счёт"
				data={accountOptions}
				{...accountIdProps}
				required
				placeholder={
					isAccountsLoading && !accountOptions.length ? 'Загрузка…' : 'Выберите счёт'
				}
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
			<CategoryTreePicker
				label="Статья"
				data={categoryOptions}
				value={form.values.categoryId}
				onChange={(val) => form.setFieldValue('categoryId', val)}
				required
				disabled={accountId <= 0}
				placeholder={accountId <= 0 ? 'Сначала выберите счёт' : 'Без категории'}
				error={categoryIdProps.error}
			/>
			<DateTimePicker
				label="Дата"
				{...form.getInputProps('date')}
				onChange={(value) => {
					const parsed = value ? dayjs(value) : null;
					form.setFieldValue('date', parsed?.isValid() ? parsed.toDate() : null);
				}}
				required
				w="100%"
			/>
			<Group gap="xs">
				<Button type="button" size="xs" variant="light" onClick={() => form.setFieldValue('date', new Date())}>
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
			<TextInput label="Комментарий" {...form.getInputProps('comment')} w="100%" />
			{isExpense && form.values.items.length > 0 && amountDiscrepancy !== 0 ? (
				<Text size="sm" c="yellow.8">
					Сумма позиций {formatMoney(lineTotal, currencyLabel)} · введено {formatMoney(Number(form.values.amount) || 0, currencyLabel)}.
					Расхождение {formatMoney(amountDiscrepancy, currencyLabel)} — в учёт пойдёт введённая сумма.
				</Text>
			) : null}
		</Stack>
	);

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
					<Text span component={Link} to="/settings?section=receipts" c="blue">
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
		<Group gap="xs" justify="space-between" wrap="wrap">
			<Button type="button" variant="subtle" px={0} onClick={() => setReceiptOpen(true)}>
				Чек ▸ {receiptStatus}
			</Button>
			<Group gap="xs">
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
		</Group>
	);

	return (
		<>
			<form id="transaction-form" className={classes.form} onSubmit={form.onSubmit((values) => handleSubmit(values))}>
				<Stack maw={640}>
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
									currency={currencyLabel}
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
					{receiptJson ? JSON.stringify(receiptJson, null, 2) : ''}
				</Code>
			</Modal>
		</>
	);
}
