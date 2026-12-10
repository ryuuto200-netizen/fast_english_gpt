let database;

export function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('fast-english-study', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('records');
    request.onsuccess = () => { database = request.result; resolve(); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('別のタブを閉じてから開き直してください。'));
  });
}

export function read(key) {
  if (!database) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const request = database.transaction('records').objectStore('records').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function write(entries) {
  return new Promise((resolve, reject) => {
    if (!database) return reject(new Error('端末に保存できません。'));
    const transaction = database.transaction('records', 'readwrite');
    const store = transaction.objectStore('records');
    for (const [key, value] of Object.entries(entries)) store.put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}
