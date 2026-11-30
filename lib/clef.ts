import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ChangedFile } from './triggers.ts';

/** A yes/no question; Clef answers with the probability of yes. */
export interface NoulQuestion {
	readonly type: 'noul';
	readonly instructions: string;
}

/** A rating on an ordered rubric: `criteria` lists the levels, lowest first. */
export interface ScoreQuestion {
	readonly type: 'score';
	readonly instructions: string;
	readonly criteria: ReadonlyArray<string>;
}

export type ClefQuestion = NoulQuestion | ScoreQuestion;

/** `p` for a `noul` question, `score` (0 to the last level's index) for a `score` one. */
export type ClefAnswer = { readonly p: number } | { readonly score: number };

/** A Cloudflare account and an API token with the Workers AI permission. */
export interface CloudflareCredentials {
	readonly accountId: string;
	readonly apiToken: string;
}

export const CLEF_MODEL = 'clef-flash';
export const CLEF_TIMEOUT_MS = 30_000;
/** The most questions one call may ask, the API's limit. */
export const CLEF_MAX_QUESTIONS = 64;
/**
 * The diff Clef sees, in characters. clef-flash has a 24,576-token context, which the
 * questions share; sending less keeps the request small and the changed files list whole.
 */
export const MAX_STATE_CHARS = 60_000;

/** Where `ship auth cloudflare` saved credentials, still read when the env sets none. */
export const CREDENTIALS_PATH = join(homedir(), '.ship', 'credentials.json');

/**
 * The Cloudflare credentials: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` when both
 * are set, else the `cloudflare` entry of {@link CREDENTIALS_PATH}; `null` when neither has
 * them. Throws when the file exists but cannot be parsed.
 */
export const readCredentials = (
	env: NodeJS.ProcessEnv = process.env,
	path: string = CREDENTIALS_PATH
): CloudflareCredentials | null => {
	const accountId = env['CLOUDFLARE_ACCOUNT_ID'];
	const apiToken = env['CLOUDFLARE_API_TOKEN'];
	if (accountId && apiToken) return { accountId, apiToken };
	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch {
		return null;
	}
	const saved = JSON.parse(text) as { cloudflare?: Partial<CloudflareCredentials> };
	const cloudflare = saved.cloudflare;
	return typeof cloudflare?.accountId === 'string' && typeof cloudflare.apiToken === 'string'
		? { accountId: cloudflare.accountId, apiToken: cloudflare.apiToken }
		: null;
};

/** Cuts `diff` to `max` characters, saying how much was left out. */
export const truncateDiff = (diff: string, max: number): string =>
	diff.length <= max
		? diff
		: `${diff.slice(0, max)}\n… (diff truncated: ${diff.length - max} more characters)`;

/** A change as Clef's `state`: its changed files, then its diff cut to {@link MAX_STATE_CHARS}. */
export const changeState = (files: ReadonlyArray<ChangedFile>, diff: string): string =>
	[
		'Changed files:',
		...files.map((file) => `- ${file.status} ${file.path}`),
		'',
		'Diff:',
		truncateDiff(diff, MAX_STATE_CHARS)
	].join('\n');

const clefUrl = (accountId: string) =>
	`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/cloudflare/${CLEF_MODEL}`;

interface RawAnswer {
	readonly type?: string;
	readonly noul?: unknown;
	readonly score?: unknown;
}

const isProbability = (value: unknown): value is number =>
	typeof value === 'number' && value >= 0 && value <= 1;

/** One Clef call. Throws on an HTTP error, an unexpected answer or a timeout. */
const call = async (
	credentials: CloudflareCredentials,
	state: string,
	questions: Readonly<Record<string, ClefQuestion>>,
	fetchFn: typeof fetch
): Promise<Record<string, ClefAnswer>> => {
	const response = await fetchFn(clefUrl(credentials.accountId), {
		method: 'POST',
		headers: {
			authorization: `Bearer ${credentials.apiToken}`,
			'content-type': 'application/json'
		},
		body: JSON.stringify({ model: CLEF_MODEL, state, questions }),
		signal: AbortSignal.timeout(CLEF_TIMEOUT_MS)
	});
	const body = (await response.json()) as {
		result?: { answers?: Record<string, RawAnswer> };
		answers?: Record<string, RawAnswer>;
		errors?: ReadonlyArray<{ message?: string }>;
	};
	if (!response.ok) {
		const detail =
			body.errors?.map((error) => error.message).join('; ') ?? JSON.stringify(body);
		throw new Error(`Cloudflare Clef failed (HTTP ${response.status}): ${detail}`);
	}
	// The REST API wraps the model's output in an envelope; accept both shapes.
	const raw = body.result?.answers ?? body.answers ?? {};
	const answers: Record<string, ClefAnswer> = {};
	for (const [id, question] of Object.entries(questions)) {
		const answer = raw[id];
		if (question.type === 'noul' && answer?.type === 'noul' && isProbability(answer.noul)) {
			answers[id] = { p: answer.noul };
		} else if (
			question.type === 'score' &&
			answer?.type === 'score' &&
			typeof answer.score === 'number'
		) {
			answers[id] = { score: answer.score };
		} else {
			throw new Error(
				`Cloudflare Clef answered unexpectedly: no ${question.type} answer to "${id}"`
			);
		}
	}
	return answers;
};

/**
 * Asks Cloudflare Clef `questions` about `state`, splitting more than
 * {@link CLEF_MAX_QUESTIONS} into parallel calls. Throws when any call fails; the caller
 * decides the fallback. See https://developers.cloudflare.com/workers-ai/models/clef-flash/.
 */
export const askClef = async (
	credentials: CloudflareCredentials,
	state: string,
	questions: Readonly<Record<string, ClefQuestion>>,
	fetchFn: typeof fetch = fetch
): Promise<Record<string, ClefAnswer>> => {
	const entries = Object.entries(questions);
	const chunks: Array<typeof entries> = [];
	for (let index = 0; index < entries.length; index += CLEF_MAX_QUESTIONS) {
		chunks.push(entries.slice(index, index + CLEF_MAX_QUESTIONS));
	}
	const parts = await Promise.all(
		chunks.map((chunk) => call(credentials, state, Object.fromEntries(chunk), fetchFn))
	);
	return Object.assign({}, ...parts) as Record<string, ClefAnswer>;
};
