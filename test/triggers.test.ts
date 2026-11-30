import { describe, expect, it } from 'vitest';
import {
	classifyFile,
	matchTriggers,
	type ChangedFile,
	type Changes,
	type Triggers
} from '../lib/triggers.ts';

const triggers = (input: Partial<Triggers>): Triggers => ({
	always: false,
	paths: [],
	addedLines: [],
	fileKinds: [],
	...input
});

const changes = (
	paths: ReadonlyArray<string | ChangedFile>,
	addedLines: Record<string, ReadonlyArray<string>> = {}
): Changes => ({
	files: paths.map((path) => (typeof path === 'string' ? { path, status: 'modified' } : path)),
	addedLines
});

describe('classifyFile', () => {
	it.each([
		['src/index.ts', ['source']],
		['src/App.tsx', ['ui', 'source']],
		['src/routes/+page.svelte', ['ui', 'source']],
		['styles/main.css', ['ui']],
		['src/git.test.ts', ['test']],
		['src/__tests__/a.js', ['test']],
		['pkg/server_test.go', ['test']],
		['tests/test_api.py', ['test']],
		['README.md', ['docs']],
		['docs/diagram.png', ['docs']],
		['LICENSE', ['docs']],
		['packages/cli/package.json', ['deps']],
		['pnpm-lock.yaml', ['deps']],
		['requirements-dev.txt', ['deps']],
		['tsconfig.json', ['config']],
		['.github/workflows/ci.yml', ['config']],
		['vitest.config.ts', ['config']],
		['.env.example', ['config']],
		['Dockerfile', ['config']],
		['assets/logo.png', []]
	] as const)('%s → %j', (path, kinds) => {
		expect(classifyFile(path)).toEqual(kinds);
	});
});

describe('matchTriggers', () => {
	it('gives one reason per matching trigger', () => {
		const all = triggers({
			always: true,
			paths: ['src/auth/**', '**/*.sql'],
			addedLines: ['\\beval\\(', 'TODO'],
			fileKinds: ['deps', 'ui']
		});
		const change = changes(['src/auth/session.ts', 'package.json', 'db/schema.sql'], {
			'src/auth/session.ts': ['const x = eval(input);']
		});
		expect(matchTriggers(all, change)).toEqual([
			'always',
			'path src/auth/**',
			'path **/*.sql',
			'added line /\\beval\\(/',
			'kind deps'
		]);
	});

	it('matches nothing when no trigger applies', () => {
		const t = triggers({ paths: ['src/auth/**'], addedLines: ['eval\\('], fileKinds: ['ui'] });
		expect(matchTriggers(t, changes(['src/index.ts'], { 'src/index.ts': ['ok'] }))).toEqual([]);
	});

	it('ignores the added lines of docs files', () => {
		const t = triggers({ addedLines: ['secret'] });
		expect(
			matchTriggers(t, changes(['README.md'], { 'README.md': ['Keep it secret.'] }))
		).toEqual([]);
		expect(
			matchTriggers(t, changes(['src/a.ts'], { 'src/a.ts': ['const secret = 1;'] }))
		).toEqual(['added line /secret/']);
	});

	it('matches the old path of a rename', () => {
		const renamed = {
			path: 'src/login/session.ts',
			status: 'renamed',
			oldPath: 'src/auth/session.ts'
		};
		expect(matchTriggers(triggers({ paths: ['src/auth/**'] }), changes([renamed]))).toEqual([
			'path src/auth/**'
		]);
	});

	it('needs an explicit pattern for dot-directories', () => {
		const change = changes(['.github/workflows/ci.yml']);
		expect(matchTriggers(triggers({ paths: ['**/*.yml'] }), change)).toEqual([]);
		expect(matchTriggers(triggers({ paths: ['.github/**'] }), change)).toEqual([
			'path .github/**'
		]);
	});
});
