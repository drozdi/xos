import {
	useAccountsQuery,
	useEnumsTypeAccount,
} from '@inccom/entities/account';
import {
	useTransactionItemSearchInfiniteQuery,
	type ITransactionItemSearchHit,
} from '@inccom/entities/transaction-item';
import { Template } from '@inccom/layouts';
import { useBreakpoint } from '@inccom/shared/hooks';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import { parseAccountIdParam } from '@inccom/shared/lib/transaction-url';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { formatMoney } from '@inccom/shared/utils/number-format';
import {
	Alert,
	Box,
	Button,
	CloseButton,
	Group,
	Loader,
	Paper,
	SegmentedControl,
	Stack,
	Text,
	TextInput,
	UnstyledButton,
} from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useDebouncedCallback } from '@mantine/hooks';
import dayjs from 'dayjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TbSearch } from 'react-icons/tb';
import { Link, useSearchParams } from 'react-router-dom';

const SEARCH_DEBOUNCE_MS = 400;

type SearchKind = 'all' | 'expense' | 'income';

function readKind(value: string | null): SearchKind {
	return value === 'expense' || value === 'income' ? value : 'all';
}

function pluralPositions(count: number): string {
	const mod10 = count % 10;
	const mod100 = count % 100;
	if (mod10 === 1 && mod100 !== 11) {
		return 'позиция';
	}
	if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
		return 'позиции';
	}
	return 'позиций';
}

function formatQuantity(value: string): string {
	const amount = Number(value);
	if (!Number.isFinite(amount)) {
		return value;
	}
	return amount.toLocaleString('ru-RU', { maximumFractionDigits: 3 });
}

function formatItemTitle(item: ITransactionItemSearchHit): string {
	let title = item.displayName;
	if (item.quantity) {
		title += ` × ${formatQuantity(item.quantity)}`;
	}
	if (item.price) {
		title += ` × ${formatMoney(item.price, item.currency)}`;
	}
	return title;
}

function formatItemMeta(item: ITransactionItemSearchHit): string {
	const parts = [
		item.transactionDate ? dayjs(item.transactionDate).format('DD.MM.YYYY') : null,
		item.accountName,
		item.sellerName?.trim() || item.comment?.trim() || null,
		`операция ${formatMoney(item.transactionAmount, item.currency)}`,
	];
	return parts.filter(Boolean).join(' · ');
}

function isKeywordOnly(item: ITransactionItemSearchHit): boolean {
	return (
		item.matchedIn.includes('keyword') &&
		!item.matchedIn.includes('name') &&
		!item.matchedIn.includes('product') &&
		!item.matchedIn.includes('category')
	);
}

export function SearchPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const inputRef = useRef<HTMLInputElement>(null);
	const urlQ = searchParams.get('q') ?? '';
	const urlKeyRef = useRef(urlQ);
	const [qDraft, setQDraft] = useState(urlQ);
	const isMobile = useBreakpoint('sm');

	const { data: accountsData, isLoading: isAccountsLoading } = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const accountOptions = useMemo(
		() => buildAccountSelectOptions(accountsData?.items ?? [], accountTypes.findLabelByCode),
		[accountsData?.items, accountTypes.findLabelByCode],
	);

	const accountParam = searchParams.get('account');
	const selectedAccountId =
		parseAccountIdParam(accountParam) !== undefined ? String(parseAccountIdParam(accountParam)) : null;
	const from = searchParams.get('from');
	const to = searchParams.get('to');
	const presetParam = searchParams.get('preset');
	const kind = readKind(searchParams.get('kind'));
	const appliedQ = urlQ.trim();

	const writeParams = (patch: Record<string, string | null>) => {
		setSearchParams(
			(current) => {
				const next = new URLSearchParams(current);
				for (const [key, value] of Object.entries(patch)) {
					if (value) {
						next.set(key, value);
					} else {
						next.delete(key);
					}
				}
				return next;
			},
			{ replace: true },
		);
	};

	const writeQ = useDebouncedCallback((value: string) => {
		urlKeyRef.current = value;
		writeParams({ q: value.trim() ? value : null });
	}, SEARCH_DEBOUNCE_MS);

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	useEffect(() => {
		if (urlQ === urlKeyRef.current) {
			return;
		}
		urlKeyRef.current = urlQ;
		writeQ.cancel();
		setQDraft(urlQ);
	}, [urlQ, writeQ]);

	const todayStr = dayjs().format('YYYY-MM-DD');
	const monthStart = dayjs().startOf('month').format('YYYY-MM-DD');
	const monthEnd = dayjs().endOf('month').format('YYYY-MM-DD');
	const previousMonth = dayjs().subtract(1, 'month');
	const prevStart = previousMonth.startOf('month').format('YYYY-MM-DD');
	const prevEnd = previousMonth.endOf('month').format('YYYY-MM-DD');
	const activePreset = (() => {
		if (!from && !to && presetParam !== 'custom') {
			return 'all';
		}
		if (presetParam) {
			return presetParam;
		}
		if (from === todayStr && to === todayStr) {
			return 'today';
		}
		if (from === monthStart && to === monthEnd) {
			return 'month';
		}
		if (from === prevStart && to === prevEnd) {
			return 'prev';
		}
		return 'custom';
	})();

	const applyPreset = (value: string) => {
		const now = dayjs();
		if (value === 'custom') {
			writeParams({ preset: 'custom' });
			return;
		}
		if (value === 'all') {
			writeParams({ preset: null, from: null, to: null });
			return;
		}
		if (value === 'today') {
			writeParams({
				preset: 'today',
				from: now.format('YYYY-MM-DD'),
				to: now.format('YYYY-MM-DD'),
			});
			return;
		}
		if (value === 'month') {
			writeParams({
				preset: 'month',
				from: now.startOf('month').format('YYYY-MM-DD'),
				to: now.endOf('month').format('YYYY-MM-DD'),
			});
			return;
		}
		const previous = now.subtract(1, 'month');
		writeParams({
			preset: 'prev',
			from: previous.startOf('month').format('YYYY-MM-DD'),
			to: previous.endOf('month').format('YYYY-MM-DD'),
		});
	};

	const searchParamsForQuery = useMemo(
		() => ({
			q: appliedQ,
			...(selectedAccountId ? { account: Number(selectedAccountId) } : {}),
			...(kind === 'expense' || kind === 'income' ? { kind } : {}),
			...(from ? { dateFrom: dayjs(from).startOf('day').toISOString() } : {}),
			...(to ? { dateTo: dayjs(to).endOf('day').toISOString() } : {}),
		}),
		[appliedQ, selectedAccountId, kind, from, to],
	);

	const searchQuery = useTransactionItemSearchInfiniteQuery(
		searchParamsForQuery,
		appliedQ.length > 0,
	);
	const firstPage = searchQuery.data?.pages[0];
	const items = searchQuery.data?.pages.flatMap((page) => page.items) ?? [];
	const total = firstPage?.total ?? 0;
	const totals = firstPage?.totals;

	const journalHref = (() => {
		const params = new URLSearchParams();
		if (appliedQ) {
			params.set('q', appliedQ);
		}
		if (selectedAccountId) {
			params.set('account', selectedAccountId);
		}
		if (from) {
			params.set('from', from);
		}
		if (to) {
			params.set('to', to);
		}
		if (presetParam) {
			params.set('preset', presetParam);
		}
		if (kind === 'expense' || kind === 'income') {
			params.set('kind', kind);
		}
		const query = params.toString();
		return query ? `/journal?${query}` : '/journal';
	})();

	return (
		<>
			<Template.Title>Поиск по позициям</Template.Title>
			<Stack gap="md" maw={960} mx="auto">
				<Stack gap="sm">
					<Group gap="sm" align="flex-end" wrap="wrap">
						<TextInput
							ref={inputRef}
							placeholder="Товар или статья"
							value={qDraft}
							onChange={(event) => {
								const value = event.currentTarget.value;
								setQDraft(value);
								writeQ(value);
							}}
							leftSection={<TbSearch size={16} />}
							rightSection={
								qDraft ? (
									<CloseButton
										size="sm"
										aria-label="Очистить поиск"
										onClick={() => {
											writeQ.cancel();
											urlKeyRef.current = '';
											setQDraft('');
											writeParams({ q: null });
										}}
									/>
								) : null
							}
							w={{ base: '100%', sm: undefined }}
							style={{ flex: isMobile ? undefined : '1 1 240px' }}
						/>
						<AccountSelect
							data={accountOptions}
							value={selectedAccountId}
							onChange={(value) =>
								writeParams({
									account: value && Number(value) > 0 ? value : null,
								})
							}
							clearable
							disabled={isAccountsLoading || accountOptions.length === 0}
							placeholder="Все счета"
							w={{ base: '100%', sm: 280 }}
						/>
					</Group>
					<Group gap="xs" wrap="wrap">
						{[
							{ value: 'today', label: 'Сегодня' },
							{ value: 'month', label: 'Этот месяц' },
							{ value: 'prev', label: 'Прошлый месяц' },
							{ value: 'all', label: 'Всё время' },
							{ value: 'custom', label: 'Свой период' },
						].map((item) => (
							<Button
								key={item.value}
								size="xs"
								variant={activePreset === item.value ? 'filled' : 'default'}
								onClick={() => applyPreset(item.value)}
							>
								{item.label}
							</Button>
						))}
					</Group>
					{activePreset === 'custom' ? (
						<Group gap="xs" wrap="wrap">
							<DatePickerInput
								aria-label="С"
								placeholder="С"
								clearable
								value={from}
								onChange={(value) => writeParams({ from: value, preset: 'custom' })}
								w={{ base: 'calc(50% - 6px)', sm: 160 }}
							/>
							<DatePickerInput
								aria-label="По"
								placeholder="По"
								clearable
								value={to}
								onChange={(value) => writeParams({ to: value, preset: 'custom' })}
								w={{ base: 'calc(50% - 6px)', sm: 160 }}
							/>
						</Group>
					) : null}
					<SegmentedControl
						size="xs"
						value={kind}
						onChange={(value) =>
							writeParams({ kind: value === 'all' ? null : value })
						}
						data={[
							{ value: 'all', label: 'Все' },
							{ value: 'expense', label: 'Расходы' },
							{ value: 'income', label: 'Доходы' },
						]}
					/>
				</Stack>

				{!appliedQ ? (
					<Text c="dimmed" ta="center">
						Введите название товара или статьи
					</Text>
				) : searchQuery.isError && !searchQuery.data ? (
					<Alert color="red" title="Не удалось выполнить поиск">
						<Stack gap="sm">
							<Text size="sm">{getErrorMessage(searchQuery.error)}</Text>
							<Button
								variant="light"
								w="fit-content"
								onClick={() => void searchQuery.refetch()}
							>
								Повторить
							</Button>
						</Stack>
					</Alert>
				) : searchQuery.isPending && !searchQuery.data ? (
					<Loader size="sm" />
				) : total === 0 ? (
					<Stack gap="sm" align="center">
						<Text c="dimmed">Ничего не найдено</Text>
						<Button component={Link} to={journalHref} variant="light">
							Искать в журнале
						</Button>
					</Stack>
				) : (
					<Stack gap="sm">
						<Stack gap={4}>
							<Text size="sm">
								Найдено {total} {pluralPositions(total)}
							</Text>
							{(totals?.byCurrency ?? []).map((row) => {
								const parts: string[] = [];
								if (Number(row.expense) > 0) {
									parts.push(`Расходы −${formatMoney(row.expense, row.currency)}`);
								}
								if (Number(row.income) > 0) {
									parts.push(`Доходы +${formatMoney(row.income, row.currency)}`);
								}
								return parts.length ? (
									<Text key={row.currency} size="sm">
										{parts.join(' · ')}
									</Text>
								) : null;
							})}
						</Stack>
						<Paper radius="md" withBorder>
							{items.map((item, index) => {
								const expense = item.transactionType === 'expense';
								return (
									<UnstyledButton
										key={item.id}
										component={Link}
										to={`/operation/${item.transactionId}/edit`}
										display="block"
										w="100%"
										px="md"
										py="sm"
										style={{
											borderTop:
												index === 0
													? undefined
													: '1px solid var(--mantine-color-gray-2)',
										}}
									>
										<Group wrap="nowrap" align="flex-start" gap="sm">
											<Box style={{ flex: 1, minWidth: 0 }}>
												<Text fw={600} lineClamp={1}>
													{formatItemTitle(item)}
												</Text>
												<Text size="xs" c="dimmed" lineClamp={1}>
													{formatItemMeta(item)}
												</Text>
												<Text size="xs" lineClamp={1}>
													Статья: {item.categoryName}
													{isKeywordOnly(item) ? ' · по ключевому слову' : ''}
												</Text>
											</Box>
											<Text
												fw={600}
												c={expense ? 'red' : 'green'}
												style={{ whiteSpace: 'nowrap' }}
											>
												{expense ? '−' : '+'}
												{formatMoney(item.sum, item.currency)}
											</Text>
										</Group>
									</UnstyledButton>
								);
							})}
						</Paper>
						{searchQuery.hasNextPage ? (
							<Button
								variant="light"
								loading={searchQuery.isFetchingNextPage}
								onClick={() => void searchQuery.fetchNextPage()}
							>
								Показать ещё
							</Button>
						) : null}
					</Stack>
				)}
			</Stack>
		</>
	);
}
