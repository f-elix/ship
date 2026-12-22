import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/**
 * The machine-wide queue of checks: one ticket file per waiting or running check. Every
 * check on the machine goes through it, so at most `checkLimit` run at once, started in
 * arrival order, whichever agent session starts them. `SHIP_CHECK_QUEUE` overrides it.
 */
export const queueDir = (env: NodeJS.ProcessEnv = process.env): string =>
	env['SHIP_CHECK_QUEUE'] ?? join(homedir(), '.ship', 'check-queue');

const DEFAULT_LIMIT = 3;

/** How many checks may run at once: `SHIP_CHECK_LIMIT`, or the default when it is not a positive integer. */
export const checkLimit = (env: NodeJS.ProcessEnv = process.env): number => {
	const limit = Number(env['SHIP_CHECK_LIMIT']);
	return Number.isSafeInteger(limit) && limit > 0 ? limit : DEFAULT_LIMIT;
};

/** A ticket's name: arrival time, then pid, so names sort in arrival order. */
const ticketName = (pid: number) => `${String(Date.now()).padStart(15, '0')}-${pid}`;

/** What a ticket file holds: who is waiting, and for what. */
interface TicketBody {
	readonly pid: number;
	/** The process's start time as `ps` reports it, so a reused pid is not mistaken for it. */
	readonly started: string;
	readonly command: string;
	readonly cwd: string;
}

/** When `pid` started, or `null` when no such process runs. */
export const processStart = (pid: number): string | null => {
	try {
		process.kill(pid, 0);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ESRCH') return null;
	}
	try {
		return (
			execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore']
			}).trim() || null
		);
	} catch {
		return null;
	}
};

const readTicket = (dir: string, name: string): TicketBody | null => {
	try {
		return JSON.parse(readFileSync(join(dir, name), 'utf8')) as TicketBody;
	} catch {
		return null;
	}
};

/** Whether the process that took a ticket still runs; a ticket being written counts as alive. */
const isAlive = (dir: string, name: string): boolean => {
	const ticket = readTicket(dir, name);
	if (ticket === null) return true;
	return processStart(ticket.pid) === ticket.started;
};

/** One entry of the queue, first to run first. */
export interface QueueEntry {
	readonly ticket: string;
	readonly pid: number;
	readonly command: string;
	readonly cwd: string;
}

/** The queue, running checks first, after removing the tickets of processes that died. */
export const listQueue = (dir: string = queueDir()): ReadonlyArray<QueueEntry> => {
	mkdirSync(dir, { recursive: true });
	return readdirSync(dir)
		.toSorted()
		.flatMap((name) => {
			if (!isAlive(dir, name)) {
				rmSync(join(dir, name), { force: true });
				return [];
			}
			const ticket = readTicket(dir, name);
			return ticket === null ? [] : [{ ticket: name, ...ticket }];
		});
};

/** A held place among the running checks; `release` lets the next check run. */
export interface Permit {
	readonly ticket: string;
	readonly release: () => void;
}

export interface AcquireOptions {
	readonly dir?: string;
	readonly command: string;
	readonly cwd: string;
	/** How many checks may run at once; `checkLimit()` by default. */
	readonly limit?: number;
	/** Called when the number of checks that must finish first changes while waiting. */
	readonly onWait?: (blocking: number) => void;
	readonly pollMs?: number;
	/** Aborting stops waiting and removes the ticket. */
	readonly signal?: AbortSignal;
}

/**
 * Takes a ticket and waits until fewer than `limit` tickets are ahead of it; a ticket goes
 * when it is released or its process died. The ticket is the permit: `release` removes it.
 *
 * A place must look free on two polls in a row. A process names its ticket from the
 * clock just before writing it, so a ticket ahead of ours can appear a moment after a poll
 * found a free place; the second poll, `pollMs` later, sees it.
 */
export const acquire = async (options: AcquireOptions): Promise<Permit> => {
	const dir = options.dir ?? queueDir();
	const limit = options.limit ?? checkLimit();
	mkdirSync(dir, { recursive: true });
	const started = processStart(process.pid);
	if (started === null) throw new Error('check: cannot read this process start time with `ps`');
	const body: TicketBody = {
		pid: process.pid,
		started,
		command: options.command,
		cwd: options.cwd
	};
	const ticket = ticketName(process.pid);
	writeFileSync(join(dir, ticket), JSON.stringify(body), { flag: 'wx' });
	const release = () => rmSync(join(dir, ticket), { force: true });
	let lastBlocking = 0;
	let freePolls = 0;
	try {
		for (;;) {
			options.signal?.throwIfAborted();
			const ahead = readdirSync(dir)
				.filter((name) => name < ticket)
				.filter((name) => {
					if (isAlive(dir, name)) return true;
					rmSync(join(dir, name), { force: true });
					return false;
				}).length;
			const blocking = Math.max(0, ahead - limit + 1);
			freePolls = blocking === 0 ? freePolls + 1 : 0;
			if (freePolls === 2) return { ticket, release };
			if (blocking > 0 && blocking !== lastBlocking) options.onWait?.(blocking);
			lastBlocking = blocking;
			// oxlint-disable-next-line no-await-in-loop -- polling waits between polls on purpose
			await sleep(options.pollMs ?? 250, undefined, { signal: options.signal });
		}
	} catch (error) {
		release();
		throw error;
	}
};
