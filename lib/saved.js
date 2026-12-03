// Saved jobs: a list of job ids kept in a JSON file on the server.
// We store only ids, so the job details always come from jobs.json.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

export const DEFAULT_SAVED_PATH = fileURLToPath(new URL("../data/saved.json", import.meta.url));

// Read-then-write is not atomic, so two quick requests could overwrite each
// other. Each file gets a queue and only one change runs at a time.
const queues = new Map();

function enqueue(path, task) {
  const previous = queues.get(path) ?? Promise.resolve();
  const next = previous.then(task);
  queues.set(path, next.catch(() => {})); // a failed task must not block the queue
  return next;
}

/** The saved job ids, oldest first. A missing file means nothing saved yet. */
export async function readSavedIds(path = DEFAULT_SAVED_PATH) {
  let raw;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  const ids = JSON.parse(raw);
  if (!Array.isArray(ids)) throw new Error(`Saved jobs file is not a list: ${path}`);
  return ids;
}

// On Windows, antivirus or the search indexer can briefly lock a file we just
// wrote, so renaming over it fails with EPERM, EBUSY or EACCES. Waiting a
// moment and trying again fixes it. Any other error is thrown straight away.
async function renameWithRetry(from, to, attempts = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (err) {
      const locked = ["EPERM", "EBUSY", "EACCES"].includes(err.code);
      if (!locked || attempt >= attempts) throw err;
      await sleep(20 * attempt);
    }
  }
}

// Write to a temp file, then rename, so a crash never leaves half a file.
async function writeSavedIds(path, ids) {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  await writeFile(temp, JSON.stringify(ids, null, 2) + "\n", "utf8");
  await renameWithRetry(temp, path);
}

/** Saves a job id. Saving the same id again changes nothing. */
export function addSavedId(path, jobId) {
  return enqueue(path, async () => {
    const ids = await readSavedIds(path);
    if (ids.includes(jobId)) return { added: false, ids };
    const updated = [...ids, jobId];
    await writeSavedIds(path, updated);
    return { added: true, ids: updated };
  });
}

/** Removes a job id. `removed` is false if it was not saved. */
export function removeSavedId(path, jobId) {
  return enqueue(path, async () => {
    const ids = await readSavedIds(path);
    if (!ids.includes(jobId)) return { removed: false, ids };
    const updated = ids.filter((id) => id !== jobId);
    await writeSavedIds(path, updated);
    return { removed: true, ids: updated };
  });
}