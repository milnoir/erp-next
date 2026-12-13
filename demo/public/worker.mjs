// Each page gets a private Python interpreter running the starter's unmodified synthetic handlers.
import {loadPyodide} from '/pyodide/pyodide.mjs';

async function start() {
  const [py, response] = await Promise.all([loadPyodide(), fetch('./sample.zip')]);
  if (!response.ok) throw new Error('Sample data unavailable');
  py.unpackArchive(await response.arrayBuffer(), 'zip');
  return py.runPython('import request\nrequest');
}

const ready = start();
ready.catch(error => {
  console.error(error);
  self.postMessage({failed: true});
});

self.onmessage = async ({data: {id, method, path, mime, body, locale, snapshot}}) => {
  try {
    const api = await ready;
    if (!id) {
      if (snapshot) api.restore(snapshot);
      return;
    }
    const result = JSON.parse(api.handle(method, path, mime, new Uint8Array(body), locale));
    self.postMessage({id, result});
  } catch (error) {
    console.error(error);
    self.postMessage({id, failed: true});
  }
};
