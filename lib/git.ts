import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ChangedFile, Changes } from './triggers.ts';

/** Runs git in `cwd` and returns its stdout. Throws with git's stderr when it fails. */
export const git = (cwd: string, args: ReadonlyArray<string>): string =>
	execFileSync('git', args, {
		cwd,
		encoding: 'utf8',
		maxBuffer: 256 * 1024 * 1024,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
		stdio: ['ignore', 'pipe', 'pipe']
	});

/** The repository's top-level directory. */
export const repoRoot = (cwd: string): string => git(cwd, ['rev-parse', '--show-toplevel']).trim();

/** The git-tracked files named one of `names`, at any depth, repo-relative. */
export const trackedFiles = (cwd: string, names: ReadonlyArray<string>): ReadonlyArray<string> =>
	names.length === 0
		? []
		: git(cwd, [
				'ls-files',
				'-z',
				'--full-name',
				'--',
				...names.map((n) => `:(top,glob)**/${n}`)
			])
				.split('\0')
				.filter((path) => path !== '');

/**
 * The change under review. With `head`, it is the commits from the merge base of `base` and
 * `head` to `head`. Without it, it is the working tree against the merge base of `base` and
 * `HEAD`: committed, staged and unstaged work, plus untracked files that are not ignored.
 */
export interface ReviewTarget {
	readonly base: string;
	readonly head?: string;
}

/** A change as routing reads it: files, added lines and the unified diff. */
export interface ReviewChanges extends Changes {
	readonly diff: string;
}

const DIFF_FLAGS = ['--no-ext-diff', '--no-color', '--no-textconv', '-M'];
/** Untracked files larger than this add no lines; they still count as changed files. */
const MAX_UNTRACKED_BYTES = 512 * 1024;

const STATUS_BY_LETTER: Readonly<Record<string, string>> = {
	A: 'added',
	M: 'modified',
	D: 'deleted',
	R: 'renamed',
	C: 'copied',
	T: 'type-changed',
	U: 'modified'
};

/** Parses `git diff --name-status -z` output. */
export const parseNameStatus = (output: string): ReadonlyArray<ChangedFile> => {
	const fields = output.split('\0');
	const files: Array<ChangedFile> = [];
	let index = 0;
	while (index < fields.length) {
		const letter = fields[index]?.[0];
		index += 1;
		if (letter === undefined) continue;
		const status = STATUS_BY_LETTER[letter] ?? 'modified';
		if (status === 'renamed' || status === 'copied') {
			files.push({ path: fields[index + 1] ?? '', status, oldPath: fields[index] ?? '' });
			index += 2;
		} else {
			files.push({ path: fields[index] ?? '', status });
			index += 1;
		}
	}
	return files;
};

const C_ESCAPES: Readonly<Record<string, number>> = {
	a: 7,
	b: 8,
	t: 9,
	n: 10,
	v: 11,
	f: 12,
	r: 13,
	'"': 34,
	'\\': 92
};

/** Undoes git's C-style quoting of unusual paths in diff headers, e.g. `"caf\303\251"`. */
export const unquoteGitPath = (path: string): string => {
	if (!path.startsWith('"') || !path.endsWith('"')) return path;
	const bytes: Array<number> = [];
	const body = path.slice(1, -1);
	for (let index = 0; index < body.length; index += 1) {
		const char = body[index] ?? '';
		if (char !== '\\') {
			bytes.push(...new TextEncoder().encode(char));
			continue;
		}
		const next = body[index + 1] ?? '';
		const octal = /^[0-7]{3}/u.exec(body.slice(index + 1));
		if (octal !== null) {
			bytes.push(Number.parseInt(octal[0], 8));
			index += 3;
		} else {
			bytes.push(C_ESCAPES[next] ?? next.charCodeAt(0));
			index += 1;
		}
	}
	return new TextDecoder().decode(new Uint8Array(bytes));
};

const HUNK_HEADER = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/u;

/** Parses `git diff -U0 --src-prefix=a/ --dst-prefix=b/` output into added lines per file. */
export const parseAddedLines = (diff: string): Record<string, ReadonlyArray<string>> => {
	const added: Record<string, Array<string>> = {};
	let file: string | null = null;
	let oldLeft = 0;
	let newLeft = 0;
	for (const line of diff.split('\n')) {
		if (oldLeft > 0 || newLeft > 0) {
			if (line.startsWith('+')) {
				newLeft -= 1;
				if (file !== null) (added[file] ??= []).push(line.slice(1));
			} else if (line.startsWith('-')) {
				oldLeft -= 1;
			}
			continue;
		}
		if (line.startsWith('+++ ')) {
			const target = unquoteGitPath(line.slice('+++ '.length).replace(/\t$/u, ''));
			file = target === '/dev/null' ? null : target.replace(/^b\//u, '');
			continue;
		}
		const hunk = HUNK_HEADER.exec(line);
		if (hunk !== null) {
			oldLeft = Number(hunk[1] ?? '1');
			newLeft = Number(hunk[2] ?? '1');
		}
	}
	return added;
};

/** The text of an untracked file, or `null` when it is too large or binary. */
const untrackedText = (root: string, path: string): string | null => {
	try {
		const bytes = readFileSync(join(root, path));
		if (bytes.length > MAX_UNTRACKED_BYTES || bytes.includes(0)) return null;
		return bytes.toString('utf8');
	} catch {
		return null;
	}
};

/** Reads the change `target` names, in the repository holding `cwd`. */
export const reviewChanges = (cwd: string, target: ReviewTarget): ReviewChanges => {
	const root = repoRoot(cwd);
	const from = git(root, ['merge-base', target.base, target.head ?? 'HEAD']).trim();
	const range = target.head === undefined ? [from] : [from, target.head];
	const files = parseNameStatus(
		git(root, ['diff', '--name-status', '-z', ...DIFF_FLAGS, ...range, '--'])
	);
	const addedLines = parseAddedLines(
		git(root, [
			'diff',
			...DIFF_FLAGS,
			'-U0',
			'--src-prefix=a/',
			'--dst-prefix=b/',
			...range,
			'--'
		])
	);
	let diff = git(root, ['diff', ...DIFF_FLAGS, ...range, '--']);
	if (target.head !== undefined) return { files, addedLines, diff };

	const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z'])
		.split('\0')
		.filter((path) => path !== '');
	const untrackedFiles: Array<ChangedFile> = [];
	for (const path of untracked) {
		untrackedFiles.push({ path, status: 'added' });
		const text = untrackedText(root, path);
		if (text === null) continue;
		const lines = text.split('\n');
		if (lines.at(-1) === '') lines.pop();
		addedLines[path] = lines;
		diff += `\n--- /dev/null\n+++ b/${path}\n${lines.map((line) => `+${line}`).join('\n')}\n`;
	}
	return { files: [...files, ...untrackedFiles], addedLines, diff };
};
