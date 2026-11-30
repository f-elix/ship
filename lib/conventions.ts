import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { trackedFiles } from './git.ts';
import {
	MarkdownFileError,
	optionalStringList,
	readMarkdownDir,
	readTriggers
} from './markdown.ts';
import { matchTriggers, type Changes, type Triggers } from './triggers.ts';

/** The conventions bundled with ship: `<topic>.md`, `<topic>.details.md` and `references/`. */
export const CONVENTIONS_DIR = fileURLToPath(new URL('../conventions', import.meta.url));

/**
 * What a design discussion or a plan reads in full: the design guides, not the code-level
 * rules. `ship-conventions` prints them and lists the other topics that apply.
 */
export const DESIGN_CONVENTIONS = [
	'references/software-design-philosophy',
	'references/codebase-design',
	'file-organization'
] as const;

/** Tells agents given conventions that the repo's own written rules win. */
export const REPO_RULES_WIN =
	"Where these conventions conflict with the repository's own written rules (AGENTS.md, CLAUDE.md, its docs), the repository's rules win.";

/** A topic: its frontmatter and the absolute paths of its files. */
export interface Convention {
	readonly name: string;
	readonly description: string;
	/** Dependency names; the topic applies when the repo uses any of them. */
	readonly stack: ReadonlyArray<string>;
	/** When set, a review gets the topic only when they match the change. */
	readonly triggers?: Triggers;
	/** `<topic>.md`: what a reviewer can't catch on the diff. Implementers and reviewers read it. */
	readonly base: string;
	/** `<topic>.details.md`: what a reviewer checks on the diff; only reviewers read it. */
	readonly details: string | null;
}

/** Every topic in `dir`, sorted by name. Throws on a missing or invalid frontmatter. */
export const loadConventions = (dir: string = CONVENTIONS_DIR): ReadonlyArray<Convention> =>
	readMarkdownDir(dir, (name) => name.endsWith('.details.md')).map(({ path, name, parsed }) => {
		const { frontmatter } = parsed;
		const description = frontmatter['description'];
		if (typeof description !== 'string' || description.trim() === '') {
			throw new MarkdownFileError(path, '`description` must be a non-empty string');
		}
		const stack = optionalStringList(path, frontmatter, 'stack') ?? [];
		if (stack.length === 0) throw new MarkdownFileError(path, '`stack` must list a dependency');
		const details = `${dir}/${name}.details.md`;
		const topic: { -readonly [K in keyof Convention]: Convention[K] } = {
			name,
			description,
			stack,
			base: path,
			details: existsSync(details) ? details : null
		};
		if (frontmatter['triggers'] !== undefined) {
			topic.triggers = readTriggers(path, frontmatter['triggers']);
		}
		return topic;
	});

const DEPENDENCY_FIELDS = [
	'dependencies',
	'devDependencies',
	'peerDependencies',
	'optionalDependencies'
] as const;

/** The dependency names in a `package.json`'s text; none when it is not a JSON object. */
export const packageDependencies = (text: string): ReadonlyArray<string> => {
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		return [];
	}
	if (typeof json !== 'object' || json === null) return [];
	return DEPENDENCY_FIELDS.flatMap((field) => {
		const deps = (json as Record<string, unknown>)[field];
		return typeof deps === 'object' && deps !== null ? Object.keys(deps) : [];
	});
};

/**
 * The dependency names in every git-tracked `package.json` of the repository at `root`,
 * plus `typescript` when a `tsconfig.json` is tracked.
 */
export const repoStack = (root: string): ReadonlySet<string> => {
	const names = new Set<string>();
	for (const path of trackedFiles(root, ['package.json', 'tsconfig.json'])) {
		if (path === 'tsconfig.json' || path.endsWith('/tsconfig.json')) {
			names.add('typescript');
			continue;
		}
		let text = '';
		try {
			text = readFileSync(`${root}/${path}`, 'utf8');
		} catch {
			// A tracked file can be deleted in the working tree; it then adds nothing.
		}
		for (const name of packageDependencies(text)) names.add(name);
	}
	return names;
};

/** The topics whose stack the repo uses. */
export const stackConventions = (
	topics: ReadonlyArray<Convention>,
	stack: ReadonlySet<string>
): ReadonlyArray<Convention> => topics.filter((topic) => topic.stack.some((n) => stack.has(n)));

/** Whether a topic's triggers, when it has some, match the change. */
export const topicMatches = (topic: Convention, changes: Changes): boolean =>
	topic.triggers === undefined || matchTriggers(topic.triggers, changes).length > 0;

const referencePath = (dir: string, name: string) => `${dir}/references/${name}/SKILL.md`;

const topicFiles = (topic: Convention, details: boolean) =>
	details && topic.details !== null ? [topic.base, topic.details] : [topic.base];

/**
 * The files of one convention entry, as reviewer briefs list them: a reference
 * (`references/<name>`), or a topic among `topics`, base then details. None for a topic
 * not among `topics`.
 */
export const conventionFiles = (
	topics: ReadonlyArray<Convention>,
	entry: string,
	options: { readonly details: boolean; readonly dir?: string } = { details: true }
): ReadonlyArray<string> => {
	if (entry.startsWith('references/')) {
		return [referencePath(options.dir ?? CONVENTIONS_DIR, entry.slice('references/'.length))];
	}
	const topic = topics.find((candidate) => candidate.name === entry);
	return topic === undefined ? [] : topicFiles(topic, options.details);
};

/**
 * What a reviewer reads, from its brief's `conventions` list: each listed topic among
 * `topics`, base then details, and each listed reference. `'*'` lists every topic.
 */
export const reviewerConventionFiles = (
	topics: ReadonlyArray<Convention>,
	list: ReadonlyArray<string> | '*' | undefined,
	dir: string = CONVENTIONS_DIR
): ReadonlyArray<string> => {
	if (list === undefined) return [];
	if (list === '*') return topics.flatMap((topic) => topicFiles(topic, true));
	return list.flatMap((entry) => conventionFiles(topics, entry, { details: true, dir }));
};
