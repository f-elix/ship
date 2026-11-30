import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/**
 * The machine-wide queue of checks: one ticket file per waiting or running check. Every
 * check on the machine goes through it, so checks run one at a time, in arrival order,
 * whichever agent session starts them. `SHIP_CHECK_QUEUE` overrides it.
 */
export const queueDir = (env: NodeJS.ProcessEnv = process.env): string =>
	env['SHIP_CHECK_QUEUE'] ?? join(homedir(), '.ship', 'check-queue');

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

/** The queue, running check first, after removing the tickets of processes that died. */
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

/** A held place at the front of the queue; `release` lets the next check run. */
export interface Permit {
	readonly ticket: string;
	readonly release: () => void;
}

export interface AcquireOptions {
	readonly dir?: string;
	readonly command: string;
	readonly cwd: string;
	/** Called when the number of checks ahead changes while waiting. */
	readonly onWait?: (ahead: number) => void;
	readonly pollMs?: number;
	/** Aborting stops waiting and removes the ticket. */
	readonly signal?: AbortSignal;
}

/**
 * Takes a ticket and waits until every ticket ahead of it is gone: released, or left by a
 * process that died. The ticket is the permit: `release` removes it.
 *
 * The queue must look clear on two polls in a row. A process names its ticket from the
 * clock just before writing it, so a ticket ahead of ours can appear a moment after a poll
 * found none; the second poll, `pollMs` later, sees it.
 */
export const acquire = async (options: AcquireOptions): Promise<Permit> => {
	const dir = options.dir ?? queueDir();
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
	let lastAhead = -1;
	let clearPolls = 0;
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
			clearPolls = ahead === 0 ? clearPolls + 1 : 0;
			if (clearPolls === 2) return { ticket, release };
			if (ahead > 0 && ahead !== lastAhead) options.onWait?.(ahead);
			lastAhead = ahead;
			// oxlint-disable-next-line no-await-in-loop -- polling waits between polls on purpose
			await sleep(options.pollMs ?? 250, undefined, { signal: options.signal });
		}
	} catch (error) {
		release();
		throw error;
	}
};
