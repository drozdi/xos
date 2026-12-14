export function uniqueByValue<T extends { value: string }>(options: T[]): T[] {
	const seen = new Set<string>();
	const unique: T[] = [];
	for (const option of options) {
		if (seen.has(option.value)) {
			continue;
		}
		seen.add(option.value);
		unique.push(option);
	}
	return unique;
}
