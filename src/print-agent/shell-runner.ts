import { Injectable } from '@nestjs/common';
import { execFile, spawn } from 'child_process';

/**
 * Thin wrapper around OS commands so printer discovery and raw printing can be
 * unit-tested with a mock instead of touching the real spooler.
 */
export abstract class ShellRunner {
  /** Run a command and resolve its stdout. */
  abstract run(cmd: string, args: string[]): Promise<string>;
  /** Run a command, piping `input` to its stdin (used for raw print jobs). */
  abstract runWithInput(cmd: string, args: string[], input: Buffer): Promise<void>;
}

@Injectable()
export class DefaultShellRunner extends ShellRunner {
  run(cmd: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      // execFile (not exec) — args are passed as argv, never through a shell.
      execFile(cmd, args, { timeout: 5000 }, (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout?.toString() ?? '');
      });
    });
  }

  runWithInput(cmd: string, args: string[], input: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args);
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`)),
      );
      child.stdin.end(input);
    });
  }
}
