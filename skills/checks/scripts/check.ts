// Runs one check command once the machine-wide queue has a free place, so only a few checks
// run at once on this machine. See ../SKILL.md.
import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { parseArgs } from 'node:util';
import { acquire, checkLimit, listQueue } from '../../../lib/check-queue.ts';

const USAGE = `Usage: node check.ts '<command>'
       node check.ts --status

  '<command>'  A shell command, e.g. 'pnpm test', run in the working directory once fewer
               than SHIP_CHECK_LIMIT (default 3) checks are ahead of it on this machine. Its output
               and exit code are the command's own.
  --status     List the queued checks, running ones first.`;

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		status: { type: 'boolean', default: false },
		help: { type: 'boolean', short: 'h', default: false }
	}
});

if (values.help) {
	console.log(USAGE);
	process.exit(0);
}
if (values.status) {
	const queue = listQueue();
	const limit = checkLimit();
	if (queue.length === 0) console.log('No checks queued.');
	queue.forEach((entry, index) =>
		console.log(
			`${index < limit ? 'running' : `waiting ${index - limit + 1}`}\tpid ${entry.pid}\t${entry.cwd}\t${entry.command}`
		)
	);
	process.exit(0);
}
const command = positionals.join(' ').trim();
if (command === '') {
	console.error(USAGE);
	process.exit(2);
}

const signalExit = (signal: NodeJS.Signals) => 128 + (constants.signals[signal] ?? 0);

// A signal while waiting aborts the wait, which removes the ticket, then exits.
const waiting = new AbortController();
let stoppedBy: NodeJS.Signals | null = null;
const stopWaiting = (signal: NodeJS.Signals) => {
	stoppedBy = signal;
	waiting.abort();
};
process.once('SIGINT', stopWaiting);
process.once('SIGTERM', stopWaiting);

const startedAt = Date.now();
const permit = await acquire({
	command,
	cwd: process.cwd(),
	signal: waiting.signal,
	onWait: (blocking) =>
		console.error(`check: waiting for ${blocking} check(s) ahead of this one to finish`)
}).catch((error: unknown) => {
	if (stoppedBy !== null) process.exit(signalExit(stoppedBy));
	throw error;
});
process.off('SIGINT', stopWaiting);
process.off('SIGTERM', stopWaiting);
process.on('exit', permit.release);
const waited = Math.round((Date.now() - startedAt) / 1000);
if (waited > 0) console.error(`check: started after waiting ${waited}s`);

const child = spawn(command, { shell: true, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
	process.on(signal, () => child.kill(signal));
}
child.on('error', (error) => {
	console.error(`check: cannot run the command: ${error.message}`);
	process.exit(127);
});
child.on('exit', (code, signal) => {
	process.exit(code ?? (signal === null ? 1 : signalExit(signal)));
});
