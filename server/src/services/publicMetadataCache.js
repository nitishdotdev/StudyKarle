"use strict";

// Only call this with catalog metadata already designed for anonymous users.
// No identity, payment, entitlement decision, thumbnail bytes or negative results.
function createPublicMetadataCache({ now = Date.now, ttl = 15000, maxEntries = 48, maxBytes = 512 * 1024, maxFlights = 16 } = {}) {
  const entries = new Map();
  const flights = new Map();
  let bytes = 0;
  function remove(key) {
    bytes -= entries.get(key).size;
    entries.delete(key);
  }
  return function lookup(key, load, retain = true) {
    if (entries.has(key)) {
      const entry = entries.get(key);
      if (entry.expires > now()) return Promise.resolve(entry.value);
      remove(key);
    }
    if (flights.has(key)) return flights.get(key);
    if (flights.size >= maxFlights) return Promise.resolve().then(load);
    const pending = Promise.resolve().then(load).then((value) => {
      if (!retain) return value;
      const size = Buffer.byteLength(JSON.stringify(value));
      if (size <= maxBytes) {
        while (entries.size >= maxEntries || bytes + size > maxBytes) {
          remove(entries.keys().next().value);
        }
        entries.set(key, { value, size, expires: now() + ttl });
        bytes += size;
      }
      return value;
    }).finally(() => flights.delete(key));
    flights.set(key, pending);
    return pending;
  };
}

module.exports = { createPublicMetadataCache };
