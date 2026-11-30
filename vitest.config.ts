import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['test/**/*.test.ts'],
		// Some tests run real git and node processes.
		testTimeout: 15_000
	}
});
