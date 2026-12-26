import { describe, expect, it } from 'vitest';

import { buildFiscalQr } from './build-fiscal-qr';

describe('buildFiscalQr', () => {
	it('builds canonical fiscal QR string', () => {
		expect(
			buildFiscalQr({
				fn: '72890000',
				fd: '12345',
				fp: '1234567890',
				amount: '1250.50',
				t: '20260201T1430',
				n: '1',
			}),
		).toBe('t=20260201T1430&s=1250.50&fn=72890000&i=12345&fp=1234567890&n=1');
	});

	it('uses fpd when fp is empty', () => {
		expect(
			buildFiscalQr({
				fn: '7289-0000',
				fd: '12345',
				fpd: '1234567890',
				amount: 99.5,
				t: '20260201T143045',
			}),
		).toBe('t=20260201T143045&s=99.50&fn=72890000&i=12345&fp=1234567890&n=1');
	});

	it('returns null when fiscal fields are incomplete', () => {
		expect(
			buildFiscalQr({
				fn: '72890000',
				amount: '10.00',
				t: '20260201T1430',
			}),
		).toBeNull();
	});
});
