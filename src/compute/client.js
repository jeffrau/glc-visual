// A request is always JSON data. Termination is the only portable interrupt on Pages.
export function createClient(onProgress) {
  const worker = new Worker(new URL('workers/glc-worker.js', document.baseURI), { type: 'module' });
  let next = 0, closed = false;
  const pending = new Map();

  function close(reason = new DOMException('Cancelled', 'AbortError')) {
    closed = true;
    worker.terminate();
    for (const { reject } of pending.values()) reject(reason);
    pending.clear();
  }
  worker.onerror = event => close(new Error(event.message ||
    'The calculation worker stopped. Try a lower order or run GLC natively.'));
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id);
    if (!job) return;
    if (data.type === 'progress' || data.type === 'log') {
      onProgress?.(data);
      return;
    }
    pending.delete(data.id);
    if (data.type === 'error') {
      job.reject(Object.assign(new Error(data.error.message), data.error));
    } else {
      job.resolve(data.value);
    }
  };
  function request(op, fields = {}) {
    return new Promise((resolve, reject) => {
      if (closed) return reject(new DOMException('Cancelled', 'AbortError'));
      const id = ++next;
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...fields, op, id });
    });
  }
  return { request, close };
}
