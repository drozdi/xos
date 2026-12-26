export interface FiscalQrFields {
	fn?: string | null;
	fd?: string | null;
	fp?: string | null;
	fpd?: string | null;
	amount?: string | number | null;
	date?: Date | string | null;
	t?: string | null;
	n?: string | number | null;
}

function digits(value: string | null | undefined): string {
	return (value ?? '').replace(/\D+/g, '');
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

function formatLocalFiscalT(date: Date): string {
	return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function fiscalTime(fields: FiscalQrFields): string | null {
	const raw = (fields.t ?? '').trim();
	if (/^\d{8}T\d{4}(\d{2})?$/.test(raw)) {
		return raw;
	}

	if (fields.date instanceof Date && !Number.isNaN(fields.date.getTime())) {
		return formatLocalFiscalT(fields.date);
	}

	if (typeof fields.date === 'string' && fields.date.trim()) {
		const parsed = new Date(fields.date);
		if (!Number.isNaN(parsed.getTime())) {
			return formatLocalFiscalT(parsed);
		}
	}

	return null;
}

function operationType(value: string | number | null | undefined): string {
	const n = String(value ?? '').trim();
	return n === '1' || n === '2' || n === '3' || n === '4' ? n : '1';
}

export function buildFiscalQr(fields: FiscalQrFields): string | null {
	const fn = digits(fields.fn);
	const fd = digits(fields.fd);
	const fp = digits((fields.fpd ?? '') || (fields.fp ?? ''));
	if (!fn || !fd || !fp) {
		return null;
	}

	if (fields.amount === null || fields.amount === undefined || fields.amount === '') {
		return null;
	}

	const normalized = String(fields.amount).replace(',', '.').trim();
	const amount = Number(normalized);
	if (!Number.isFinite(amount) || amount <= 0) {
		return null;
	}

	const t = fiscalTime(fields);
	if (!t) {
		return null;
	}

	return `t=${t}&s=${amount.toFixed(2)}&fn=${fn}&i=${fd}&fp=${fp}&n=${operationType(fields.n)}`;
}
