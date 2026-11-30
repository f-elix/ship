import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAddedLines, reviewChanges } from '../lib/git.ts';

const repos: Array<string> = [];
afterEach(() => {
	for (const dir of repos.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const run = (cwd: string, ...args: Array<string>) =>
	execFileSync('git', args, { cwd, stdio: 'ignore' });

const tempRepo = () => {
	const dir = mkdtempSync(join(tmpdir(), 'ship-git-'));
	repos.push(dir);
	run(dir, 'init', '-q', '-b', 'main');
	run(dir, 'config', 'user.email', 'test@example.com');
	run(dir, 'config', 'user.name', 'Test');
	writeFileSync(join(dir, 'a.ts'), 'export const a = 1;\n');
	run(dir, 'add', '.');
	run(dir, 'commit', '-qm', 'init');
	return dir;
};

describe('parseAddedLines', () => {
	it('collects added lines per new path and skips deleted files', () => {
		const diff = [
			'+++ b/src/a.ts',
			'@@ -1,0 +1,2 @@',
			'+one',
			'+two',
			'+++ /dev/null',
			'@@ -1 +0,0 @@',
			'-gone'
		].join('\n');
		expect(parseAddedLines(diff)).toEqual({ 'src/a.ts': ['one', 'two'] });
	});
});

describe('reviewChanges', () => {
	it('reads the working tree, untracked files included, without a head', () => {
		const dir = tempRepo();
		writeFileSync(join(dir, 'a.ts'), 'export const a = 2;\n');
		writeFileSync(join(dir, 'b.ts'), 'export const b = 1;\n');
		const changes = reviewChanges(dir, { base: 'HEAD' });
		expect(changes.files).toEqual([
			{ path: 'a.ts', status: 'modified' },
			{ path: 'b.ts', status: 'added' }
		]);
		expect(changes.addedLines).toEqual({
			'a.ts': ['export const a = 2;'],
			'b.ts': ['export const b = 1;']
		});
		expect(changes.diff).toContain('+++ b/b.ts');
	});

	it('reads only the commits from the merge base with a head', () => {
		const dir = tempRepo();
		run(dir, 'switch', '-qc', 'feature');
		writeFileSync(join(dir, 'c.ts'), 'export const c = 1;\n');
		run(dir, 'add', '.');
		run(dir, 'commit', '-qm', 'c');
		writeFileSync(join(dir, 'untracked.ts'), 'x\n');
		const changes = reviewChanges(dir, { base: 'main', head: 'HEAD' });
		expect(changes.files).toEqual([{ path: 'c.ts', status: 'added' }]);
	});
});
