import { describe, expect, it } from 'vitest';
import {
	conventionFiles,
	loadConventions,
	packageDependencies,
	reviewerConventionFiles,
	stackConventions
} from '../lib/conventions.ts';

const topics = loadConventions();

describe('loadConventions', () => {
	it('loads every bundled topic with its details file', () => {
		expect(topics.length).toBeGreaterThan(5);
		expect(topics.find((topic) => topic.name === 'effect')?.details).toMatch(
			/effect\.details\.md$/
		);
		expect(topics.find((topic) => topic.name === 'testing')?.details).toBeNull();
	});
});

describe('selection', () => {
	it('keeps the topics whose stack the repo uses', () => {
		const names = stackConventions(topics, new Set(['effect'])).map((topic) => topic.name);
		expect(names).toContain('effect');
		expect(names).not.toContain('svelte-components');
	});

	it('lists a topic base then details, and references always', () => {
		const effect = stackConventions(topics, new Set(['effect']));
		expect(conventionFiles(effect, 'effect').map((f) => f.split('/').at(-1))).toEqual([
			'effect.md',
			'effect.details.md'
		]);
		expect(conventionFiles([], 'effect')).toEqual([]);
		expect(conventionFiles([], 'references/testing')[0]).toMatch(
			/references\/testing\/SKILL\.md$/
		);
		expect(reviewerConventionFiles(effect, '*').length).toBeGreaterThanOrEqual(2);
	});
});

describe('packageDependencies', () => {
	it('reads every dependency field and tolerates invalid JSON', () => {
		expect(
			packageDependencies(
				JSON.stringify({ dependencies: { a: '1' }, devDependencies: { b: '1' } })
			)
		).toEqual(['a', 'b']);
		expect(packageDependencies('{')).toEqual([]);
	});
});
