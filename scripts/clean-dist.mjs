/**
 * Empty `dist/` before a production build.
 *
 * Node's recursive `fs.rmSync` silently leaves files behind on some Windows
 * paths, and Vite's own `emptyOutDir` has the same failure here — either way
 * stale hashed assets survive into the next build and end up precached by the
 * service worker forever. Deleting entry by entry with `unlinkSync`/`rmdirSync`
 * is reliable everywhere, so that is what this does.
 */
import { existsSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
if (existsSync(DIST)) {
  const clean = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        clean(path);
        rmdirSync(path);
      } else {
        unlinkSync(path);
      }
    }
  };
  clean(DIST);
}
