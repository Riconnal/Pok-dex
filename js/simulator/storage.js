(() => {
  'use strict';

  const storageKey = id => 'cardex.opening.v1.' + id;
  const pullKey = pull => pull.number + ':' + pull.finish;

  function emptyBox() {
    return { packs: null, sessions: [], opened: 0, selectedPack: 0 };
  }

  function emptyRecord() {
    return {
      shelf: Array.from({ length: 3 }, emptyBox), selectedBox: 0,
      boxes: 0, packs: 0, cards: 0, inventory: {}, recent: [],
    };
  }

  function migrateRecord(record) {
    if (Array.isArray(record.shelf) && record.shelf.length) {
      for (const box of record.shelf) {
        box.sessions.forEach((session, index) => {
          if (!session) return;
          const firstMissing = session.seen.indexOf(false);
          const lastSeen = session.seen.lastIndexOf(true);
          if (firstMissing !== -1 && firstMissing < lastSeen) {
            collectThrough(record, box, box.packs[index], session, lastSeen);
          }
        });
      }
      return record;
    }
    const { box, session, ...statistics } = record;
    const next = { ...emptyRecord(), ...statistics };
    if (box?.packs?.length) {
      const sessions = box.packs.map((pack, index) => {
        const active = session?.index === index;
        const count = active ? session.seen : index < box.opened ? pack.length : 0;
        if (!count) return null;
        return {
          current: count - 1,
          seen: Array.from({ length: pack.length }, (_, card) => card < count),
          summary: active ? session.summary : count === pack.length,
        };
      });
      next.shelf.unshift({
        packs: box.packs, sessions, opened: box.opened, selectedPack: session?.index ?? 0, legacy: true,
      });
      next.selectedBox = 1;
    }
    return next;
  }

  function readRecord(storage, key, fallback) {
    try {
      const record = JSON.parse(storage.getItem(key));
      return record && record.inventory && Array.isArray(record.recent) ? migrateRecord(record) : fallback;
    } catch {
      return fallback;
    }
  }

  function selectedBox(record) {
    return record.shelf[record.selectedBox];
  }

  function addBox(record) {
    record.selectedBox = record.shelf.push(emptyBox()) - 1;
  }

  function nextUnfinishedPack(box, packsPerBox) {
    for (let offset = 1; offset < packsPerBox; offset++) {
      const index = (box.selectedPack + offset) % packsPerBox;
      if (!box.sessions[index]?.seen.every(Boolean)) return index;
    }
    return -1;
  }

  function beginPack(record, makeBox) {
    const box = selectedBox(record);
    if (box.sessions[box.selectedPack]) return false;
    box.packs ??= makeBox();
    box.sessions[box.selectedPack] = {
      current: 0, seen: Array(box.packs[box.selectedPack].length).fill(false), summary: false,
    };
    revealCard(record, 0);
    return true;
  }

  function revealCard(record, index) {
    const box = selectedBox(record);
    const session = box.sessions[box.selectedPack];
    const pack = box.packs?.[box.selectedPack];
    if (!session || !pack?.[index]) return;
    session.current = index;
    collectThrough(record, box, pack, session, index);
  }

  function collectThrough(record, box, pack, session, index) {
    const wasComplete = session.seen.every(Boolean);
    for (let position = 0; position <= index; position++) {
      if (session.seen[position]) continue;
      session.seen[position] = true;
      const key = pullKey(pack[position]);
      record.inventory[key] = (record.inventory[key] ?? 0) + 1;
      record.cards++;
    }
    if (!wasComplete && session.seen.every(Boolean)) {
      box.opened++;
      record.packs++;
      if (box.opened === box.packs.length) record.boxes++;
      record.recent.unshift(pack);
      record.recent.length = Math.min(record.recent.length, 24);
    }
  }

  function summarizePack(record) {
    const box = selectedBox(record);
    const session = box.sessions[box.selectedPack];
    if (!session) return;
    const pack = box.packs[box.selectedPack];
    collectThrough(record, box, pack, session, pack.length - 1);
    session.summary = true;
  }

  globalThis.CardexSimulator ??= {};
  Object.assign(globalThis.CardexSimulator, {
    storageKey, emptyRecord, readRecord, selectedBox, addBox, nextUnfinishedPack,
    beginPack, revealCard, summarizePack,
  });
})();
