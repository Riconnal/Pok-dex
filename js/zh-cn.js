(function() {
  'use strict';

  const CATEGORY_ORDER = [
    '草', '火', '水', '雷', '超', '斗', '恶', '钢', '妖', '龙', '无色',
    '物品', '宝可梦道具', '支援者', '竞技场', '特殊能量', '基本能量'
  ];
  const CATEGORY_RANK = new Map(CATEGORY_ORDER.map((value, index) => [value, index]));
  const RARITY_ORDER = ['C', 'U', 'R', 'RR', 'RRR', 'SR', 'SSR', 'AR', 'SAR', 'HR', 'UR', 'ACE', 'PR', '无标记', '未标注'];
  const RARITY_RANK = new Map(RARITY_ORDER.map((value, index) => [value, index]));
  const PRODUCT_ORDER = new Map();
  const SORT_FIELDS = [
    { value: 'category', label: '属性排序' },
    { value: 'natural', label: '自然排序' },
    { value: 'number', label: '卡牌编号' },
    { value: 'name', label: '名称' },
    { value: 'rarity', label: '稀有度' },
    { value: 'product', label: '卡包' }
  ];
  const FILTERS = [
    { key: 'cardType', label: '卡牌类型' },
    { key: 'category', label: '属性 / 类别' },
    { key: 'stageLabel', label: '进化阶段' },
    { key: 'rarity', label: '稀有度' },
    { key: 'products', label: '卡包' },
    { key: 'regulationMark', label: '赛制标记' },
    { key: 'pokedexStatus', label: '图鉴编号' }
  ];
  const PAGE_SIZE = 120;
  const state = {
    cards: [],
    filteredCards: [],
    filters: Object.fromEntries(FILTERS.map(filter => [filter.key, []])),
    sortRules: [{ field: 'category', order: 'asc' }],
    collapseName: false,
    collapseArtwork: false,
    searchQuery: '',
    visibleCount: PAGE_SIZE
  };
  const controls = new Map();
  const el = {};

  function cacheElements() {
    el.siteHeader = document.querySelector('.site-header');
    el.filterDock = document.getElementById('filter-dock');
    el.filtersBar = document.getElementById('filters-bar');
    el.filterPanel = document.getElementById('filter-panel');
    el.filterPanelInner = document.getElementById('filter-panel-inner');
    el.filterSpace = document.getElementById('filter-space');
    el.filterToggle = document.getElementById('filter-toggle');
    el.filterSummary = document.getElementById('filter-summary');
    el.search = document.getElementById('search-input');
    el.filtersGroup = document.getElementById('filters-group');
    el.sortRules = document.getElementById('sort-rules');
    el.addSort = document.getElementById('add-sort-btn');
    el.collapseName = document.getElementById('collapse-name-toggle');
    el.collapseArtwork = document.getElementById('collapse-artwork-toggle');
    el.reset = document.getElementById('reset-btn');
    el.cardsGrid = document.getElementById('cards-grid');
    el.loadMore = document.getElementById('load-more');
    el.empty = document.getElementById('empty-state');
    el.cardCount = document.getElementById('card-count');
    el.resultCount = document.getElementById('result-count');
    el.totalCount = document.getElementById('total-count');
    el.filterTags = document.getElementById('filter-tags');
    el.detail = document.getElementById('card-detail');
    el.detailContent = document.getElementById('detail-content');
  }

  async function init() {
    cacheElements();
    try {
      const response = await fetch('data/zh-cn-cards.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      state.cards = await response.json();
      state.cards.forEach(card => {
        const detailText = (card.details || []).flatMap(field => [field.label, field.value]);
        card._searchText = [
          card.name, card.id, card.cardType, card.category, card.regulationMark,
          card.rarity, card.collectionNumber, card.pokedexNumber,
          ...(card.products || []), ...detailText
        ].join(' ').toLocaleLowerCase('zh-CN');
      });
    } catch (error) {
      console.error('Failed to load Simplified Chinese card data:', error);
      el.empty.style.display = 'block';
      el.empty.textContent = '简中卡牌数据加载失败';
      return;
    }

    el.cardCount.textContent = state.cards.length.toLocaleString('zh-CN');
    el.totalCount.textContent = state.cards.length.toLocaleString('zh-CN');
    setupFilters();
    setupSortRules();
    setupEvents();
    setupFilterDock();
    applyFilters();
  }

  function sortFilterValues(key, values) {
    const unique = [...new Set(values.filter(Boolean))];
    if (key === 'category') {
      return unique.sort((a, b) => rankCategory(a) - rankCategory(b) || compareText(a, b));
    }
    if (key === 'regulationMark') {
      return unique.sort((a, b) => {
        if (a === '无标记') return 1;
        if (b === '无标记') return -1;
        return compareText(a, b);
      });
    }
    if (key === 'rarity') {
      return unique.sort((a, b) => rankRarity(a) - rankRarity(b) || compareText(a, b));
    }
    return unique.sort(compareText);
  }

  function setupFilters() {
    const productValues = [...new Set(state.cards.flatMap(card => card.products || []))];
    productValues.forEach((name, index) => PRODUCT_ORDER.set(name, index));
    FILTERS.forEach(filter => {
      const values = state.cards.flatMap(card => filterValuesForCard(card, filter.key));
      const orderedValues = filter.key === 'products'
        ? [...new Set(values.filter(Boolean))]
        : sortFilterValues(filter.key, values);
      createFilter(filter.key, filter.label, orderedValues);
    });
  }

  function filterValuesForCard(card, key) {
    if (key === 'products') return card.products || [];
    if (key === 'pokedexStatus') {
      return card.cardType === '宝可梦' && !card.pokedexNumber ? ['缺少图鉴编号'] : [];
    }
    if (key === 'stageLabel') {
      const value = (card.details || []).find(field => field.label === '进化阶段')?.value;
      return value ? [value] : [];
    }
    return card[key] ? [card[key]] : [];
  }

  function createFilter(key, label, values) {
    const menu = document.createElement('details');
    menu.className = 'filter-menu';
    const summary = document.createElement('summary');
    summary.className = 'filter-trigger';
    const title = document.createElement('span');
    title.textContent = label;
    const selected = document.createElement('span');
    selected.className = 'filter-selection';
    summary.append(title, selected);

    const options = document.createElement('div');
    options.className = 'filter-options';
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', label);
    const checks = new Map();
    const valueGroups = key === 'products' ? groupProductValues(values) : [['', values]];
    valueGroups.forEach(([groupName, groupValues]) => {
      if (groupName) {
        const heading = document.createElement('div');
        heading.className = 'filter-options-heading';
        heading.textContent = groupName;
        options.appendChild(heading);
      }
      groupValues.forEach(value => {
        const option = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = value;
        option.append(checkbox, document.createTextNode(value));
        options.appendChild(option);
        checks.set(value, checkbox);
      });
    });

    options.addEventListener('change', () => {
      state.filters[key] = [...checks].filter(([, checkbox]) => checkbox.checked).map(([value]) => value);
      syncFilterControl(key);
      updateFilterTags();
      applyFilters();
    });
    menu.append(summary, options);
    el.filtersGroup.appendChild(menu);
    controls.set(key, { menu, selected, checks });
    syncFilterControl(key);
  }

  function groupProductValues(values) {
    const groups = new Map();
    values.forEach(name => {
      const category = productCategory(name);
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(name);
    });
    return [...groups];
  }

  function productCategory(name) {
    if (name.startsWith('补充包')) return '补充包';
    if (/^宝石包\s*VOL\./i.test(name)) return '宝石包';
    if (name.startsWith('收集啦151')) return '收集啦151';
    if (name.startsWith('起始卡组')) return '起始卡组';
    if (name.includes('强化包')) return '强化包';
    if (name.includes('改造包')) return '改造包';
    if (name.includes('奖赏包')) return '奖赏包';
    if (name.includes('专题包') || name.includes('特别包')) return '专题包 / 特别包';
    if (name.startsWith('特典卡')) return '特典卡';
    if (name.includes('对战派对')) return '对战派对';
    if (name.includes('大师赛') || name.includes('世界锦标赛') || name.includes('城市赛') || name.includes('超级赛')) return '赛事产品';
    if (name.includes('卡组')) return '卡组';
    if (name.includes('礼盒') || name.includes('套装') || name.includes('卡册') || name.includes('卡套')
      || name.includes('徽章') || name.includes('挂件') || name.includes('展示') || name.includes('毛绒玩具')) return '礼盒 / 周边';
    if (name.includes('组合')) return '组合产品';
    return '其他产品';
  }

  function syncFilterControl(key) {
    const control = controls.get(key);
    const values = state.filters[key] || [];
    control.checks.forEach((checkbox, value) => { checkbox.checked = values.includes(value); });
    control.selected.textContent = values.length ? `已选 ${values.length}` : '全部';
  }

  function setupSortRules() {
    renderSortRules();
    el.addSort.addEventListener('click', () => {
      state.sortRules.push({ field: 'category', order: 'asc' });
      renderSortRules();
      el.sortRules.lastElementChild.querySelector('select').focus({ preventScroll: true });
      updateFilterSummary();
    });
  }

  function renderSortRules() {
    el.sortRules.replaceChildren();
    state.sortRules.forEach((rule, index) => {
      const row = document.createElement('div');
      row.className = 'sort-rule';
      const field = document.createElement('select');
      field.className = 'sort-select';
      field.setAttribute('aria-label', `第 ${index + 1} 项排序字段`);
      SORT_FIELDS.forEach(option => {
        const item = document.createElement('option');
        item.value = option.value;
        item.textContent = option.label;
        item.selected = option.value === rule.field;
        field.appendChild(item);
      });
      const order = document.createElement('select');
      order.className = 'sort-select sort-order-select';
      order.setAttribute('aria-label', `第 ${index + 1} 项排序方向`);
      [['asc', '↑'], ['desc', '↓']].forEach(([value, label]) => {
        const item = document.createElement('option');
        item.value = value;
        item.textContent = label;
        item.selected = value === rule.order;
        order.appendChild(item);
      });
      const remove = document.createElement('button');
      remove.className = 'sort-remove-btn';
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `移除第 ${index + 1} 项排序`);
      remove.hidden = state.sortRules.length === 1;

      field.addEventListener('change', event => {
        state.sortRules[index].field = event.target.value;
        applyFilters();
      });
      order.addEventListener('change', event => {
        state.sortRules[index].order = event.target.value;
        applyFilters();
      });
      remove.addEventListener('click', () => {
        state.sortRules.splice(index, 1);
        renderSortRules();
        applyFilters();
      });
      row.append(field, order, remove);
      el.sortRules.appendChild(row);
    });
  }

  function setupEvents() {
    el.search.addEventListener('input', () => {
      state.searchQuery = el.search.value.trim().toLocaleLowerCase('zh-CN');
      applyFilters();
    });
    el.collapseName.addEventListener('change', event => {
      state.collapseName = event.target.checked;
      if (state.collapseName) {
        state.collapseArtwork = false;
        el.collapseArtwork.checked = false;
      }
      applyFilters();
    });
    el.collapseArtwork.addEventListener('change', event => {
      state.collapseArtwork = event.target.checked;
      if (state.collapseArtwork) {
        state.collapseName = false;
        el.collapseName.checked = false;
      }
      applyFilters();
    });
    el.reset.addEventListener('click', resetFilters);
    el.loadMore.addEventListener('click', () => {
      state.visibleCount += PAGE_SIZE;
      renderCards();
    });
    el.detail.addEventListener('click', event => {
      if (event.target === el.detail) el.detail.close();
    });
    document.addEventListener('click', event => {
      controls.forEach(({ menu }) => {
        if (!menu.contains(event.target)) menu.open = false;
      });
    });
  }

  function setupFilterDock() {
    let compact = false;
    let expanded = true;
    let dockTop = 0;
    let barHeight = 0;

    function setExpanded(open) {
      expanded = open;
      if (!open) controls.forEach(({ menu }) => { menu.open = false; });
      el.filterDock.classList.toggle('is-expanded', open);
      el.filterToggle.setAttribute('aria-expanded', String(open));
    }
    function updateScrollState() {
      const nextCompact = el.filterSpace.getBoundingClientRect().bottom <= dockTop + barHeight + 1;
      if (nextCompact === compact) return;
      compact = nextCompact;
      el.filterToggle.hidden = !compact;
      el.filterDock.classList.toggle('is-compact', compact);
      setExpanded(!compact);
    }
    function measureDock() {
      dockTop = el.siteHeader.getBoundingClientRect().height;
      barHeight = el.filtersBar.getBoundingClientRect().height;
      el.filterDock.style.setProperty('--dock-top', `${dockTop}px`);
      el.filterDock.style.setProperty('--bar-height', `${barHeight}px`);
      const panelHeight = el.filterPanelInner.getBoundingClientRect().height
        + 2 * el.filterPanel.clientTop;
      el.filterSpace.style.height = `${panelHeight}px`;
      updateScrollState();
    }
    const observer = new ResizeObserver(measureDock);
    [el.siteHeader, el.filtersBar, el.filterPanelInner].forEach(node => observer.observe(node));
    window.addEventListener('scroll', updateScrollState, { passive: true });
    el.filterToggle.addEventListener('click', () => setExpanded(!expanded));
    document.addEventListener('click', event => {
      if (compact && expanded && !event.composedPath().includes(el.filterDock)) setExpanded(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && compact && expanded && !el.detail.open) {
        setExpanded(false);
        el.filterToggle.focus({ preventScroll: true });
      }
    });
    measureDock();
  }

  function resetFilters() {
    state.filters = Object.fromEntries(FILTERS.map(filter => [filter.key, []]));
    state.sortRules = [{ field: 'category', order: 'asc' }];
    state.searchQuery = '';
    state.collapseName = false;
    state.collapseArtwork = false;
    el.search.value = '';
    el.collapseName.checked = false;
    el.collapseArtwork.checked = false;
    renderSortRules();
    controls.forEach((_, key) => syncFilterControl(key));
    updateFilterTags();
    applyFilters();
  }

  function applyFilters() {
    let result = state.cards.filter(card => {
      if (state.searchQuery && !card._searchText.includes(state.searchQuery)) return false;
      for (const filter of FILTERS) {
        const selected = state.filters[filter.key];
        if (!selected.length) continue;
        if (!filterValuesForCard(card, filter.key).some(value => selected.includes(value))) {
          return false;
        }
      }
      return true;
    });
    result = sortCards(result);
    if (state.collapseArtwork) result = collapseCards(result, card => card.artworkId);
    else if (state.collapseName) result = collapseCards(result, getNameSkillKey);
    state.filteredCards = result;
    state.visibleCount = PAGE_SIZE;
    renderCards();
    updateFilterSummary();
  }

  function collapseCards(cards, getKey) {
    const groups = new Map();
    cards.forEach(card => {
      const key = getKey(card) || card.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(card);
    });
    return [...groups.values()].map(group => {
      const orderedGroup = [...group].sort((a, b) => numericCode(a.id) - numericCode(b.id));
      const representative = { ...orderedGroup[0] };
      representative._groupCount = orderedGroup.length;
      representative._allRarities = [...new Set(orderedGroup.map(card => card.rarity).filter(Boolean))]
        .sort((a, b) => rankRarity(a) - rankRarity(b) || compareText(a, b));
      representative._allProducts = [...new Set(orderedGroup.flatMap(card => card.products || []))]
        .sort((a, b) => (PRODUCT_ORDER.get(a) ?? Number.MAX_SAFE_INTEGER) - (PRODUCT_ORDER.get(b) ?? Number.MAX_SAFE_INTEGER));
      representative._allProductCodes = [...new Set(orderedGroup.flatMap(card => card.productCodes || []))];
      representative._cards = orderedGroup;
      return representative;
    });
  }

  function getNameSkillKey(card) {
    if (card.collapseKey) return card.collapseKey;
    const skillInfo = (card.details || [])
      .filter(field => field.label === '特性' || field.label === '招式 / 能力' || field.label === '技能')
      .map(field => [field.label, field.value]);
    return JSON.stringify([card.name, skillInfo]);
  }

  function sortCards(cards) {
    return [...cards].sort((a, b) => {
      for (const rule of state.sortRules) {
        const comparison = compareByField(a, b, rule.field);
        if (comparison) return rule.order === 'desc' ? -comparison : comparison;
      }
      return naturalComparison(a, b);
    });
  }

  function compareByField(a, b, field) {
    if (field === 'category') {
      return rankCategory(a.category) - rankCategory(b.category)
        || numericCode(a.pokedexNumber) - numericCode(b.pokedexNumber)
        || numericCode(a.id) - numericCode(b.id)
        || compareText(a.name, b.name);
    }
    if (field === 'natural') return naturalComparison(a, b);
    if (field === 'number') return compareText(a.collectionNumber, b.collectionNumber);
    if (field === 'name') return compareText(a.name, b.name);
    if (field === 'rarity') {
      return rankRarity(a.rarity) - rankRarity(b.rarity)
        || rankCategory(a.category) - rankCategory(b.category)
        || compareText(a.collectionNumber, b.collectionNumber);
    }
    if (field === 'product') return productSortIndex(a) - productSortIndex(b) || numericCode(a.id) - numericCode(b.id);
    return 0;
  }

  function productSortIndex(card) {
    return Math.min(...(card.products || []).map(name => PRODUCT_ORDER.get(name) ?? Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
  }

  function naturalComparison(a, b) {
    const pokemonA = a.cardType === '宝可梦';
    const pokemonB = b.cardType === '宝可梦';
    if (pokemonA !== pokemonB) return pokemonA ? -1 : 1;
    if (pokemonA) {
      return numericCode(a.pokedexNumber) - numericCode(b.pokedexNumber)
        || a.stage - b.stage
        || compareText(a.collectionNumber, b.collectionNumber)
        || compareText(a.name, b.name);
    }
    return rankCategory(a.category) - rankCategory(b.category)
      || compareText(a.name, b.name)
      || compareText(a.collectionNumber, b.collectionNumber);
  }

  function numericCode(value) {
    const number = Number.parseInt(String(value || '').replace(/\D/g, ''), 10);
    return Number.isFinite(number) ? number : Number.MAX_SAFE_INTEGER;
  }

  function compareText(a, b) {
    return String(a || '').localeCompare(String(b || ''), 'zh-CN', { numeric: true, sensitivity: 'base' });
  }

  function rankCategory(value) {
    return CATEGORY_RANK.has(value) ? CATEGORY_RANK.get(value) : CATEGORY_ORDER.length;
  }

  function rankRarity(value) {
    return RARITY_RANK.has(value) ? RARITY_RANK.get(value) : RARITY_ORDER.length;
  }

  function renderCards() {
    const visibleCards = state.filteredCards.slice(0, state.visibleCount);
    el.cardsGrid.replaceChildren();
    const fragment = document.createDocumentFragment();
    visibleCards.forEach(card => fragment.appendChild(createCardElement(card)));
    el.cardsGrid.appendChild(fragment);
    el.resultCount.textContent = visibleCards.length.toLocaleString('zh-CN');
    el.totalCount.textContent = state.filteredCards.length.toLocaleString('zh-CN');
    el.empty.style.display = state.filteredCards.length ? 'none' : 'block';
    el.loadMore.hidden = visibleCards.length >= state.filteredCards.length;
    el.loadMore.textContent = `加载更多（${Math.min(PAGE_SIZE, state.filteredCards.length - visibleCards.length).toLocaleString('zh-CN')} 张）`;
  }

  function createCardElement(card) {
    const item = document.createElement('article');
    item.className = 'card-item';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.setAttribute('aria-label', `${card.name}，${card.category}，${card.collectionNumber}`);

    const imageWrap = document.createElement('div');
    imageWrap.className = 'card-image';
    const image = document.createElement('img');
    image.className = 'card-img';
    image.src = card.image;
    image.alt = card.name;
    image.loading = 'lazy';
    image.decoding = 'async';
    imageWrap.appendChild(image);
    if (card._groupCount > 1) {
      const badge = document.createElement('span');
      badge.className = 'card-item-count';
      badge.textContent = `${card._groupCount} 张`;
      imageWrap.appendChild(badge);
    }

    const body = document.createElement('div');
    body.className = 'card-body';
    const head = document.createElement('div');
    head.className = 'card-header';
    const name = document.createElement('div');
    name.className = 'card-name';
    name.textContent = card.name;
    const number = document.createElement('div');
    number.className = 'card-number';
    number.textContent = card.collectionNumber || `#${card.id}`;
    head.append(name, number);
    body.appendChild(head);

    const tags = document.createElement('div');
    tags.className = 'card-tags';
    appendTag(tags, card.category);
    const rarities = card._allRarities || [card.rarity];
    rarities.slice(0, 5).forEach(value => appendTag(tags, value));
    if (rarities.length > 5) appendTag(tags, `+${rarities.length - 5}`);
    appendTag(tags, `赛制 ${card.regulationMark}`);
    body.appendChild(tags);

    const stats = document.createElement('div');
    stats.className = 'card-stats';
    if (card.hp !== null && card.hp !== undefined && card.hp !== '') {
      appendStat(stats, card.hp, 'HP');
    }
    const productCodes = card._allProductCodes || card.productCodes || [];
    appendStat(stats, productCodes.length ? productCodes.join('、') : '—', '卡包编号');
    if (card._groupCount > 1) {
      const note = document.createElement('div');
      note.className = 'card-group-note';
      note.textContent = state.collapseArtwork ? '同一卡图' : '同名同技能';
      body.append(stats, note);
    } else {
      body.appendChild(stats);
    }

    item.append(imageWrap, body);
    item.addEventListener('click', () => openDetail(card));
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openDetail(card);
      }
    });
    return item;
  }

  function appendTag(container, text) {
    if (!text) return;
    const tag = document.createElement('span');
    tag.className = 'card-tag';
    tag.textContent = text;
    container.appendChild(tag);
  }

  function appendStat(container, value, label) {
    const stat = document.createElement('div');
    stat.className = 'card-stat';
    const amount = document.createElement('span');
    amount.className = 'card-stat-value';
    if (label === '卡包编号') amount.classList.add('card-set-values');
    amount.textContent = value;
    const caption = document.createElement('span');
    caption.textContent = label;
    stat.append(amount, caption);
    container.appendChild(stat);
  }

  function openDetail(card) {
    const cards = card._cards || [card];
    const fields = [
      { label: '卡牌类型', value: card.cardType },
      { label: '属性 / 类别', value: card.category },
      { label: '赛制标记', value: card.regulationMark },
      { label: '卡牌编号', value: card.collectionNumber || `#${card.id}` },
      { label: '稀有度', value: card.rarity },
      ...(card.hp !== null && card.hp !== undefined && card.hp !== '' ? [{ label: 'HP', value: card.hp }] : []),
      { label: '所属商品', value: (card.products || []).join('、') },
      { label: '卡包编号', value: (card.productCodes || []).join('、') },
      ...(card.details || [])
    ];
    if (card._allRarities?.length) {
      fields.push({ label: '收录稀有度', value: card._allRarities.join('、') });
    }
    if (card._allProducts?.length) {
      fields.push({ label: '收录卡包', value: card._allProducts.join('、') });
    }
    if (card._allProductCodes?.length) {
      fields.push({ label: '收录卡包编号', value: card._allProductCodes.join('、') });
    }
    const detailFields = fields.map(field => (
      `<dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(field.value)}</dd>`
    )).join('');
    const cardIds = cards.map(item => item.id).join('、');
    const foldedCardsHtml = renderFoldedCards(cards);
    el.detailContent.innerHTML = `
      <div class="zh-cn-detail-image"><img src="${escapeHtml(card.image)}" alt="${escapeHtml(card.name)}"></div>
      <div class="zh-cn-detail-info">
        <h2 id="detail-title">${escapeHtml(card.name)}</h2>
        <p class="zh-cn-detail-meta">${escapeHtml(card.category)} · ${escapeHtml(card.collectionNumber || `#${card.id}`)} · ${cards.length} 张记录</p>
        <dl class="zh-cn-detail-fields">${detailFields}<dt>卡牌记录 ID</dt><dd>${escapeHtml(cardIds)}</dd></dl>
      </div>
      ${foldedCardsHtml}`;
    el.detail.showModal();
  }

  function renderFoldedCards(cards) {
    if (cards.length < 2) return '';
    const records = cards.map(card => {
      const fields = [
        { label: '记录 ID', value: card.id },
        { label: '卡牌类型', value: card.cardType },
        { label: '属性 / 类别', value: card.category },
        { label: '赛制标记', value: card.regulationMark },
        { label: '卡牌编号', value: card.collectionNumber },
        { label: '稀有度', value: card.rarity },
        ...(card.hp !== null && card.hp !== undefined && card.hp !== '' ? [{ label: 'HP', value: card.hp }] : []),
        { label: '所属商品', value: (card.products || []).join('、') },
        { label: '卡包编号', value: (card.productCodes || []).join('、') },
        ...(card.details || [])
      ];
      const rows = fields.filter(field => field.value !== null && field.value !== undefined && field.value !== '')
        .map(field => `<dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(field.value)}</dd>`)
        .join('');
      return `
        <article class="zh-cn-folded-card">
          <img src="${escapeHtml(card.image)}" alt="${escapeHtml(card.name)} 卡图" loading="lazy">
          <div class="zh-cn-folded-card-info">
            <h4>${escapeHtml(card.name)} <span>${escapeHtml(card.collectionNumber || `#${card.id}`)}</span></h4>
            <dl class="zh-cn-detail-fields">${rows}</dl>
          </div>
        </article>`;
    }).join('');
    return `
      <section class="zh-cn-folded-records" aria-label="折叠卡牌详情">
        <h3>折叠的卡牌（${cards.length} 张）</h3>
        <div class="zh-cn-folded-card-list">${records}</div>
      </section>`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function updateFilterTags() {
    el.filterTags.replaceChildren();
    Object.entries(state.filters).forEach(([key, values]) => {
      values.forEach(value => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'filter-tag-item';
        button.textContent = `${value} ×`;
        button.addEventListener('click', () => {
          state.filters[key] = state.filters[key].filter(item => item !== value);
          syncFilterControl(key);
          updateFilterTags();
          applyFilters();
        });
        el.filterTags.appendChild(button);
      });
    });
  }

  function updateFilterSummary() {
    const activeFilters = Object.values(state.filters).reduce((count, values) => count + values.length, 0);
    const customSort = state.sortRules.length > 1 || state.sortRules[0].field !== 'category' || state.sortRules[0].order !== 'asc';
    const count = activeFilters + Number(customSort) + Number(state.collapseName || state.collapseArtwork);
    el.filterSummary.textContent = count ? `${count} 项筛选` : '筛选';
  }

  init();
})();
