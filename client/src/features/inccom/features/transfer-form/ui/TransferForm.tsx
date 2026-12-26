import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import {
	useTransferCreate,
	useTransferQuery,
	useTransferUpdate,
	type ITransfer,
	type ITransferPayload,
} from '@inccom/entities/transfer';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { Template } from '@inccom/layouts';
import type { OperationDraft } from '@inccom/shared/lib/transaction-url';
import { requestTransferDelete } from '@inccom/entities/transfer';
import { notification } from '@inccom/shared/notification';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import {
	buildAccountSelectOptions,
	type AccountSelectOption,
} from '@inccom/shared/lib/format-account-select-label';
import {
	confirmNegativeBalance,
	getBalanceAfterDebit,
	willBalanceGoNegative,
} from '@inccom/shared/lib/negative-balance';
import { moneyInputProps } from '@inccom/shared/utils/number-format';
import { getErrorMessage } from '@inccom/shared/utils/error';
import {
	Button,
	NumberInput,
	Select,
	Stack,
	TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { DateTimePicker } from '@mantine/dates';
import dayjs from 'dayjs';
import { isNotEmpty, useForm } from '@mantine/form';
import { useEffect, useMemo, useRef } from 'react';

interface TransferFormValues {
	fromAccountId: string | null;
	toAccountId: string | null;
	outgoingCategoryId: string | null;
	incomingCategoryId: string | null;
	amount: number | string;
	date: Date | null;
	comment: string;
}

interface TransferAccountOption extends AccountSelectOption {
	currency: string;
}

interface TransferFormProps {
	id?: ITransfer['id'];
	defaultFromAccountId?: number;
	seed?: OperationDraft | null;
	onDraft?: (draft: OperationDraft) => void;
	onSuccess?: (transfer: ITransfer) => void;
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

export function TransferForm({
	id,
	defaultFromAccountId,
	seed,
	onDraft,
	onSuccess,
}: TransferFormProps) {
	const form = useForm<TransferFormValues>({
		initialValues: {
			fromAccountId: seed
				? seed.accountId
				: defaultFromAccountId
					? String(defaultFromAccountId)
					: null,
			toAccountId: null,
			outgoingCategoryId: null,
			incomingCategoryId: null,
			amount: seed?.amount ?? 0,
			date: seed?.date ?? new Date(),
			comment: seed?.comment ?? '',
		},
		validate: {
			fromAccountId: isNotEmpty('Выберите счёт списания'),
			toAccountId: isNotEmpty('Выберите счёт зачисления'),
			amount: (value) => (Number(value) > 0 ? null : 'Укажите сумму'),
			date: (value) => (value ? null : 'Укажите дату'),
		},
	});

	const amountInputRef = useRef<HTMLInputElement>(null);
	const { data: accountsData, isLoading: isAccountsLoading } = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const { data: transferData } = useTransferQuery(id);
	const createMutation = useTransferCreate();
	const updateMutation = useTransferUpdate();

	useEffect(() => {
		onDraft?.({
			accountId: form.values.fromAccountId,
			amount: form.values.amount,
			date: form.values.date,
			comment: form.values.comment,
		});
	}, [
		form.values.fromAccountId,
		form.values.amount,
		form.values.date,
		form.values.comment,
		onDraft,
	]);

	useEffect(() => {
		if (id) {
			return;
		}
		const timer = window.setTimeout(() => {
			amountInputRef.current?.focus();
			amountInputRef.current?.select();
		}, 0);
		return () => window.clearTimeout(timer);
	}, [id]);

	const accounts = accountsData?.items ?? [];
	const fromAccountId = form.values.fromAccountId;
	const toAccountId = form.values.toAccountId;
	const fromAccountIdNum = fromAccountId ? Number(fromAccountId) : 0;
	const toAccountIdNum = toAccountId ? Number(toAccountId) : 0;
	const { data: fromCategoriesData, isFetching: isFromCategoriesFetching } =
		useTransactionCategoriesQuery(
			{ accountId: fromAccountIdNum, limit: 2000, offset: 0 },
			{ enabled: fromAccountIdNum > 0 },
		);
	const { data: toCategoriesData, isFetching: isToCategoriesFetching } =
		useTransactionCategoriesQuery(
			{ accountId: toAccountIdNum, limit: 2000, offset: 0 },
			{ enabled: toAccountIdNum > 0 },
		);

	const accountOptions = useMemo<TransferAccountOption[]>(
		() =>
			buildAccountSelectOptions(accounts, accountTypes.findLabelByCode).map(
				(option, index) => ({
					...option,
					currency: accounts[index]?.currency ?? '',
				}),
			),
		[accounts, accountTypes.findLabelByCode],
	);

	const fromCurrency = accounts.find(
		(account) => String(account.id) === fromAccountId,
	)?.currency;

	const fromAccountOptions = useMemo(
		() => accountOptions.filter((option) => option.value !== toAccountId),
		[accountOptions, toAccountId],
	);

	const toAccountOptions = useMemo(() => {
		return accountOptions.filter((option) => {
			if (option.value === fromAccountId) {
				return false;
			}
			if (!fromCurrency) {
				return true;
			}
			return option.currency === fromCurrency;
		});
	}, [accountOptions, fromAccountId, fromCurrency]);

	const categoryOptionsByType = (
		items: ICategory[] | undefined,
		type: 'expense' | 'income',
	) =>
		(items ?? [])
			.filter((category) => category.type === type)
			.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label))
			.map((category) => ({
				value: String(category.id),
				label: category.label,
			}));

	const outgoingCategoryOptions = useMemo(
		() => categoryOptionsByType(fromCategoriesData?.items, 'expense'),
		[fromCategoriesData?.items],
	);

	const incomingCategoryOptions = useMemo(
		() => categoryOptionsByType(toCategoriesData?.items, 'income'),
		[toCategoriesData?.items],
	);

	useEffect(() => {
		if (id && transferData?.id) {
			form.setValues({
				fromAccountId: String(transferData.fromAccountId),
				toAccountId: String(transferData.toAccountId),
				outgoingCategoryId: transferData.outgoingCategoryId
					? String(transferData.outgoingCategoryId)
					: null,
				incomingCategoryId: transferData.incomingCategoryId
					? String(transferData.incomingCategoryId)
					: null,
				amount: Number(transferData.amount),
				date: toFormDate(transferData.date),
				comment: transferData.comment ?? '',
			});
			return;
		}

		if (!id && defaultFromAccountId) {
			form.setFieldValue('fromAccountId', String(defaultFromAccountId));
		}
	}, [transferData, id, defaultFromAccountId]);

	useEffect(() => {
		if (!fromAccountId || !toAccountId) {
			return;
		}

		const toAccount = accounts.find(
			(account) => String(account.id) === toAccountId,
		);

		if (toAccount && fromCurrency && toAccount.currency !== fromCurrency) {
			form.setFieldValue('toAccountId', null);
			form.setFieldValue('incomingCategoryId', null);
		}
	}, [fromAccountId, fromCurrency, toAccountId, accounts]);

	useEffect(() => {
		if (fromAccountIdNum <= 0 || isFromCategoriesFetching) {
			return;
		}

		const categoryId = form.values.outgoingCategoryId;
		if (
			categoryId &&
			!outgoingCategoryOptions.some((option) => option.value === categoryId)
		) {
			form.setFieldValue('outgoingCategoryId', null);
		}
	}, [
		fromAccountIdNum,
		isFromCategoriesFetching,
		outgoingCategoryOptions,
		form.values.outgoingCategoryId,
	]);

	useEffect(() => {
		if (toAccountIdNum <= 0 || isToCategoriesFetching) {
			return;
		}

		const categoryId = form.values.incomingCategoryId;
		if (
			categoryId &&
			!incomingCategoryOptions.some((option) => option.value === categoryId)
		) {
			form.setFieldValue('incomingCategoryId', null);
		}
	}, [
		toAccountIdNum,
		isToCategoriesFetching,
		incomingCategoryOptions,
		form.values.incomingCategoryId,
	]);

	async function handleSubmit(values: TransferFormValues) {
		if (values.fromAccountId === values.toAccountId) {
			notification.error('Ошибка', 'Счета должны отличаться');
			return;
		}

		const fromAccount = accounts.find(
			(account) => String(account.id) === values.fromAccountId,
		);
		const toAccount = accounts.find(
			(account) => String(account.id) === values.toAccountId,
		);

		if (
			fromAccount &&
			toAccount &&
			fromAccount.currency !== toAccount.currency
		) {
			notification.error(
				'Ошибка',
				'Перевод возможен только между счетами с одной валютой',
			);
			return;
		}

		const payload: ITransferPayload = {
			fromAccountId: Number(values.fromAccountId),
			toAccountId: Number(values.toAccountId),
			amount: Number(values.amount).toFixed(2),
			date: toIsoDate(values.date),
			comment: values.comment || null,
			outgoingCategoryId: values.outgoingCategoryId
				? Number(values.outgoingCategoryId)
				: null,
			incomingCategoryId: values.incomingCategoryId
				? Number(values.incomingCategoryId)
				: null,
		};

		if (fromAccount) {
			const debitAmount = Number(values.amount);
			const previousDebit =
				id && transferData?.fromAccountId === Number(values.fromAccountId)
					? Number(transferData.amount)
					: 0;

			if (willBalanceGoNegative(fromAccount.balance, debitAmount, previousDebit)) {
				const projectedBalance = getBalanceAfterDebit(
					fromAccount.balance,
					debitAmount,
					previousDebit,
				);
				const confirmed = await confirmNegativeBalance({
					accountLabel: fromAccount.label,
					projectedBalance,
				});
				if (!confirmed) {
					return;
				}
			}
		}

		try {
			const result = id
				? await updateMutation.mutateAsync({ id, ...payload })
				: await createMutation.mutateAsync(payload);

			if (!id && result.id) {
				notifications.show({
					title: 'Перевод сохранён',
					message: (
						<Button
							size="compact-xs"
							variant="subtle"
							onClick={() => void requestTransferDelete(result.id)}
						>
							Отменить
						</Button>
					),
					autoClose: 8000,
				});
			} else {
				notification.success('Перевод сохранён');
			}
			onSuccess?.(result);
		} catch (e: unknown) {
			const error = getErrorMessage(e, 'Не удалось сохранить перевод');
			notification.error('Ошибка', error);
		}
	}

	const loading = createMutation.isPending || updateMutation.isPending;
	const fromAccountProps = form.getInputProps('fromAccountId');
	const toAccountProps = form.getInputProps('toAccountId');

	return (
		<>
		<form id="transfer-form" onSubmit={form.onSubmit(handleSubmit)}>
			<Stack>
			<AccountSelect
				label="Счёт списания"
				data={fromAccountOptions}
				{...fromAccountProps}
				onChange={(value) => {
					fromAccountProps.onChange(value);
					form.setFieldValue('toAccountId', null);
					form.setFieldValue('outgoingCategoryId', null);
					form.setFieldValue('incomingCategoryId', null);
				}}
				required
				placeholder={
					isAccountsLoading && !fromAccountOptions.length
						? 'Загрузка…'
						: 'Выберите счёт'
				}
				w="100%"
			/>
			<AccountSelect
				label="Счёт зачисления"
				data={toAccountOptions}
				{...toAccountProps}
				required
				disabled={!fromAccountId}
				placeholder={
					!fromAccountId
						? 'Сначала выберите счёт списания'
						: isAccountsLoading && !toAccountOptions.length
							? 'Загрузка…'
							: fromCurrency
								? `Счета в ${fromCurrency}`
								: 'Выберите счёт'
				}
				nothingFoundMessage={
					fromCurrency
						? `Нет других счетов в валюте ${fromCurrency}`
						: 'Счета не найдены'
				}
				w="100%"
			/>
			<Select
				label="Статья списания"
				data={outgoingCategoryOptions}
				{...form.getInputProps('outgoingCategoryId')}
				searchable
				clearable
				disabled={!fromAccountId}
				placeholder={
					!fromAccountId
						? 'Сначала выберите счёт списания'
						: outgoingCategoryOptions.length
							? 'Выберите статью расхода'
							: 'Нет статей расхода'
				}
				nothingFoundMessage="Статьи не найдены"
				w="100%"
			/>
			<Select
				label="Статья зачисления"
				data={incomingCategoryOptions}
				{...form.getInputProps('incomingCategoryId')}
				searchable
				clearable
				disabled={!toAccountId}
				placeholder={
					!toAccountId
						? 'Сначала выберите счёт зачисления'
						: incomingCategoryOptions.length
							? 'Выберите статью дохода'
							: 'Нет статей дохода'
				}
				nothingFoundMessage="Статьи не найдены"
				w="100%"
			/>
			<NumberInput
				label="Сумма"
				min={0}
				ref={amountInputRef}
				data-autofocus
				rightSection={
					accounts.find((account) => String(account.id) === form.values.fromAccountId)
						?.currency || undefined
				}
				rightSectionWidth={56}
				{...form.getInputProps('amount')}
				{...moneyInputProps}
				required
				w="100%"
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
			<TextInput
				label="Комментарий"
				{...form.getInputProps('comment')}
				w="100%"
			/>
			</Stack>
		</form>
		<Template.Footer>
			<Button type="submit" form="transfer-form" size="sm" loading={loading} color="green">
				Сохранить
			</Button>
		</Template.Footer>
		</>
	);
}
