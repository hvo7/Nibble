import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Project root, resolved from this file so scripts work from any working directory. */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** True when the module at `moduleUrl` was run directly with `node`, not imported. */
export const isMain = moduleUrl => Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(moduleUrl);
