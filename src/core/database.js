// A project key is local to this installation. Opening a second copy of an
// archive allocates another key without changing its internal ids.
const connection = new Promise((resolve, reject) => {
  const request = indexedDB.open('glc-visual', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('projects');
    request.result.createObjectStore('results');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function query(store, key) {
  const db = await connection;
  return new Promise((resolve, reject) => {
    const table = db.transaction(store).objectStore(store);
    const request = key === undefined ? table.getAll() : table.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const recent = async () => (await query('projects')).sort((a, b) => b.updated - a.updated);
export const getProject = key => query('projects', key);
export const getResult = (key, result) => query('results', [key, result]);

export async function persist(key, project, records = [], remove = []) {
  const db = await connection;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['projects', 'results'], 'readwrite');
    if (project) tx.objectStore('projects').put({ key, project, updated: Date.now() }, key);
    else tx.objectStore('projects').delete(key);
    for (const record of records) tx.objectStore('results').put(record, [key, record.id]);
    for (const id of remove) tx.objectStore('results').delete([key, id]);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('Could not store project'));
  });
}

// Only GLC result records and projects live in these two stores. Keep the
// Studio draft and preferences, which have a separate lifetime.
export async function clearHistory() {
  const db=await connection;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['projects','results'],'readwrite');
    for (const name of ['projects','results']) tx.objectStore(name).clear();
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error??new Error('Could not clear calculation history'));
  });
}
