import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { askClef, CLEF_MAX_QUESTIONS, readCredentials, type ClefQuestion } from '../lib/clef.ts';

const credentials = { accountId: 'acc', apiToken: 'tok' };

const respond = (status: number, body: unknown): typeof fetch =>
	(async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe('askClef', () => {
	const questions: Record<string, ClefQuestion> = {
		yes: { type: 'noul', instructions: 'Yes?' },
		risk: { type: 'score', instructions: 'Risk?', criteria: ['low', 'high'] }
	};

	it('reads the answers from the REST envelope', async () => {
		const answers = await askClef(
			credentials,
			'state',
			questions,
			respond(200, {
				result: {
					answers: {
						yes: { type: 'noul', noul: 0.7 },
						risk: { type: 'score', score: 0.4 }
					}
				}
			})
		);
		expect(answers).toEqual({ yes: { p: 0.7 }, risk: { score: 0.4 } });
	});

	it("throws with Cloudflare's error on an error status", async () => {
		await expect(
			askClef(
				credentials,
				'state',
				questions,
				respond(403, { errors: [{ message: 'denied' }] })
			)
		).rejects.toThrow('HTTP 403): denied');
	});

	it('throws when an answer is missing or of the wrong type', async () => {
		await expect(
			askClef(
				credentials,
				'state',
				questions,
				respond(200, { answers: { yes: { type: 'score', score: 1 } } })
			)
		).rejects.toThrow('no noul answer to "yes"');
	});

	it('splits more questions than one call allows', async () => {
		const many = Object.fromEntries(
			Array.from({ length: CLEF_MAX_QUESTIONS + 1 }, (_, i) => [
				`q${i}`,
				{ type: 'noul', instructions: 'Q?' } as const
			])
		);
		let calls = 0;
		const fetchFn = (async (_url: string, init: RequestInit) => {
			calls += 1;
			const sent = JSON.parse(String(init.body)) as { questions: Record<string, unknown> };
			const answers = Object.fromEntries(
				Object.keys(sent.questions).map((id) => [id, { type: 'noul', noul: 0.1 }])
			);
			return new Response(JSON.stringify({ answers }));
		}) as typeof fetch;
		const answers = await askClef(credentials, 'state', many, fetchFn);
		expect(calls).toBe(2);
		expect(Object.keys(answers)).toHaveLength(CLEF_MAX_QUESTIONS + 1);
	});
});

describe('readCredentials', () => {
	it('prefers the env, then the saved file, else none', () => {
		const dir = mkdtempSync(join(tmpdir(), 'ship-creds-'));
		const path = join(dir, 'credentials.json');
		expect(readCredentials({}, path)).toBeNull();
		writeFileSync(path, JSON.stringify({ cloudflare: { accountId: 'f', apiToken: 'g' } }));
		expect(readCredentials({}, path)).toEqual({ accountId: 'f', apiToken: 'g' });
		expect(
			readCredentials({ CLOUDFLARE_ACCOUNT_ID: 'e', CLOUDFLARE_API_TOKEN: 't' }, path)
		).toEqual({
			accountId: 'e',
			apiToken: 't'
		});
	});
});
