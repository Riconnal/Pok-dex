(() => {
  'use strict';

  function choose(items, random) {
    return items[Math.floor(random() * items.length)];
  }

  function weightedChoice(options, random) {
    let draw = random() * options.reduce((sum, option) => sum + option.weight, 0);
    return options.find(option => (draw -= option.weight) < 0) ?? options.at(-1);
  }

  function matches(card, pool) {
    return (!pool.rarity || pool.rarity === card.rarity)
      && (!pool.range || (card.number >= pool.range[0] && card.number <= pool.range[1]))
      && (!pool.numbers || pool.numbers.includes(card.number))
      && (!pool.mirror || card.mirror);
  }

  function makeBox(set, catalog, random = Math.random) {
    const pools = Object.fromEntries(Object.entries(set.pools).map(([id, rule]) => [
      id, catalog.filter(card => matches(card, rule)).map(card => card.number),
    ]));
    const packs = Array.from({ length: set.packsPerBox }, () => Array(set.slots.length).fill(null));
    const byNumber = new Map(catalog.map(card => [card.number, card]));

    function place(rule, usedPacks) {
      const replaced = Object.entries(rule.replace ?? {});
      const available = packs.flatMap((pack, index) => (
        usedPacks.has(index) || replaced.some(([position]) => pack[position - 1])
      ) ? [] : rule.positions.filter(position => !pack[position - 1]).map(position => ({ index, position })));
      if (!available.length) throw new Error('卡包配置没有足够的特殊卡位');
      const { index, position } = choose(available, random);
      for (const [slot, pool] of replaced) packs[index][slot - 1] = pool;
      packs[index][position - 1] = rule.pool;
      usedPacks.add(index);
    }

    for (const rule of set.guaranteed) {
      const usedPacks = new Set();
      for (let remaining = rule.count; remaining > 0; remaining--) place(rule, usedPacks);
    }

    let bonusRoll = random();
    const bonus = set.bonus.find(tier => (bonusRoll -= tier.probability) < 0);
    if (bonus) place(weightedChoice(bonus.options, random), new Set());

    const usedArt = new Set();
    return packs.map(pack => {
      const used = new Set();
      return pack.map((replacement, index) => {
        const pool = replacement ?? set.slots[index];
        const uniqueArt = set.pools[pool].rarity === 'AR';
        const candidates = pools[pool].filter(number => !used.has(number) && (!uniqueArt || !usedArt.has(number)));
        if (!candidates.length) throw new Error('卡池没有足够的卡牌：' + pool);
        const number = choose(candidates, random);
        const card = byNumber.get(number);
        used.add(number);
        if (uniqueArt) usedArt.add(number);
        return {
          number,
          finish: set.pools[pool].mirror ? (random() < 0.5 ? 'energy' : card.mirror) : card.rarity,
        };
      });
    });
  }

  globalThis.CardexSimulator ??= {};
  Object.assign(globalThis.CardexSimulator, { makeBox });
})();
