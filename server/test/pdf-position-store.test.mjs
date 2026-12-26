import test from "node:test";
import assert from "node:assert/strict";
import {
  savePdfPosition,
  readPdfPosition,
  clearPdfPosition,
} from "../../client/src/utils/pdfPositionStore.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: function (key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem: function (key, value) {
      map.set(key, String(value));
    },
    removeItem: function (key) {
      map.delete(key);
    },
  };
}

test("pdf reading position is restored for the same user and note", () => {
  const storage = memoryStorage();
  savePdfPosition("user-a", "1", 7, { storage: storage });
  assert.equal(readPdfPosition("user-a", "1", { storage: storage }), 7);
});

test("pdf reading position is isolated per user", () => {
  const storage = memoryStorage();
  savePdfPosition("user-a", "1", 4, { storage: storage });
  assert.equal(readPdfPosition("user-b", "1", { storage: storage }), null);
});

test("pdf reading position is isolated by resource type", () => {
  const storage = memoryStorage();
  savePdfPosition("user-a", "202ac320-4af0-4ed8-b963-087c9027aa21", 4, {
    storage,
    resourceType: "drive",
  });
  savePdfPosition("user-a", "33", 9, {
    storage,
    resourceType: "note",
  });
  assert.equal(
    readPdfPosition("user-a", "202ac320-4af0-4ed8-b963-087c9027aa21", {
      storage,
      resourceType: "drive",
    }),
    4
  );
  assert.equal(
    readPdfPosition("user-a", "33", {
      storage,
      resourceType: "note",
    }),
    9
  );
});

test("invalid pages are not persisted", () => {
  const storage = memoryStorage();
  assert.equal(savePdfPosition("user-a", "1", 0, { storage: storage }), false);
  assert.equal(savePdfPosition("user-a", "1", -2, { storage: storage }), false);
  assert.equal(savePdfPosition("user-a", "", 3, { storage: storage }), false);
  assert.equal(savePdfPosition("", "1", 3, { storage: storage }), false);
  assert.equal(readPdfPosition("user-a", "1", { storage: storage }), null);
});

test("clearPdfPosition removes only that note for that user", () => {
  const storage = memoryStorage();
  savePdfPosition("user-a", "1", 3, { storage: storage });
  savePdfPosition("user-a", "2", 9, { storage: storage });
  clearPdfPosition("user-a", "1", { storage: storage });
  assert.equal(readPdfPosition("user-a", "1", { storage: storage }), null);
  assert.equal(readPdfPosition("user-a", "2", { storage: storage }), 9);
});
