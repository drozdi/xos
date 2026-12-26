import { describe, expect, it } from 'vitest';

import {
	calculateExpenseAmount,
	getManualAmountDiscrepancy,
	sumExpenseLineAmounts,
} from './negative-balance';

const lines = [
	{ quantity: '1', price: '40' },
	{ quantity: '1', price: '50' },
];

describe('expense line amounts', () => {
	it('shows line total 90 and discrepancy 10 against manual 100', () => {
		expect(sumExpenseLineAmounts(lines)).toBe(90);
		expect(getManualAmountDiscrepancy(100, lines)).toBe(10);
		expect(calculateExpenseAmount(100, true, lines)).toBe(100);
	});

	it('keeps calculateExpenseAmount on the line total without a manual amount', () => {
		expect(calculateExpenseAmount(100, false, lines)).toBe(90);
		expect(calculateExpenseAmount(0, false, lines)).toBe(90);
	});

	it('rounds line totals and discrepancy to kopecks', () => {
		const kopeckLines = [{ quantity: '1', price: '10.005' }];

		expect(sumExpenseLineAmounts(kopeckLines)).toBe(10.01);
		expect(getManualAmountDiscrepancy(10, kopeckLines)).toBe(-0.01);
		expect(sumExpenseLineAmounts([{ quantity: '3', price: '0.10' }])).toBe(
			0.3,
		);
	});
});
