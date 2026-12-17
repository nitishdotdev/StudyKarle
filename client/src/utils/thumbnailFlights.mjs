// Share only network requests that have not yet completed. No settled private
// image bytes, denied results, user identifiers or permission decisions persist.
export function createThumbnailFlights(maxEntries = 24) {
  const owners = new WeakMap();
  let entries = 0;
  return function request(owner, path, load) {
    let paths = owners.get(owner);
    if (!paths) owners.set(owner, paths = new Map());
    if (paths.has(path)) return paths.get(path);
    if (entries >= maxEntries) return Promise.resolve().then(load);
    entries += 1;
    const pending = Promise.resolve().then(load).finally(() => {
      paths.delete(path);
      entries -= 1;
    });
    paths.set(path, pending);
    return pending;
  };
}
