/**
 * CLI logger with Consola and picocolors for styled output.
 * Call setDebug(true) when --debug is used so debug logs are shown.
 */

import { createConsola } from "consola";
import pc from "picocolors";

let debugEnabled = false;

const consola = createConsola({
  formatOptions: { date: false },
});

/** Colorize a file path for terminal output. */
export function pathLabel(path: string): string {
  return pc.cyan(path);
}

/** Enable or disable debug output (e.g. when --debug flag is set). */
export function setDebug(enabled: boolean): void {
  debugEnabled = enabled;
}

export const logger = {
  info: (msg: string, ...args: unknown[]) => consola.info(msg, ...args),
  success: (msg: string, ...args: unknown[]) => consola.success(msg, ...args),
  warn: (msg: string, ...args: unknown[]) => consola.warn(msg, ...args),
  error: (msg: string, ...args: unknown[]) => consola.error(msg, ...args),
  debug: (msg: string, ...args: unknown[]) => {
    if (debugEnabled) consola.debug(msg, ...args);
  },
};
