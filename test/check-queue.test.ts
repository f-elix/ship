import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { acquire, checkLimit, listQueue, processStart } from '../lib/check-queue.ts';

const CHECK = fileURLToPath(new URL('../skills/checks/scripts/check.ts', import.meta.url));
const queue = () => mkdtempSync(join(tmpdir(), 'ship-queue-'));

const runCheck = (dir: string, command: string, limit = 1): ChildProcess =>
	spawn(process.execPath, [CHECK, command], {
		env: { ...process.env, SHIP_CHECK_QUEUE: dir, SHIP_CHECK_LIMIT: String(limit) },
		stdio: ['ignore', 'pipe', 'pipe']
	});

const exited = (child: ChildProcess) =>
	new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));

const output = (child: ChildProcess) => {
	let text = '';
	child.stdout?.on('data', (chunk: Buffer) => (text += chunk.toString()));
	return () => text;
};

describe('acquire', () => {
	it('waits for the tickets ahead and hands over in arrival order', async () => {
		const dir = queue();
		const first = await acquire({ dir, command: 'a', cwd: '/', limit: 1, pollMs: 10 });
		const waits: Array<number> = [];
		let secondHeld = false;
		const second = acquire({
			dir,
			command: 'b',
			cwd: '/',
			limit: 1,
			pollMs: 10,
			onWait: (n) => waits.push(n)
		}).then((permit) => {
			secondHeld = true;
			return permit;
		});
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(secondHeld).toBe(false);
		expect(waits).toEqual([1]);
		first.release();
		(await second).release();
		expect(readdirSync(dir)).toEqual([]);
	});

	it('runs up to the limit at once and gives a freed place to the next in line', async () => {
		const dir = queue();
		const take = (command: string, onWait?: (blocking: number) => void) =>
			acquire({ dir, command, cwd: '/', limit: 2, pollMs: 10, ...(onWait && { onWait }) });
		// Tickets of one process differ only by the millisecond they were taken in.
		const nextTicket = () => new Promise((resolve) => setTimeout(resolve, 5));
		const first = await take('a');
		const second = await take('b');
		const waits: Array<number> = [];
		const third = take('c', (n) => waits.push(n));
		await nextTicket();
		const fourth = take('d', (n) => waits.push(n));
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(waits).toEqual([1, 2]);
		second.release();
		const thirdPermit = await third;
		expect(listQueue(dir).map((entry) => entry.command)).toEqual(['a', 'c', 'd']);
		first.release();
		thirdPermit.release();
		(await fourth).release();
		expect(readdirSync(dir)).toEqual([]);
	});

	it('removes the ticket of a process that died', async () => {
		const dir = queue();
		writeFileSync(
			join(dir, '000000000000001-999999'),
			JSON.stringify({ pid: 999_999, started: 'never', command: 'x', cwd: '/' })
		);
		const permit = await acquire({ dir, command: 'a', cwd: '/', limit: 1, pollMs: 10 });
		expect(listQueue(dir).map((entry) => entry.command)).toEqual(['a']);
		permit.release();
	});

	it('removes its ticket when waiting is aborted', async () => {
		const dir = queue();
		const first = await acquire({ dir, command: 'a', cwd: '/', limit: 1, pollMs: 10 });
		const controller = new AbortController();
		const second = acquire({
			dir,
			command: 'b',
			cwd: '/',
			limit: 1,
			pollMs: 10,
			signal: controller.signal
		});
		await new Promise((resolve) => setTimeout(resolve, 30));
		controller.abort();
		await expect(second).rejects.toThrow();
		expect(listQueue(dir).map((entry) => entry.command)).toEqual(['a']);
		first.release();
	});

	it('reads the start time of a live process only', () => {
		expect(processStart(process.pid)).not.toBeNull();
		expect(processStart(999_999)).toBeNull();
	});
});

describe('checkLimit', () => {
	it('reads SHIP_CHECK_LIMIT and falls back to the default when it is invalid', () => {
		expect(checkLimit({ SHIP_CHECK_LIMIT: '5' })).toBe(5);
		for (const value of [undefined, '', '0', '-1', '1.5', 'many']) {
			expect(checkLimit({ SHIP_CHECK_LIMIT: value })).toBe(3);
		}
	});
});

describe('check.ts', () => {
	it('waits for a free place and exits with the command code', async () => {
		const dir = queue();
		const a = runCheck(dir, 'echo A-start; sleep 0.5; echo A-end; exit 3');
		const aOut = output(a);
		await new Promise((resolve) => setTimeout(resolve, 150));
		const b = runCheck(dir, 'echo B-start');
		const bOut = output(b);
		const [aCode, bCode] = await Promise.all([exited(a), exited(b)]);
		expect(aCode).toBe(3);
		expect(bCode).toBe(0);
		expect(aOut()).toBe('A-start\nA-end\n');
		expect(bOut()).toBe('B-start\n');
		expect(readdirSync(dir)).toEqual([]);
	});

	it('leaves the queue when interrupted while waiting', async () => {
		const dir = queue();
		const a = runCheck(dir, 'sleep 1');
		await new Promise((resolve) => setTimeout(resolve, 400));
		const b = runCheck(dir, 'echo never');
		await new Promise((resolve) => setTimeout(resolve, 300));
		b.kill('SIGINT');
		expect(await exited(b)).toBe(130);
		expect(listQueue(dir)).toHaveLength(1);
		await exited(a);
	});
});
