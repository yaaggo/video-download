import { randomUUID } from 'node:crypto';

/**
 * In-memory jobs. `run(job, update)` does the work and calls update({...}) with progress;
 * it should end with update({status:'done', filePath}). `onExpire(job)` cleans up files.
 */
export function createJobStore({ ttlMs, maxConcurrent, run, onExpire = () => {} }) {
  const jobs = new Map();
  const queue = [];
  let active = 0;

  function update(job, patch) {
    Object.assign(job, patch);
    for (const fn of job.listeners) fn(publicState(job));
  }

  function pump() {
    while (active < maxConcurrent && queue.length) {
      const job = queue.shift();
      active++;
      update(job, { status: 'downloading', progress: 0 });
      Promise.resolve()
        .then(() => run(job, (patch) => update(job, patch)))
        .catch((err) => update(job, { status: 'error', error: err?.message || 'erro' }))
        .finally(() => {
          active--;
          if (job.status !== 'done' && job.status !== 'error') update(job, { status: 'error', error: 'falhou' });
          pump();
        });
    }
  }

  function remove(job) {
    jobs.delete(job.id);
    clearTimeout(job.timer);
    try { onExpire(job); } catch { /* ignore */ }
  }

  return {
    create(params) {
      const job = { id: randomUUID(), params, status: 'queued', progress: 0, error: null,
        filePath: null, listeners: new Set(), createdAt: Date.now() };
      job.timer = setTimeout(() => remove(job), ttlMs);
      job.timer.unref?.();
      jobs.set(job.id, job);
      queue.push(job);
      pump();
      return job;
    },
    get(id) { return jobs.get(id) ?? null; },
    /** Hands the finished job out once, then forgets it. */
    take(id) {
      const job = jobs.get(id);
      if (!job || job.status !== 'done') return null;
      jobs.delete(id);
      clearTimeout(job.timer);
      return job;
    },
    subscribe(job, fn) { job.listeners.add(fn); return () => job.listeners.delete(fn); },
    publicState,
    clear() { for (const job of [...jobs.values()]) remove(job); },
  };
}

export function publicState(job) {
  return { id: job.id, status: job.status, progress: job.progress, error: job.error };
}
