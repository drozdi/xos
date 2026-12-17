/// <reference types="vitest/globals" />
import { cleanup } from '@testing-library/react';
import * as matchers from '@testing-library/jest-dom/matchers';
import { expect } from 'vitest';

expect.extend(matchers);

afterEach(() => {
	cleanup();
});
