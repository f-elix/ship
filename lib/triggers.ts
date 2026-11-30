import { matchesGlob } from 'node:path';

/**
 * A coarse classification of a changed file, from its path alone. `deps` covers manifests
 * and lockfiles; `ui` covers components, styles and markup.
 */
export type FileKind = 'source' | 'test' | 'docs' | 'config' | 'deps' | 'ui';

export const FILE_KINDS: ReadonlyArray<FileKind> = [
	'source',
	'test',
	'docs',
	'config',
	'deps',
	'ui'
];

/**
 * Deterministic triggers, as reviewer briefs and convention topics write them in their
 * frontmatter. They match a change when any of them does: `always`, a changed path matching
 * a glob in `paths`, an added line matching a pattern in `addedLines` (outside `docs` files),
 * or a changed file of a kind in `fileKinds`.
 */
export interface Triggers {
	readonly always: boolean;
	readonly paths: ReadonlyArray<string>;
	readonly addedLines: ReadonlyArray<string>;
	readonly fileKinds: ReadonlyArray<FileKind>;
}

/** One changed file; `oldPath` is set for a rename or copy. */
export interface ChangedFile {
	readonly path: string;
	readonly status: string;
	readonly oldPath?: string;
}

/** What triggers look at: the changed files and the lines added, by repo-relative path. */
export interface Changes {
	readonly files: ReadonlyArray<ChangedFile>;
	readonly addedLines: Readonly<Record<string, ReadonlyArray<string>>>;
}

// --- File kinds ---

const DEPS_FILES = new Set([
	'package.json',
	'package-lock.json',
	'npm-shrinkwrap.json',
	'pnpm-lock.yaml',
	'pnpm-workspace.yaml',
	'yarn.lock',
	'bun.lock',
	'bun.lockb',
	'deno.lock',
	'Cargo.toml',
	'Cargo.lock',
	'go.mod',
	'go.sum',
	'Gemfile',
	'Gemfile.lock',
	'Pipfile',
	'Pipfile.lock',
	'poetry.lock',
	'uv.lock',
	'pyproject.toml',
	'composer.json',
	'composer.lock',
	'mix.exs',
	'mix.lock',
	'Package.swift',
	'Package.resolved',
	'build.gradle',
	'build.gradle.kts',
	'pom.xml'
]);

const SOURCE_EXTENSIONS = new Set(
	'ts mts cts tsx js mjs cjs jsx vue svelte astro py go rs java kt kts scala rb php c h cc cpp hpp cs fs swift m mm ex exs erl clj hs ml lua dart zig sh bash zsh sql'.split(
		' '
	)
);
const UI_EXTENSIONS = new Set(
	'tsx jsx vue svelte astro html htm css scss sass less styl'.split(' ')
);
const DOCS_EXTENSIONS = new Set(['md', 'mdx', 'markdown', 'rst', 'adoc', 'txt']);
const CONFIG_EXTENSIONS = new Set('json jsonc json5 yml yaml toml ini cfg conf'.split(' '));
const CONFIG_FILES = new Set(['Dockerfile', 'Makefile', 'justfile', 'Justfile', 'Procfile']);

const TEST_DIR = /(?:^|\/)(?:test|tests|__tests__|spec|specs|e2e)\//u;
const TEST_FILE =
	/(?:\.(?:test|spec|e2e)\.[^./]+$|_test\.(?:go|py|rb|exs)$|(?:^|\/)test_[^/]+\.py$|Tests?\.(?:java|kt|cs|swift)$)/u;
const TOOL_CONFIG_FILE = /\.config\.[cm]?[jt]s$|(?:^|\/)\.[^/]+rc\.[cm]?[jt]s$/u;
const DOCS_DIR = /(?:^|\/)docs?\//u;

/**
 * The kinds of a changed file, from its path alone. A file can have several kinds (a
 * `.tsx` component is `ui` and `source`) or none (an image). Tests and tool configs written
 * in a source language are `test` or `config`, not `source`.
 */
export const classifyFile = (path: string): ReadonlyArray<FileKind> => {
	const name = path.slice(path.lastIndexOf('/') + 1);
	const dot = name.lastIndexOf('.');
	const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
	if (DEPS_FILES.has(name) || /^requirements[^/]*\.txt$/u.test(name)) return ['deps'];
	if (TEST_DIR.test(path) || TEST_FILE.test(path)) return ['test'];
	if (DOCS_EXTENSIONS.has(extension) || name === 'LICENSE') return ['docs'];
	if (TOOL_CONFIG_FILE.test(path)) return ['config'];
	if (
		CONFIG_EXTENSIONS.has(extension) ||
		CONFIG_FILES.has(name) ||
		name.startsWith('.env') ||
		path.startsWith('.github/') ||
		(name.startsWith('.') && extension === '')
	) {
		return ['config'];
	}
	const kinds: Array<FileKind> = [];
	if (UI_EXTENSIONS.has(extension)) kinds.push('ui');
	if (SOURCE_EXTENSIONS.has(extension)) kinds.push('source');
	if (kinds.length === 0 && DOCS_DIR.test(path)) kinds.push('docs');
	return kinds;
};

// --- Matching ---

/** Paths a change touches: the path, plus the old path of a rename or copy. */
const touchedPaths = (files: ReadonlyArray<ChangedFile>): ReadonlyArray<string> =>
	files.flatMap((file) => (file.oldPath === undefined ? [file.path] : [file.path, file.oldPath]));

/**
 * Why `triggers` match `changes`, one reason per matching trigger, e.g. `path src/auth/**`;
 * empty when none match. Globs use `path.matchesGlob`, where `*` and `**` skip
 * dot-directories such as `.github/`, so those need an explicit pattern (`.github/**`).
 * Added lines of `docs` files are not matched: prose would trip code patterns such as
 * `catch` or `secret`.
 */
export const matchTriggers = (triggers: Triggers, changes: Changes): ReadonlyArray<string> => {
	const reasons: Array<string> = [];
	if (triggers.always) reasons.push('always');
	const paths = touchedPaths(changes.files);
	for (const glob of triggers.paths) {
		if (paths.some((path) => matchesGlob(path, glob))) reasons.push(`path ${glob}`);
	}
	const lines = Object.entries(changes.addedLines).flatMap(([path, added]) =>
		classifyFile(path).includes('docs') ? [] : added
	);
	for (const pattern of triggers.addedLines) {
		const regexp = new RegExp(pattern, 'u');
		if (lines.some((line) => regexp.test(line))) reasons.push(`added line /${pattern}/`);
	}
	if (triggers.fileKinds.length > 0) {
		const kinds = new Set(paths.flatMap(classifyFile));
		for (const kind of triggers.fileKinds) {
			if (kinds.has(kind)) reasons.push(`kind ${kind}`);
		}
	}
	return reasons;
};
