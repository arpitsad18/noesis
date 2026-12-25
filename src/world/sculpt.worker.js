import { PART_KEYS, sculpt } from './sculpt.js';

for (const key of PART_KEYS) {
  const mesh = sculpt(key);
  self.postMessage({ key, mesh }, [mesh.data.buffer, mesh.index.buffer]);
}
self.postMessage({ done: true });
