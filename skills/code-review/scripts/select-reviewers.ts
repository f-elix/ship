// Picks the reviewers for a change, the model each runs on, and the convention files each
// reads, then prints the plan as JSON. See ../SKILL.md.
import { parseArgs } from 'node:util';
import { askClef, readCredentials } from '../../../lib/clef.ts';
import { loadConventions, repoStack } from '../../../lib/conventions.ts';
import { repoRoot, reviewChanges } from '../../../lib/git.ts';
import { loadReviewers, planReview, type Ask } from '../../../lib/review-plan.ts';

const USAGE = `Usage: node select-reviewers.ts [--base <ref>] [--head <ref>] [--no-clef]

  --base <ref>  Review from the merge base of <ref> and the head (default: HEAD).
  --head <ref>  Review the commits up to <ref>. Without it, review the working tree,
                untracked files included, against the merge base.
  --no-clef     Pick by the briefs' triggers only, without asking Cloudflare Clef.`;

const { values } = parseArgs({
	options: {
		base: { type: 'string', default: 'HEAD' },
		head: { type: 'string' },
		'no-clef': { type: 'boolean', default: false },
		help: { type: 'boolean', short: 'h', default: false }
	}
});
if (values.help) {
	console.log(USAGE);
	process.exit(0);
}

const cwd = process.cwd();
const changes = reviewChanges(cwd, {
	base: values.base,
	...(values.head === undefined ? {} : { head: values.head })
});
if (changes.files.length === 0) {
	console.error('select-reviewers: the change is empty; there is nothing to review');
	process.exit(1);
}

const ask: Ask = async (state, questions) => {
	if (values['no-clef']) return { skipped: '--no-clef' };
	const credentials = readCredentials();
	if (credentials === null) {
		return {
			skipped:
				'no Cloudflare credentials: set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, or save them in ~/.ship/credentials.json'
		};
	}
	try {
		return { answers: await askClef(credentials, state, questions) };
	} catch (error) {
		return { skipped: error instanceof Error ? error.message : String(error) };
	}
};

const plan = await planReview({
	changes,
	reviewers: loadReviewers(),
	topics: loadConventions(),
	stack: repoStack(repoRoot(cwd)),
	ask
});
console.log(JSON.stringify(plan, null, '\t'));
