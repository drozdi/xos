const balanceFormatOptions: Intl.NumberFormatOptions = {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
};

/** Формат баланса: тысячи через пробел, дробная часть через запятую (10 000,00) */
export function formatBalance(amount: number | string | null | undefined = 0): string {
	if (amount == null || amount === '') {
		return '0,00';
	}
	const value = typeof amount === 'string' ? Number(amount) : amount;
	if (!Number.isFinite(value)) {
		return '0,00';
	}
	return value.toLocaleString('ru-RU', balanceFormatOptions);
}

/** Сумма в денежном формате с валютой: 100,99 RUB */
export function formatMoney(
	amount: number | string | null | undefined = 0,
	currency?: string | null,
): string {
	const formatted = formatBalance(amount);
	const code = currency?.trim();
	return code ? `${formatted} ${code}` : formatted;
}

export const numberFormat = formatBalance;

export const balanceInputProps = {
	thousandSeparator: ' ',
	decimalSeparator: ',',
	decimalScale: 2,
	fixedDecimalScale: false,
} as const;

export const moneyInputProps = {
	...balanceInputProps,
	fixedDecimalScale: true,
} as const;
