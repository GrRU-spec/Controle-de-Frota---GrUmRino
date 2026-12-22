const DB_NAME = 'controle-frota-arquivos';
const STORE = 'anexos';
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function saveAttachment(file) {
  const db = await openDb();
  const id = crypto.randomUUID();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ id, name: file.name, type: file.type, size: file.size, blob: file, createdAt: new Date().toISOString() });
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  db.close();
  return { id, name: file.name, type: file.type, size: file.size };
}
export async function getAttachment(id) {
  const db = await openDb();
  const value = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close(); return value;
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
export async function exportAttachments(ids) {
  const output = [];
  for (const id of [...new Set(ids.filter(Boolean))]) {
    const item = await getAttachment(id);
    if (!item?.blob) continue;
    output.push({ id: item.id, name: item.name, type: item.type, bytes: toBase64(new Uint8Array(await item.blob.arrayBuffer())) });
  }
  return output;
}
export async function importAttachments(items = []) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const item of items) {
      const binary = atob(item.bytes);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      store.put({ id: item.id, name: item.name, type: item.type, size: bytes.byteLength, blob: new Blob([bytes], { type: item.type }) });
    }
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  db.close();
}
