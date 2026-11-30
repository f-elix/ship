import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { FILE_KINDS, type FileKind, type Triggers } from './triggers.ts';

/** A markdown file whose frontmatter is missing or invalid. */
export class MarkdownFileError extends Error {
	readonly path: string;
	readonly detail: string;

	constructor(path: string, detail: string) {
		super(`Invalid ${path}: ${detail}`);
		this.path = path;
		this.detail = detail;
	}
}

const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u;
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** A markdown file's YAML frontmatter, as an object, and its body. */
export interface ParsedMarkdown {
	readonly frontmatter: Readonly<Record<string, unknown>>;
	readonly body: string;
}

/**
 * Splits `text` into the YAML frontmatter between a `---` first line and the next `---`
 * line, parsed, and the body after it. Throws when there is none or it is not a YAML object.
 */
export const parseMarkdown = (path: string, text: string): ParsedMarkdown => {
	const content = text.replace(/^﻿/u, '');
	const match = FRONTMATTER.exec(content);
	if (match === null) throw new MarkdownFileError(path, 'missing a `---` frontmatter block');
	let yaml: unknown;
	try {
		yaml = parseYaml(match[1] ?? '', { prettyErrors: false });
	} catch (error) {
		throw new MarkdownFileError(
			path,
			`frontmatter is not valid YAML: ${error instanceof Error ? error.message : String(error)}`
		);
	}
	yaml ??= {};
	if (typeof yaml !== 'object' || Array.isArray(yaml)) {
		throw new MarkdownFileError(path, 'frontmatter is not a YAML mapping');
	}
	return {
		frontmatter: yaml as Record<string, unknown>,
		body: content.slice(match[0].length)
	};
};

/** Reads `<dir>/*.md` (minus `README.md` and `exclude`), sorted by name. */
export const readMarkdownDir = (
	dir: string,
	exclude: (name: string) => boolean = () => false
): ReadonlyArray<{
	readonly path: string;
	readonly name: string;
	readonly parsed: ParsedMarkdown;
}> =>
	readdirSync(dir)
		.filter((name) => name.endsWith('.md') && name !== 'README.md' && !exclude(name))
		.toSorted()
		.map((file) => {
			const path = join(dir, file);
			const parsed = parseMarkdown(path, readFileSync(path, 'utf8'));
			const name = file.slice(0, -'.md'.length);
			if (parsed.frontmatter['name'] !== name) {
				throw new MarkdownFileError(path, `\`name\` must be "${name}", the file name`);
			}
			if (!KEBAB.test(name)) throw new MarkdownFileError(path, 'the name is not kebab-case');
			return { path, name, parsed };
		});

// --- Field readers ---

const stringList = (path: string, field: string, value: unknown): ReadonlyArray<string> => {
	if (value === undefined) return [];
	if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item === '')) {
		throw new MarkdownFileError(path, `\`${field}\` must be a list of non-empty strings`);
	}
	return value as ReadonlyArray<string>;
};

/** An optional non-empty string field. */
export const optionalString = (
	path: string,
	frontmatter: Readonly<Record<string, unknown>>,
	field: string
): string | undefined => {
	const value = frontmatter[field];
	if (value === undefined) return undefined;
	if (typeof value !== 'string' || value.trim() === '') {
		throw new MarkdownFileError(path, `\`${field}\` must be a non-empty string`);
	}
	return value;
};

/** An optional list of non-empty strings. */
export const optionalStringList = (
	path: string,
	frontmatter: Readonly<Record<string, unknown>>,
	field: string
): ReadonlyArray<string> | undefined =>
	frontmatter[field] === undefined ? undefined : stringList(path, field, frontmatter[field]);

/** The `triggers` field; every trigger defaults to none. */
export const readTriggers = (path: string, value: unknown): Triggers => {
	if (value === undefined) return { always: false, paths: [], addedLines: [], fileKinds: [] };
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new MarkdownFileError(path, '`triggers` must be a mapping');
	}
	const raw = value as Record<string, unknown>;
	if (raw['always'] !== undefined && typeof raw['always'] !== 'boolean') {
		throw new MarkdownFileError(path, '`triggers.always` must be a boolean');
	}
	const addedLines = stringList(path, 'triggers.addedLines', raw['addedLines']);
	for (const pattern of addedLines) {
		try {
			new RegExp(pattern, 'u');
		} catch {
			throw new MarkdownFileError(path, `invalid regular expression /${pattern}/`);
		}
	}
	const fileKinds = stringList(path, 'triggers.fileKinds', raw['fileKinds']);
	for (const kind of fileKinds) {
		if (!(FILE_KINDS as ReadonlyArray<string>).includes(kind)) {
			throw new MarkdownFileError(path, `unknown file kind "${kind}"`);
		}
	}
	return {
		always: raw['always'] === true,
		paths: stringList(path, 'triggers.paths', raw['paths']),
		addedLines,
		fileKinds: fileKinds as ReadonlyArray<FileKind>
	};
};
