(() => {
  'use strict';

  const m2a = {
    id: 'M2a',
    name: '超级进化梦想',
    suffix: 'ex',
    originalName: 'MEGA DREAM ex',
    edition: '日版',
    packArt: 'booster.png',
    tearAt: 25,
    artDirectory: new URL('assets/packs/m2a/', document.baseURI),
    printedTotal: 193,
    packsPerBox: 10,
    pools: {
      pokemon: { rarity: 'N', range: [1, 144] },
      rare: { rarity: 'R' },
      mirror: { mirror: true },
      ex: { rarity: 'RR' },
      trainer: { range: [146, 193] },
      art: { rarity: 'AR' },
      attack: { rarity: 'MA' },
      itemSR: { numbers: [214, 215, 216, 217, 218, 222] },
      supporterSR: { range: [219, 221] },
      pokemonSAR: { range: [233, 246] },
      supporterSAR: { range: [247, 249] },
      ultra: { rarity: 'MUR' },
    },
    slots: ['pokemon', 'pokemon', 'pokemon', 'pokemon', 'rare', 'rare', 'mirror', 'ex', 'trainer', 'trainer'],
    guaranteed: [
      { pool: 'art', count: 3, positions: [7] },
      { pool: 'attack', count: 1, positions: [8] },
      { pool: 'itemSR', count: 1, positions: [7] },
    ],
    bonus: [
      { name: '支援者 SR', probability: 0.10, options: [{ pool: 'supporterSR', positions: [7], weight: 1 }] },
      { name: 'SAR', probability: 0.36, options: [
        { pool: 'pokemonSAR', positions: [8], weight: 14 },
        { pool: 'supporterSAR', positions: [8], replace: { 6: 'mirror', 7: 'ex' }, weight: 3 },
      ] },
      { name: 'MUR', probability: 0.01, options: [{ pool: 'ultra', positions: [8], weight: 1 }] },
    ],
    rulesNote: '第 1–4 张为平卡宝可梦，第 5–6 张为 R 闪，第 7 张为镜面闪、AR 或 SR，第 8 张为宝可梦 ex（含 145 号太乐巴戈斯 ex），第 9–10 张为 146–193 号训练家或特殊能量。支援者 SAR 包的第 5–8 张依次为 R 闪、镜面闪、宝可梦 ex、支援者 SAR。每盒的额外稀有位在支援者 SR、SAR、MUR 中至多出现一张。',
    sources: [
      { title: '官方产品与镜面规格', url: 'https://www.pokemon-card.com/ex/m2a/' },
      { title: '开箱封入汇总', url: 'https://pokemon-infomation.com/pull-rates-megadreamex/' },
      { title: '开箱封入交叉参考', url: 'https://pokecazilla.com/column/m2a-pickup-cards/' },
      { title: '卡表与镜面款式', url: 'https://tcgguy.com/blogs/card-lists/pokemon-mega-dream-ex-japanese-card-list' },
      { title: '中文卡名', url: 'https://wiki.52poke.com/zh-hans/超级进化梦想ex（TCG）' },
    ],
  };

  const sets = [m2a];

  function cardImage(set, number) {
    return new URL(String(number).padStart(3, '0') + '.jpg', set.artDirectory).href;
  }

  globalThis.CardexSimulator ??= {};
  Object.assign(globalThis.CardexSimulator, { sets, cardImage });
})();
