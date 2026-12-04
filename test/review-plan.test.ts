import { describe, expect, it } from 'vitest';
import { loadConventions } from '../lib/conventions.ts';
import type { ReviewChanges } from '../lib/git.ts';
import { loadReviewers, planReview, riskOf, type Ask } from '../lib/review-plan.ts';

const reviewers = loadReviewers();
const topics = loadConventions();

const change = (files: Record<string, ReadonlyArray<string>>): ReviewChanges => ({
	files: Object.keys(files).map((path) => ({ path, status: 'modified' })),
	addedLines: files,
	diff: 'diff --git …'
});

const noClef: Ask = async () => ({ skipped: 'off' });

describe('loadReviewers', () => {
	it('loads every bundled brief', () => {
		expect(reviewers.map((reviewer) => reviewer.name)).toEqual([
			'comments',
			'contracts',
			'data',
			'design',
			'domain-language',
			'error-handling',
			'performance',
			'security',
			'spec',
			'standards',
			'tests',
			'ui-a11y'
		]);
	});
});

describe('planReview', () => {
	it('picks by triggers alone, on the routine model, when Clef gives no answer', async () => {
		const plan = await planReview({
			changes: change({ 'src/a.ts': ['const password = read();'] }),
			reviewers,
			topics,
			stack: new Set(['typescript']),
			ask: noClef
		});
		expect(plan.risk).toBeNull();
		expect(plan.clefSkipped).toBe('off');
		const byName = Object.fromEntries(plan.reviewers.map((r) => [r.name, r]));
		expect(Object.keys(byName)).toEqual(['spec', 'standards', 'design']);
		const topicsOf = (name: string) => byName[name]?.briefs.map((b) => b.topic);
		expect(topicsOf('design')).toContain('security');
		expect(topicsOf('spec')).toEqual(expect.arrayContaining(['spec', 'tests']));
		expect(byName['design']?.model).toBe('opus');
		expect(byName['spec']?.model).toBe('sonnet');
		expect(
			byName['standards']?.conventions.some((file) => file.endsWith('/typescript.md'))
		).toBe(true);
	});

	it('adds what Clef picks and runs reviewers on the model for its risk rating', async () => {
		const ask: Ask = async (_state, questions) => {
			expect(questions['reviewer.performance']).toBeDefined();
			expect(questions['reviewer.standards']).toBeUndefined();
			return {
				answers: {
					risk: { score: 0.2 },
					'reviewer.performance': { p: 0.8 },
					'reviewer.data': { p: 0.3 }
				}
			};
		};
		const plan = await planReview({
			changes: change({ 'README.md': ['Some prose.'] }),
			reviewers,
			topics,
			stack: new Set(),
			ask
		});
		expect(plan.risk).toBe('trivial');
		const design = plan.reviewers.find((r) => r.name === 'design');
		expect(design?.briefs.map((b) => b.topic)).toEqual(['performance']);
		expect(design).toMatchObject({ model: 'haiku', reasons: ['performance: clef p=0.80'] });
	});

	it('adds a convention topic of the repo stack that Clef says the change touches', async () => {
		const plan = await planReview({
			changes: change({ 'README.md': ['Some prose.'] }),
			reviewers,
			topics,
			stack: new Set(['effect']),
			ask: async () => ({ answers: { risk: { score: 1 }, 'topic.effect': { p: 0.9 } } })
		});
		expect(plan.topics).toContain('effect');
		expect(plan.topics).not.toContain('svelte-components');
	});
});

describe('riskOf', () => {
	it.each([
		[0, 'trivial'],
		[0.5, 'routine'],
		[1.5, 'routine'],
		[1.6, 'risky']
	] as const)('%d → %s', (score, risk) => {
		expect(riskOf(score)).toBe(risk);
	});
});
