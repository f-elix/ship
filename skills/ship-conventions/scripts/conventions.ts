// Prints ship's conventions for the repo holding the working directory. See ../SKILL.md.
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
	conventionFiles,
	DESIGN_CONVENTIONS,
	loadConventions,
	REPO_RULES_WIN,
	repoStack,
	stackConventions
} from '../../../lib/conventions.ts';
import { repoRoot } from '../../../lib/git.ts';

const USAGE = `Usage: node conventions.ts [<topic> | --implementer]

  (no argument)   Print the design conventions that apply, then list the other topics.
  <topic>         Print one topic (base then details), e.g. effect, or a reference,
                  e.g. references/testing, whatever the repo's stack.
  --implementer   List the files an implementer reads before writing code, one per line.`;

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		implementer: { type: 'boolean', default: false },
		help: { type: 'boolean', short: 'h', default: false }
	}
});
if (values.help || positionals.length > 1) {
	console.log(USAGE);
	process.exit(values.help ? 0 : 1);
}

const topics = loadConventions();

/** Prints each file whole, tagged with its path so the relative links inside it resolve. */
const printFiles = (files: ReadonlyArray<string>) => {
	for (const path of files) {
		console.log(`<file path="${path}">\n${readFileSync(path, 'utf8').trimEnd()}\n</file>\n`);
	}
};

const entry = positionals[0];
if (entry !== undefined) {
	const files = conventionFiles(topics, entry);
	if (files.length === 0 || !existsSync(files[0] ?? '')) {
		const names = topics.map((topic) => topic.name).join(', ');
		console.error(`conventions: no convention named "${entry}"; the topics are ${names}`);
		process.exit(1);
	}
	printFiles(files);
	process.exit(0);
}

const applying = stackConventions(topics, repoStack(repoRoot(process.cwd())));

if (values.implementer) {
	const files = [
		...applying.map((topic) => topic.base),
		...conventionFiles(applying, 'references/codebase-design'),
		...conventionFiles(applying, 'references/testing')
	];
	console.log(files.join('\n'));
	process.exit(0);
}

printFiles(
	DESIGN_CONVENTIONS.flatMap((name) => conventionFiles(applying, name, { details: false }))
);
const others = applying.filter(
	(topic) => !(DESIGN_CONVENTIONS as ReadonlyArray<string>).includes(topic.name)
);
if (others.length > 0) {
	console.log(
		[
			'Other conventions apply to this repo. Print one with `conventions.ts <topic>` once the discussion reaches it:',
			'',
			...others.map((topic) => `- ${topic.name}: ${topic.description}`),
			''
		].join('\n')
	);
}
console.log(REPO_RULES_WIN);
