import { useExpenseMonthQuery } from '@inccom/entities/transaction';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { userDataApi } from '@/core/api/endpoints/userData';
import { formatBalance } from '@inccom/shared/utils/number-format';
import { Stack, Table, Text, TextInput } from '@mantine/core';
import dayjs from 'dayjs';
import { useEffect, useMemo, useRef, useState } from 'react';

const BUDGET_CODE = 'inccom.monthBudget';
const MAX_PLAN_BYTES = 65536;

type StoredBudget =
	| { kind: 'legacy'; total: string }
	| { kind: 'current'; total: string; categories: Record<string, string> }
	| { kind: 'other-month' }
	| { kind: 'empty' };

type PlanDraft = {
	total: string;
	categories: Record<string, string>;
	monthApplies: boolean;
};

type ExpenseFact = {
	total: number;
	uncategorized: number;
	categories: Record<string, number>;
};

const emptyFact: ExpenseFact = {
	total: 0,
	uncategorized: 0,
	categories: {},
};

function currentMonth(): string {
	return dayjs().format('YYYY-MM');
}

function parsePlanNumber(value: string): number | null {
	const trimmed = value.trim().replace(',', '.');
	if (trimmed === '') {
		return null;
	}
	const parsed = Number(trimmed);
	return Number.isFinite(parsed) ? parsed : null;
}

function readPlanInput(value: unknown): string {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return String(value);
	}
	if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value.trim().replace(',', '.')))) {
		return value.trim();
	}
	return '';
}

function readCategoryInputs(value: unknown): Record<string, string> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return {};
	}
	const inputs: Record<string, string> = {};
	for (const [key, raw] of Object.entries(value)) {
		const input = readPlanInput(raw);
		if (input !== '') {
			inputs[key] = input;
		}
	}
	return inputs;
}

function classifyStoredBudget(value: unknown, month: string): StoredBudget {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return { kind: 'legacy', total: String(value) };
	}
	if (typeof value === 'string' && readPlanInput(value) !== '') {
		return { kind: 'legacy', total: value.trim() };
	}
	if (value && typeof value === 'object' && !Array.isArray(value)) {
		const record = value as Record<string, unknown>;
		if (record.month !== month) {
			return { kind: 'other-month' };
		}
		return {
			kind: 'current',
			total: readPlanInput(record.total),
			categories: readCategoryInputs(record.categories),
		};
	}
	return { kind: 'empty' };
}

function planFromStored(stored: StoredBudget): PlanDraft {
	switch (stored.kind) {
		case 'legacy':
			return { total: stored.total, categories: {}, monthApplies: true };
		case 'current':
			return {
				total: stored.total,
				categories: stored.categories,
				monthApplies: true,
			};
		case 'other-month':
			return { total: '', categories: {}, monthApplies: false };
		case 'empty':
			return { total: '', categories: {}, monthApplies: true };
		default: {
			const unreachable: never = stored;
			return unreachable;
		}
	}
}

function categoryInputsToNumbers(inputs: Record<string, string>): Record<string, number> {
	const numbers: Record<string, number> = {};
	for (const [key, raw] of Object.entries(inputs)) {
		const parsed = parsePlanNumber(raw);
		if (parsed !== null) {
			numbers[key] = parsed;
		}
	}
	return numbers;
}

function readFactAmount(value: unknown): number {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return value;
	}
	if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
		return Number(value);
	}
	return 0;
}

function BudgetFigures({ plan, fact }: { plan: string; fact: number }) {
	const planNumber = parsePlanNumber(plan);
	if (planNumber === null) {
		return <Text size="sm">—</Text>;
	}
	const remainder = planNumber - fact;
	if (fact > planNumber) {
		return (
			<Text size="sm" c="red">
				{formatBalance(remainder)} (превышение {formatBalance(fact - planNumber)})
			</Text>
		);
	}
	return <Text size="sm">{formatBalance(remainder)}</Text>;
}

export function MonthBudget({ accountId }: { accountId?: number }) {
	const [total, setTotal] = useState('');
	const [categoryDrafts, setCategoryDrafts] = useState<Record<string, string>>({});
	const [saveError, setSaveError] = useState<string | null>(null);
	const dirtyRef = useRef(false);
	const saveSeqRef = useRef(0);
	const totalRef = useRef('');
	const categoryDraftsRef = useRef<Record<string, string>>({});
	const monthAppliesRef = useRef(true);
	const preservedCategoriesRef = useRef<Record<string, number>>({});
	const expenseCategoriesRef = useRef<ICategory[]>([]);

	const dateFrom = dayjs().startOf('month').format('YYYY-MM-DD');
	const dateTo = dayjs().endOf('month').format('YYYY-MM-DD');
	const factQuery = useExpenseMonthQuery({ accountId, dateFrom, dateTo });
	const categoryParams = useMemo(
		() =>
			accountId !== undefined && accountId > 0
				? { accountId, limit: 100, offset: 0 }
				: { limit: 100, offset: 0 },
		[accountId],
	);
	const categoriesQuery = useTransactionCategoriesQuery(categoryParams);

	const expenseCategories = useMemo(() => {
		const unique = new Map<number, ICategory>();
		for (const category of categoriesQuery.data?.items ?? []) {
			if (category.type !== 'expense' || unique.has(category.id)) {
				continue;
			}
			unique.set(category.id, category);
		}
		return [...unique.values()].sort((left, right) =>
			left.label.localeCompare(right.label, 'ru'),
		);
	}, [categoriesQuery.data]);
	expenseCategoriesRef.current = expenseCategories;

	const fact = useMemo<ExpenseFact>(() => {
		const data = factQuery.data;
		if (!data || typeof data !== 'object') {
			return emptyFact;
		}
		const categories: Record<string, number> = {};
		if (data.categories && typeof data.categories === 'object' && !Array.isArray(data.categories)) {
			for (const [key, raw] of Object.entries(data.categories)) {
				categories[key] = readFactAmount(raw);
			}
		}
		return {
			total: readFactAmount(data.total),
			uncategorized: readFactAmount(data.uncategorized),
			categories,
		};
	}, [factQuery.data]);

	useEffect(() => {
		let cancelled = false;
		void userDataApi
			.getOptional(BUDGET_CODE)
			.then((row) => {
				if (cancelled || dirtyRef.current) {
					return;
				}
				const plan = planFromStored(classifyStoredBudget(row?.value, currentMonth()));
				totalRef.current = plan.total;
				categoryDraftsRef.current = plan.categories;
				monthAppliesRef.current = plan.monthApplies;
				preservedCategoriesRef.current = plan.monthApplies
					? categoryInputsToNumbers(plan.categories)
					: {};
				setTotal(plan.total);
				setCategoryDrafts(plan.categories);
			})
			.catch(() => {
				if (!cancelled) {
					setSaveError('Не удалось прочитать план');
				}
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const persistPlan = () => {
		if (!dirtyRef.current) {
			return;
		}
		const visibleIds = new Set(expenseCategoriesRef.current.map((category) => String(category.id)));
		const categories: Record<string, number> = {};
		if (monthAppliesRef.current) {
			for (const [key, amount] of Object.entries(preservedCategoriesRef.current)) {
				if (!visibleIds.has(key)) {
					categories[key] = amount;
				}
			}
		}
		for (const category of expenseCategoriesRef.current) {
			const parsed = parsePlanNumber(categoryDraftsRef.current[String(category.id)] ?? '');
			if (parsed !== null) {
				categories[String(category.id)] = parsed;
			}
		}
		const totalNumber = parsePlanNumber(totalRef.current);
		const payload = {
			month: currentMonth(),
			total: totalNumber ?? 0,
			categories,
		};
		const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
		if (bytes > MAX_PLAN_BYTES) {
			setSaveError('План не сохранён: размер больше 64 КБ');
			return;
		}
		preservedCategoriesRef.current = categories;
		monthAppliesRef.current = true;
		dirtyRef.current = false;
		const requestId = ++saveSeqRef.current;
		void userDataApi
			.upsert({ code: BUDGET_CODE, value: payload })
			.then(() => {
				if (saveSeqRef.current === requestId) {
					setSaveError(null);
				}
			})
			.catch(() => {
				if (saveSeqRef.current !== requestId) {
					return;
				}
				dirtyRef.current = true;
				setSaveError('Не удалось сохранить план');
			});
	};

	const onTotalChange = (value: string) => {
		dirtyRef.current = true;
		totalRef.current = value;
		setTotal(value);
	};

	const onCategoryChange = (categoryId: number, value: string) => {
		dirtyRef.current = true;
		const next = { ...categoryDraftsRef.current, [String(categoryId)]: value };
		categoryDraftsRef.current = next;
		setCategoryDrafts(next);
	};

	return (
		<Stack gap="xs">
			<Text fw={500}>Бюджет месяца</Text>
			{saveError ? (
				<Text size="sm" c="red">
					{saveError}
				</Text>
			) : null}
			{factQuery.isError ? (
				<Text size="sm" c="red">
					Не удалось загрузить факт
				</Text>
			) : null}
			{categoriesQuery.isError ? (
				<Text size="sm" c="red">
					Не удалось загрузить статьи
				</Text>
			) : null}
			<Table.ScrollContainer minWidth={640}>
				<Table verticalSpacing="xs">
					<Table.Thead>
						<Table.Tr>
							<Table.Th>Статья</Table.Th>
							<Table.Th>План</Table.Th>
							<Table.Th>Факт</Table.Th>
							<Table.Th>Остаток</Table.Th>
						</Table.Tr>
					</Table.Thead>
					<Table.Tbody>
						<Table.Tr>
							<Table.Td>Всего</Table.Td>
							<Table.Td>
								<TextInput
									aria-label="План всего"
									value={total}
									onChange={(event) => onTotalChange(event.currentTarget.value)}
									onBlur={persistPlan}
									w={140}
								/>
							</Table.Td>
							<Table.Td>{formatBalance(fact.total)}</Table.Td>
							<Table.Td>
								<BudgetFigures plan={total} fact={fact.total} />
							</Table.Td>
						</Table.Tr>
						{expenseCategories.map((category) => {
							const key = String(category.id);
							const plan = categoryDrafts[key] ?? '';
							const categoryFact = fact.categories[key] ?? 0;
							return (
								<Table.Tr key={category.id}>
									<Table.Td>{category.label}</Table.Td>
									<Table.Td>
										<TextInput
											aria-label={`План ${category.label}`}
											value={plan}
											onChange={(event) =>
												onCategoryChange(category.id, event.currentTarget.value)
											}
											onBlur={persistPlan}
											w={140}
										/>
									</Table.Td>
									<Table.Td>{formatBalance(categoryFact)}</Table.Td>
									<Table.Td>
										<BudgetFigures plan={plan} fact={categoryFact} />
									</Table.Td>
								</Table.Tr>
							);
						})}
						<Table.Tr>
							<Table.Td>Без категории</Table.Td>
							<Table.Td>—</Table.Td>
							<Table.Td>{formatBalance(fact.uncategorized)}</Table.Td>
							<Table.Td>—</Table.Td>
						</Table.Tr>
					</Table.Tbody>
				</Table>
			</Table.ScrollContainer>
		</Stack>
	);
}
