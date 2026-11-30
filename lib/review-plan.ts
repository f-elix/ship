import { fileURLToPath } from 'node:url';
import { changeState, type ClefAnswer, type ClefQuestion, type ScoreQuestion } from './clef.ts';
import {
	CONVENTIONS_DIR,
	reviewerConventionFiles,
	stackConventions,
	topicMatches,
	type Convention
} from './conventions.ts';
import type { ReviewChanges } from './git.ts';
import {
	MarkdownFileError,
	optionalString,
	optionalStringList,
	readMarkdownDir,
	readTriggers
} from './markdown.ts';
import { matchTriggers, type Triggers } from './triggers.ts';

/** The reviewer briefs and the verifier's brief, in the code-review skill. */
export const REVIEWERS_DIR = fileURLToPath(
	new URL('../skills/code-review/reviewers', import.meta.url)
);
export const VERIFIER_BRIEF = fileURLToPath(
	new URL('../skills/code-review/verifier.md', import.meta.url)
);

/** A reviewer brief: its frontmatter and the path of its file. */
export interface Reviewer {
	readonly name: string;
	/** One sentence of scope, which Clef reads to decide whether to add the reviewer. */
	readonly description: string;
	readonly triggers: Triggers;
	/** The model this reviewer always runs on, whatever the change's risk. */
	readonly model?: string;
	/** Topic names and `references/<name>` entries, or `'*'` for every applying topic. */
	readonly conventions?: ReadonlyArray<string> | '*';
	readonly brief: string;
}

/** Every reviewer brief in `dir`, sorted by name. Throws on an invalid frontmatter. */
export const loadReviewers = (dir: string = REVIEWERS_DIR): ReadonlyArray<Reviewer> =>
	readMarkdownDir(dir).map(({ path, name, parsed }) => {
		const { frontmatter } = parsed;
		const description = optionalString(path, frontmatter, 'description');
		if (description === undefined)
			throw new MarkdownFileError(path, '`description` is missing');
		const model = optionalString(path, frontmatter, 'model');
		const conventions =
			frontmatter['conventions'] === '*'
				? '*'
				: optionalStringList(path, frontmatter, 'conventions');
		const reviewer: { -readonly [K in keyof Reviewer]: Reviewer[K] } = {
			name,
			description,
			triggers: readTriggers(path, frontmatter['triggers']),
			brief: path
		};
		if (model !== undefined) reviewer.model = model;
		if (conventions !== undefined) reviewer.conventions = conventions;
		return reviewer;
	});

/** How risky Clef rates a change; it picks the model of reviewers without their own. */
export type Risk = 'trivial' | 'routine' | 'risky';

/** The model per risk; `null`, no rating, uses `routine`'s. */
export const MODEL_FOR_RISK: Readonly<Record<Risk, string>> = {
	trivial: 'haiku',
	routine: 'sonnet',
	risky: 'opus'
};
export const VERIFIER_MODEL = 'sonnet';

/** Clef adds a reviewer or a convention topic at this probability or above. */
export const ADD_THRESHOLD = 0.5;
/** A risk score below this is `trivial`, above {@link RISKY_SCORE} `risky`. */
export const TRIVIAL_SCORE = 0.5;
export const RISKY_SCORE = 1.5;

export const RISK_QUESTION: ScoreQuestion = {
	type: 'score',
	instructions:
		'How risky is this code change to review: how likely is a defect that a quick review would miss?',
	criteria: [
		'trivial: documentation, comments, formatting, renames or configuration values, with no change to behaviour',
		'routine: an ordinary change to behaviour, contained to a few modules',
		'risky: security, data integrity, concurrency, error handling across modules, public interfaces, migrations, or many modules at once'
	]
};

export const riskOf = (score: number): Risk =>
	score < TRIVIAL_SCORE ? 'trivial' : score > RISKY_SCORE ? 'risky' : 'routine';

/** One reviewer to run: its brief, its model, why it was picked and what it reads. */
export interface PlannedReviewer {
	readonly name: string;
	readonly brief: string;
	readonly model: string;
	readonly reasons: ReadonlyArray<string>;
	/** Absolute paths of the convention files it reads, base files before details. */
	readonly conventions: ReadonlyArray<string>;
}

/** What `planReview` returns: who reviews, on which model, and the verifier. */
export interface ReviewPlan {
	/** `null` when Clef gave no rating; reviewers then run on `routine`'s model. */
	readonly risk: Risk | null;
	/** Why Clef did not answer, when it did not. */
	readonly clefSkipped?: string;
	readonly reviewers: ReadonlyArray<PlannedReviewer>;
	/** The convention topics this review applies, by name. */
	readonly topics: ReadonlyArray<string>;
	readonly verifier: { readonly brief: string; readonly model: string };
	/** The conventions directory, which the verifier may read to confirm a quoted rule. */
	readonly conventionsDir: string;
}

/** Asks Clef; returns `{ skipped }` with the reason when it gives no answer. */
export type Ask = (
	state: string,
	questions: Readonly<Record<string, ClefQuestion>>
) => Promise<{ readonly answers: Record<string, ClefAnswer> } | { readonly skipped: string }>;

export interface PlanInput {
	readonly changes: ReviewChanges;
	readonly reviewers: ReadonlyArray<Reviewer>;
	readonly topics: ReadonlyArray<Convention>;
	/** Dependency names the repo uses. */
	readonly stack: ReadonlySet<string>;
	readonly ask: Ask;
	readonly conventionsDir?: string;
}

const probability = (answers: Record<string, ClefAnswer>, id: string): number => {
	const answer = answers[id];
	return answer !== undefined && 'p' in answer ? answer.p : 0;
};

/**
 * Plans a review of `changes`. Reviewers whose triggers match are picked first; Clef can
 * add others and the convention topics whose triggers missed, and rates the change's risk,
 * in one call. Clef never removes a pick: without its answer, the triggers alone decide
 * and reviewers run on the routine model. A reviewer's own `model` always wins.
 */
export const planReview = async (input: PlanInput): Promise<ReviewPlan> => {
	const deterministic = input.reviewers.flatMap((reviewer) => {
		const reasons = matchTriggers(reviewer.triggers, input.changes);
		return reasons.length === 0 ? [] : [{ reviewer, reasons }];
	});
	const picked = new Set(deterministic.map(({ reviewer }) => reviewer.name));
	const candidates = input.reviewers.filter((reviewer) => !picked.has(reviewer.name));

	const stackTopics = stackConventions(input.topics, input.stack);
	const matchedTopics = new Set(
		stackTopics.filter((topic) => topicMatches(topic, input.changes)).map((t) => t.name)
	);
	const candidateTopics = stackTopics.filter((topic) => !matchedTopics.has(topic.name));

	const questions: Record<string, ClefQuestion> = { risk: RISK_QUESTION };
	for (const reviewer of candidates) {
		questions[`reviewer.${reviewer.name}`] = {
			type: 'noul',
			instructions: `Does this code change clearly touch what the "${reviewer.name}" code reviewer covers: ${reviewer.description}`
		};
	}
	for (const topic of candidateTopics) {
		questions[`topic.${topic.name}`] = {
			type: 'noul',
			instructions: `Does this code change touch what the "${topic.name}" coding conventions cover: ${topic.description}`
		};
	}
	const result = await input.ask(changeState(input.changes.files, input.changes.diff), questions);
	const answered = 'answers' in result ? result.answers : null;

	const added =
		answered === null
			? []
			: candidates.flatMap((reviewer) => {
					const p = probability(answered, `reviewer.${reviewer.name}`);
					return p >= ADD_THRESHOLD
						? [{ reviewer, reasons: [`clef p=${p.toFixed(2)}`] }]
						: [];
				});
	const topics = stackTopics.filter(
		(topic) =>
			matchedTopics.has(topic.name) ||
			(answered !== null && probability(answered, `topic.${topic.name}`) >= ADD_THRESHOLD)
	);
	const riskAnswer = answered?.['risk'];
	const risk =
		riskAnswer !== undefined && 'score' in riskAnswer ? riskOf(riskAnswer.score) : null;
	const riskModel = MODEL_FOR_RISK[risk ?? 'routine'];

	return {
		risk,
		...('skipped' in result ? { clefSkipped: result.skipped } : {}),
		reviewers: [...deterministic, ...added].map(({ reviewer, reasons }) => ({
			name: reviewer.name,
			brief: reviewer.brief,
			model: reviewer.model ?? riskModel,
			reasons,
			conventions: reviewerConventionFiles(topics, reviewer.conventions, input.conventionsDir)
		})),
		topics: topics.map((topic) => topic.name),
		verifier: { brief: VERIFIER_BRIEF, model: VERIFIER_MODEL },
		conventionsDir: input.conventionsDir ?? CONVENTIONS_DIR
	};
};
