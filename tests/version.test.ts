import { expect, test } from 'vite-plus/test';
import { version } from '../src/version.ts';

test('version', () => {
	expect(version).toMatch(/^\d+\.\d+\.\d+/);
});
