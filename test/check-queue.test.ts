import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { acquire, listQueue, processStart } from '../lib/check-queue.ts';

const CHECK = fileURLToPath(new URL('../skills/checks/scripts/check.ts', import.meta.url));
const queue = () => mkdtempSync(join(tmpdir(), 'ship-queue-'));

const runCheck = (dir: string, command: string): ChildProcess =>
	spawn(process.execPath, [CHECK, command], {
		env: { ...process.env, SHIP_CHECK_QUEUE: dir },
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
		const first = await acquire({ dir, command: 'a', cwd: '/', pollMs: 10 });
		const waits: Array<number> = [];
		let secondHeld = false;
		const second = acquire({
			dir,
			command: 'b',
			cwd: '/',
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

	it('removes the ticket of a process that died', async () => {
		const dir = queue();
		writeFileSync(
			join(dir, '000000000000001-999999'),
			JSON.stringify({ pid: 999_999, started: 'never', command: 'x', cwd: '/' })
		);
		const permit = await acquire({ dir, command: 'a', cwd: '/', pollMs: 10 });
		expect(listQueue(dir).map((entry) => entry.command)).toEqual(['a']);
		permit.release();
	});

	it('removes its ticket when waiting is aborted', async () => {
		const dir = queue();
		const first = await acquire({ dir, command: 'a', cwd: '/', pollMs: 10 });
		const controller = new AbortController();
		const second = acquire({
			dir,
			command: 'b',
			cwd: '/',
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

describe('check.ts', () => {
	it('runs checks one at a time and exits with the command code', async () => {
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
