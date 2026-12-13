import { defineConfig } from 'vite-plus';

export default defineConfig({
	staged: {
		'*': 'vp check --fix',
	},
	pack: {
		entry: ['src/cli.ts'],
		platform: 'node',
		dts: false,
	},
	lint: {
		options: {
			typeAware: true,
			typeCheck: true,
		},
	},
	fmt: {
		printWidth: 100,
		quoteProps: 'consistent',
		singleQuote: true,
		sortImports: { newlinesBetween: false },
		sortPackageJson: { sortScripts: true },
		useTabs: true,
	},
});
