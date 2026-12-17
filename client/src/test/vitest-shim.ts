type GlobalVitest = typeof globalThis & {
	describe: unknown;
	it: unknown;
	test: unknown;
	expect: unknown;
	vi: unknown;
	beforeEach: unknown;
	afterEach: unknown;
	beforeAll: unknown;
	afterAll: unknown;
};

function read<K extends keyof GlobalVitest>(name: K): GlobalVitest[K] {
	const value = (globalThis as GlobalVitest)[name];
	if (value == null) {
		throw new Error(`Глобальный ${String(name)} из Vitest ещё не готов`);
	}
	return value;
}

export const describe = read('describe');
export const it = read('it');
export const test = read('test');
export const expect = read('expect');
export const vi = read('vi');
export const beforeEach = read('beforeEach');
export const afterEach = read('afterEach');
export const beforeAll = read('beforeAll');
export const afterAll = read('afterAll');
