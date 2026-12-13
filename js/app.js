(function() {
  'use strict';

  const state = {
    config: null,
    cards: [],
    filteredCards: [],
    searchQuery: '',
    filters: {},
    sortRules: [{ field: 'number', order: 'asc' }],
    collapseMode: false,
    collapseArtworkMode: false,
    zhCnEditMode: false
  };

  const elements = {};
  const filterControls = new Map();
  const ZH_CN_FILTER = '简中卡包';
  const ZH_CN_NONE = '__zh_cn_none__';
  const ZH_CN_FILE = 'zh-cn-sets.json';
  const ZH_CN_STORAGE = 'cardex.zh-cn-sets.v2';
  const LEGACY_ZH_CN_STORAGE = 'cardex.zh-cn-sets.v1';
  const zhCnSets = { published: null, draft: new Map() };

  const SORT_FIELDS = [
    { value: 'number', label: '编号' },
    { value: 'name', label: '名称' },
    { value: 'HP', label: 'HP' },
    { value: '商品序号', label: '卡包' },
    { value: '稀有度', label: '稀有度' },
    { value: '子类别', label: '属性' },
    { value: '画师', label: '画师' },
    { value: 'natural', label: '自然' }
  ];

  async function init() {
    cacheElements();
    await Promise.all([loadData(), loadZhCnSets()]);
    setupFilters();
    setupZhCnEditor();
    setupSortRules();
    setupEventListeners();
    setupFilterDock();
    setupRouter();
    applyFilters();
    updateView();
  }

  function cacheElements() {
    elements.searchInput = document.getElementById('search-input');
    elements.filtersGroup = document.getElementById('filters-group');
    elements.siteHeader = document.querySelector('.site-header');
    elements.filterDock = document.getElementById('filter-dock');
    elements.filtersBar = document.getElementById('filters-bar');
    elements.filterPanel = document.getElementById('filter-panel');
    elements.filterPanelInner = document.getElementById('filter-panel-inner');
    elements.filterSpace = document.getElementById('filter-space');
    elements.filterToggle = document.getElementById('filter-toggle');
    elements.filterSummary = document.getElementById('filter-summary');
    elements.resetBtn = document.getElementById('reset-btn');
    elements.cardsGrid = document.getElementById('cards-grid');
    elements.emptyState = document.getElementById('empty-state');
    elements.resultCount = document.getElementById('result-count');
    elements.totalCount = document.getElementById('total-count');
    elements.cardCount = document.getElementById('card-count');
    elements.filterTags = document.getElementById('filter-tags');
    elements.sortRules = document.getElementById('sort-rules');
    elements.addSortBtn = document.getElementById('add-sort-btn');
    elements.collapseToggle = document.getElementById('collapse-toggle');
    elements.collapseArtworkToggle = document.getElementById('collapse-artwork-toggle');
    elements.viewGrid = document.getElementById('view-grid');
    elements.viewDetail = document.getElementById('view-detail');
    elements.detailContainer = document.getElementById('detail-container');
    elements.backBtn = document.getElementById('back-btn');
    elements.exportZhCnSets = document.getElementById('export-zh-cn-sets');
    elements.zhCnEditToggle = document.getElementById('zh-cn-edit-toggle');
    elements.zhCnEditor = document.getElementById('zh-cn-editor');
    elements.zhCnEditorTitle = document.getElementById('zh-cn-editor-title');
    elements.zhCnForm = document.getElementById('zh-cn-form');
    elements.zhCnInput = document.getElementById('zh-cn-input');
    elements.zhCnQuickPick = document.getElementById('zh-cn-quick-pick');
    elements.zhCnPackOptions = document.getElementById('zh-cn-pack-options');
    elements.zhCnError = document.getElementById('zh-cn-error');
    elements.cancelZhCnEditor = document.getElementById('cancel-zh-cn-editor');
  }

  async function loadData() {
    try {
      const [configRes, cardsRes] = await Promise.all([
        fetch('data/config.json'),
        fetch('data/cards.json')
      ]);
      state.config = await configRes.json();
      state.cards = await cardsRes.json();
      state.filteredCards = [...state.cards];
      updateStats();
    } catch (error) {
      console.error('Failed to load data:', error);
    }
  }

  function setupFilters() {
    (state.config?.filterCategories || []).forEach(cat => {
      const values = [...new Set(state.cards.map(c => c[cat.key]).filter(Boolean))];
      if (cat.order) {
        const positions = new Map(cat.order.map((value, index) => [value, index]));
        values.sort((a, b) => {
          const rankA = positions.get(a) ?? positions.size;
          const rankB = positions.get(b) ?? positions.size;
          return rankA - rankB || String(a).localeCompare(String(b), 'en', { numeric: true });
        });
      }
      if (values.length) setupFilterControl(cat.key, cat.label, values);
    });
    setupFilterControl(ZH_CN_FILTER, ZH_CN_FILTER, [ZH_CN_NONE, ...getZhCnFilterValues()]);
  }

  function setupFilterControl(key, name, values) {
    const menu = document.createElement('details');
    menu.className = 'filter-menu';
    const summary = document.createElement('summary');
    summary.className = 'filter-trigger';
    const label = document.createElement('span');
    label.textContent = name;
    const selection = document.createElement('span');
    selection.className = 'filter-selection';
    summary.append(label, selection);

    const options = document.createElement('div');
    options.className = 'filter-options';
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', name);
    const checks = new Map();

    options.addEventListener('change', () => {
      state.filters[key] = [...checks].filter(([, checkbox]) => checkbox.checked).map(([value]) => value);
      syncFilterControl(key);
      updateFilterTags();
      applyFilters();
    });

    menu.append(summary, options);
    filterControls.set(key, { menu, summary, selection, checks, options });
    elements.filtersGroup.appendChild(menu);
    setFilterOptions(key, values);
  }

  function setFilterOptions(key, values) {
    const { checks, options } = filterControls.get(key);
    checks.clear();
    options.replaceChildren();
    if (!values.length) {
      const empty = document.createElement('p');
      empty.className = 'filter-options-empty';
      empty.textContent = '开启「折叠同卡图」和「录入简中卡包」，再从对应卡片录入。';
      options.appendChild(empty);
    }
    values.forEach(value => {
      const option = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checks.set(value, checkbox);
      const label = key === ZH_CN_FILTER && value === ZH_CN_NONE ? '（无）' : value;
      option.append(checkbox, document.createTextNode(label));
      options.appendChild(option);
    });
    state.filters[key] = (state.filters[key] || []).filter(value => checks.has(value));
    syncFilterControl(key);
  }

  function syncFilterControl(key) {
    const { selection, checks } = filterControls.get(key);
    const values = state.filters[key] || [];
    checks.forEach((checkbox, value) => {
      checkbox.checked = values.includes(value);
    });
    selection.textContent = values.length ? `已选 ${values.length}` : '全部';
  }

  function setupFilterDock() {
    let compact = false;
    let expanded = true;
    let dockTop = 0;
    let barHeight = 0;

    function setExpanded(open) {
      expanded = open;
      if (!open) {
        filterControls.forEach(({ menu }) => { menu.open = false; });
        if (elements.filterPanel.contains(document.activeElement)) {
          elements.filterToggle.focus({ preventScroll: true });
        }
      }
      elements.filterDock.classList.toggle('is-expanded', open);
      elements.filterToggle.setAttribute('aria-expanded', String(open));
    }

    function updateScrollState() {
      if (!elements.viewGrid.classList.contains('active')) return;
      const nextCompact = elements.filterSpace.getBoundingClientRect().bottom <= dockTop + barHeight + 1;
      if (nextCompact === compact) return;

      compact = nextCompact;
      elements.filterToggle.hidden = !compact;
      elements.filterDock.classList.toggle('is-compact', compact);
      setExpanded(!compact);
    }

    // The spacer keeps the grid in place when the same panel becomes an overlay.
    function measureDock() {
      if (!elements.viewGrid.classList.contains('active')) return;
      dockTop = elements.siteHeader.getBoundingClientRect().height;
      barHeight = elements.filtersBar.getBoundingClientRect().height;
      elements.filterDock.style.setProperty('--dock-top', `${dockTop}px`);
      elements.filterDock.style.setProperty('--bar-height', `${barHeight}px`);
      const panelHeight = elements.filterPanelInner.getBoundingClientRect().height
        + 2 * elements.filterPanel.clientTop;
      elements.filterSpace.style.height = `${panelHeight}px`;
      updateScrollState();
    }

    const resizeObserver = new ResizeObserver(measureDock);
    [elements.siteHeader, elements.filtersBar, elements.filterPanelInner].forEach(element => {
      resizeObserver.observe(element);
    });
    window.addEventListener('scroll', updateScrollState, { passive: true });
    elements.filterToggle.addEventListener('click', () => setExpanded(!expanded));

    document.addEventListener('click', event => {
      filterControls.forEach(({ menu }) => {
        if (!menu.contains(event.target)) menu.open = false;
      });
      if (compact && expanded && !event.composedPath().includes(elements.filterDock)) {
        setExpanded(false);
      }
    });

    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !expanded || elements.zhCnEditor.open) return;
      const activeMenu = Array.from(filterControls.values()).find(({ menu }) => menu.open);
      if (activeMenu) {
        event.preventDefault();
        activeMenu.menu.open = false;
        activeMenu.summary.focus({ preventScroll: true });
      } else if (compact && elements.filterDock.contains(document.activeElement)) {
        event.preventDefault();
        setExpanded(false);
        elements.filterToggle.focus({ preventScroll: true });
      }
    });

    measureDock();
  }

  function setupSortRules() {
    renderSortRules();
    elements.addSortBtn.addEventListener('click', () => {
      state.sortRules.push({ field: 'number', order: 'asc' });
      renderSortRules();
      elements.sortRules.lastElementChild.querySelector('select').focus({ preventScroll: true });
      updateFilterSummary();
    });
  }

  function renderSortRules() {
    elements.sortRules.innerHTML = '';

    state.sortRules.forEach((rule, index) => {
      const ruleDiv = document.createElement('div');
      ruleDiv.className = 'sort-rule';

      const fieldSelect = document.createElement('select');
      fieldSelect.className = 'sort-select';
      fieldSelect.setAttribute('aria-label', `第 ${index + 1} 项排序字段`);
      SORT_FIELDS.forEach(field => {
        const opt = document.createElement('option');
        opt.value = field.value;
        opt.textContent = field.label;
        if (field.value === rule.field) opt.selected = true;
        fieldSelect.appendChild(opt);
      });

      const orderSelect = document.createElement('select');
      orderSelect.className = 'sort-select sort-order-select';
      orderSelect.setAttribute('aria-label', `第 ${index + 1} 项排序方向`);
      ['asc', 'desc'].forEach(order => {
        const opt = document.createElement('option');
        opt.value = order;
        opt.textContent = order === 'asc' ? '↑' : '↓';
        if (order === rule.order) opt.selected = true;
        orderSelect.appendChild(opt);
      });

      const removeBtn = document.createElement('button');
      removeBtn.className = 'sort-remove-btn';
      removeBtn.type = 'button';
      removeBtn.textContent = '×';
      removeBtn.title = '移除此排序规则';
      removeBtn.setAttribute('aria-label', `移除第 ${index + 1} 项排序`);
      removeBtn.hidden = state.sortRules.length === 1;

      fieldSelect.addEventListener('change', (e) => {
        state.sortRules[index].field = e.target.value;
        applyFilters();
      });

      orderSelect.addEventListener('change', (e) => {
        state.sortRules[index].order = e.target.value;
        applyFilters();
      });

      removeBtn.addEventListener('click', () => {
        state.sortRules.splice(index, 1);
        renderSortRules();
        const nextRule = elements.sortRules.children[index] || elements.sortRules.lastElementChild;
        nextRule.querySelector('select').focus({ preventScroll: true });
        applyFilters();
      });

      ruleDiv.appendChild(fieldSelect);
      ruleDiv.appendChild(orderSelect);
      ruleDiv.appendChild(removeBtn);
      elements.sortRules.appendChild(ruleDiv);
    });

    syncNaturalSort();
  }

  function syncNaturalSort() {
    const naturalAvailable = isNaturalSortAvailable();
    elements.sortRules.querySelectorAll('.sort-select:not(.sort-order-select)').forEach((select, index) => {
      select.querySelector('option[value="natural"]').disabled = !naturalAvailable;
      if (!naturalAvailable && state.sortRules[index].field === 'natural') {
        state.sortRules[index].field = 'number';
        select.value = 'number';
      }
    });
  }

  function updateFilterSummary() {
    const valueCount = Object.values(state.filters).reduce((sum, values) => sum + values.length, 0);
    const customSort = state.sortRules.length > 1
      || state.sortRules[0].field !== 'number' || state.sortRules[0].order !== 'asc';
    const count = valueCount + Number(customSort)
      + Number(state.collapseMode || state.collapseArtworkMode);
    elements.filterSummary.textContent = count ? `${count} 项筛选` : '筛选';
  }

  function updateFilterTags() {
    elements.filterTags.innerHTML = '';

    Object.entries(state.filters).forEach(([key, values]) => {
      values.forEach(value => {
        const tag = document.createElement('button');
        tag.type = 'button';
        tag.className = 'filter-tag-item';
        const label = key === ZH_CN_FILTER && value === ZH_CN_NONE ? '（无）' : value;
        tag.textContent = `${label} ×`;
        tag.setAttribute('aria-label', `移除筛选 ${label}`);
        tag.addEventListener('click', () => {
          state.filters[key] = state.filters[key].filter(v => v !== value);
          syncFilterControl(key);
          updateFilterTags();
          applyFilters();
        });
        elements.filterTags.appendChild(tag);
      });
    });
  }

  function setupEventListeners() {
    elements.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.toLowerCase();
      applyFilters();
    });

    elements.resetBtn.addEventListener('click', () => {
      state.searchQuery = '';
      state.filters = {};
      state.sortRules = [{ field: 'number', order: 'asc' }];
      state.collapseMode = false;
      state.collapseArtworkMode = false;
      state.zhCnEditMode = false;
      elements.searchInput.value = '';
      syncCollapseControls();
      filterControls.forEach((control, key) => syncFilterControl(key));
      updateFilterTags();
      renderSortRules();
      applyFilters();
    });

    elements.backBtn.addEventListener('click', () => {
      window.location.hash = '#/';
    });

    elements.collapseToggle.addEventListener('change', (e) => {
      state.collapseMode = e.target.checked;
      state.collapseArtworkMode = false;
      state.zhCnEditMode = false;
      syncCollapseControls();
      applyFilters();
    });

    elements.collapseArtworkToggle.addEventListener('change', (e) => {
      state.collapseArtworkMode = e.target.checked;
      state.collapseMode = false;
      state.zhCnEditMode = false;
      syncCollapseControls();
      applyFilters();
    });

    elements.zhCnEditToggle.addEventListener('change', (e) => {
      state.zhCnEditMode = e.target.checked;
      if (state.zhCnEditMode) {
        state.collapseArtworkMode = true;
        state.collapseMode = false;
      }
      syncCollapseControls();
      applyFilters();
    });
  }

  function setupRouter() {
    window.addEventListener('hashchange', updateView);
  }

  function updateView() {
    const hash = window.location.hash || '#/';

    if (hash.startsWith('#/card/')) {
      const cardId = hash.replace('#/card/', '');
      showDetailView(cardId);
    } else {
      showGridView();
    }
  }

  function showGridView() {
    elements.viewDetail.classList.remove('active');
    elements.viewGrid.classList.add('active');
    window.scrollTo(0, 0);
  }

  function showDetailView(cardId) {
    const card = state.filteredCards.find(c => String(c.id) === String(cardId))
      || state.cards.find(c => String(c.id) === String(cardId));
    if (!card) {
      window.location.hash = '#/';
      return;
    }

    renderDetail(card);
    elements.viewGrid.classList.remove('active');
    elements.viewDetail.classList.add('active');
    window.scrollTo(0, 0);
  }

  function applyFilters() {
    if (hasZhCnFilter() && !state.collapseMode) {
      state.collapseArtworkMode = true;
      state.collapseMode = false;
    }
    syncCollapseControls();
    let result = [...state.cards];

    if (state.searchQuery) {
      const q = state.searchQuery;
      result = result.filter(card => {
        const searchFields = [
          card.name,
          card['名称'],
          card['宝可梦中文名称'],
          card['宝可梦日文名称'],
          card['子类别'],
          card['稀有度'],
          card['特性'],
          card['技能1'],
          card['技能2'],
          card['说明文'],
          card['画师'],
          card['商品名'],
          card['商品序号'],
          card['卡牌序号'],
          card.number
        ];
        return searchFields.some(field =>
          field && String(field).toLowerCase().includes(q)
        );
      });
    }

    Object.entries(state.filters).forEach(([key, values]) => {
      if (values.length > 0) {
        if (key === ZH_CN_FILTER && state.collapseMode) return;
        result = key === ZH_CN_FILTER
          ? result.filter(card => {
            const names = getZhCnSets(getArtworkId(card));
            return names.length
              ? names.some(setName => values.includes(setName))
              : values.includes(ZH_CN_NONE);
          })
          : result.filter(card => values.includes(card[key]));
      }
    });

    if (state.collapseMode && hasZhCnFilter()) {
      const matchingKeys = getSameNameKeysForZhCnFilter(state.filters[ZH_CN_FILTER]);
      result = result.filter(card => matchingKeys.has(getSameNameKey(card)));
    }

    if (state.collapseArtworkMode) {
      result = collapseSameArtworkCards(result);
    } else if (state.collapseMode) {
      result = collapseSameNameCards(result);
    }

    syncNaturalSort();
    result = sortCards(result);
    state.filteredCards = result;
    renderCards();
    updateResultCount();
    updateFilterSummary();
  }

  function getSameNameKeysForZhCnFilter(values) {
    const selectedSets = values.filter(value => value !== ZH_CN_NONE);
    const includeNoSet = values.includes(ZH_CN_NONE);
    const groups = new Map();
    state.cards.forEach(card => {
      const key = getSameNameKey(card);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(card);
    });

    const matchingKeys = new Set();
    groups.forEach((group, key) => {
      const allHaveNoSet = group.every(card => getZhCnSets(getArtworkId(card)).length === 0);
      const anyHasSelectedSet = selectedSets.length > 0 && group.some(card => (
        getZhCnSets(getArtworkId(card)).some(name => selectedSets.includes(name))
      ));
      if ((includeNoSet && allHaveNoSet) || anyHasSelectedSet) matchingKeys.add(key);
    });
    return matchingKeys;
  }

  // 属性排序顺序
  const TYPE_ORDER = {
    'Grass': 1,
    'Fire': 2,
    'Water': 3,
    'Lightning': 4,
    'Psychic': 5,
    'Fighting': 6,
    'Darkness': 7,
    'Metal': 8,
    'Dragon': 9,
    'Colorless': 10,
    'Item': 11,
    'Tool': 12,
    'Supporter': 13,
    'Stadium': 14,
    'Special': 15
  };

  // Trainer 子类别顺序（按假名排序）
  const TRAINER_TYPE_ORDER = ['Item', 'Tool', 'Supporter', 'Stadium', 'Special'];

  // 稀有度排序顺序
  const RARITY_ORDER = {
    '': 0,
    'C': 1,
    'Common': 1,
    'U': 2,
    'Uncommon': 2,
    'R': 3,
    'Rare': 3,
    'RR': 4,
    'Double Rare': 4,
    'AR': 5,
    'Art Rare': 5,
    'SR': 6,
    'Secret Rare': 6,
    'Super Rare': 6,
    'SAR': 7,
    'Special Art Rare': 7,
    'MA': 8,
    'MUR': 9,
    'UR': 10,
    'Ultra Rare': 10
  };

  // Pokemon 属性列表（用于自然排序条件检测）
  const POKEMON_TYPES = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Dragon', 'Colorless'];

  // 自然排序在任一折叠模式下可用，但仍要求筛选Pokemon属性。
  function isNaturalSortAvailable() {
    if (!state.collapseMode && !state.collapseArtworkMode) return false;
    const attrFilter = state.filters['子类别'];
    if (!attrFilter || attrFilter.length === 0) return false;
    // 检查是否只筛选了Pokemon属性
    return attrFilter.every(attr => POKEMON_TYPES.includes(attr));
  }

  function getCardRarityOrder(card) {
    const rarities = card._allRarities?.length
      ? card._allRarities
      : [card['稀有度'] || card.rarity || ''];
    return Math.min(...rarities.map(rarity => (
      Object.prototype.hasOwnProperty.call(RARITY_ORDER, rarity) ? RARITY_ORDER[rarity] : 10
    )));
  }

  // 构建进化链映射：日文名称 -> 进化链信息
  function buildEvolutionChainMap(cards) {
    const pokemonCards = cards.filter(c => c['类别'] === 'Pokemon');
    const chainMap = {};
    const cardNameMap = {};

    // 建立名称到卡牌的映射
    pokemonCards.forEach(card => {
      cardNameMap[card['宝可梦日文名称']] = card;
    });

    // 找出每个宝可梦的最终基础（追溯前身链）
    function findBaseName(name) {
      const card = cardNameMap[name];
      if (!card || !card['前身']) {
        return name;
      }
      return findBaseName(card['前身']);
    }

    // 为每个Pokemon找到其基础宝可梦
    pokemonCards.forEach(card => {
      const baseName = findBaseName(card['宝可梦日文名称']);
      if (!chainMap[baseName]) {
        chainMap[baseName] = {
          baseName: baseName,
          cards: []
        };
      }
      chainMap[baseName].cards.push(card);
    });

    // 排序每个进化链内的卡片（按进化顺序）
    Object.values(chainMap).forEach(chain => {
      chain.cards.sort((a, b) => {
        const aIsBase = !a['前身'];
        const bIsBase = !b['前身'];
        if (aIsBase && !bIsBase) return -1;
        if (!aIsBase && bIsBase) return 1;

        // 如果都不是基础，按进化深度排序
        const aPrev = a['前身'];
        const bPrev = b['前身'];

        // 计算进化深度
        function getDepth(name) {
          let depth = 0;
          let current = name;
          while (current) {
            const card = cardNameMap[current];
            if (card && card['前身']) {
              depth++;
              current = card['前身'];
            } else {
              break;
            }
          }
          return depth;
        }

        const depthA = getDepth(a['宝可梦日文名称']);
        const depthB = getDepth(b['宝可梦日文名称']);
        if (depthA !== depthB) return depthA - depthB;

        const nameA = a.name || a['名称'] || a['宝可梦日文名称'] || '';
        const nameB = b.name || b['名称'] || b['宝可梦日文名称'] || '';
        if (nameA === nameB) return getCardRarityOrder(a) - getCardRarityOrder(b);
        return 0;
      });
    });

    return chainMap;
  }

  // 生成同名卡的 key
  function getSameNameKey(card) {
    const name = card.name || card['名称'] || card['宝可梦中文名称'] || '';
    const feature = card['特性'] || '';
    const skill1 = card['技能1'] || '';
    const skill2 = card['技能2'] || '';
    const desc = card['说明文'] || '';
    return `${name}|||${feature}|||${skill1}|||${skill2}|||${desc}`;
  }

  function getArtworkId(card) {
    return card.artworkId || card.id || getSameNameKey(card);
  }

  function hasZhCnFilter() {
    return (state.filters[ZH_CN_FILTER] || []).length > 0;
  }

  function parseZhCnSets(data) {
    return new Map(Object.entries(data || {}).filter(([, names]) => (
      Array.isArray(names) && names.every(name => typeof name === 'string')
    )));
  }

  function readZhCnDraft() {
    return parseZhCnSets(JSON.parse(localStorage.getItem(ZH_CN_STORAGE)));
  }

  async function loadZhCnSets() {
    try {
      localStorage.removeItem(LEGACY_ZH_CN_STORAGE);
    } catch (error) {
      console.error('Failed to clear legacy Simplified Chinese set edits:', error);
    }
    try {
      const response = await fetch(`data/${ZH_CN_FILE}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      zhCnSets.published = parseZhCnSets(await response.json());
    } catch (error) {
      console.error('Failed to load Simplified Chinese sets:', error);
    }
    try {
      zhCnSets.draft = readZhCnDraft();
    } catch (error) {
      console.error('Failed to read local set edits:', error);
    }
  }

  function getZhCnSets(key) {
    return zhCnSets.draft.get(key) ?? zhCnSets.published?.get(key) ?? [];
  }

  function getZhCnFilterValues() {
    const knownKeys = new Set(state.cards.map(getArtworkId));
    const values = new Set();
    knownKeys.forEach(key => getZhCnSets(key).forEach(name => values.add(name)));
    return [...values].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }

  function parseZhCnNames(text) {
    return [...new Set(text.split(/[\r\n,，、]+/).map(name => name.trim()).filter(Boolean))];
  }

  function syncZhCnQuickPick() {
    const selected = new Set(parseZhCnNames(elements.zhCnInput.value));
    Array.from(elements.zhCnPackOptions.children).forEach(button => {
      button.setAttribute('aria-pressed', String(selected.has(button.textContent)));
    });
  }

  function renderZhCnQuickPick() {
    const names = getZhCnFilterValues();
    elements.zhCnQuickPick.hidden = !names.length;
    elements.zhCnPackOptions.replaceChildren();
    names.forEach(name => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'zh-cn-action';
      button.textContent = name;
      button.addEventListener('click', () => {
        const selected = new Set(parseZhCnNames(elements.zhCnInput.value));
        if (selected.has(name)) selected.delete(name);
        else selected.add(name);
        elements.zhCnInput.value = [...selected].join('\n');
        syncZhCnQuickPick();
      });
      elements.zhCnPackOptions.appendChild(button);
    });
    syncZhCnQuickPick();
    elements.zhCnPackOptions.scrollTop = 0;
  }

  function setupZhCnEditor() {
    function refreshZhCnSets() {
      elements.exportZhCnSets.hidden = !zhCnSets.published
        || !(zhCnSets.published.size || zhCnSets.draft.size);
      setFilterOptions(ZH_CN_FILTER, [ZH_CN_NONE, ...getZhCnFilterValues()]);
    }

    refreshZhCnSets();
    elements.zhCnInput.addEventListener('input', syncZhCnQuickPick);
    elements.cancelZhCnEditor.addEventListener('click', () => elements.zhCnEditor.close());
    elements.zhCnForm.addEventListener('submit', event => {
      event.preventDefault();
      const { artworkId, cardId } = elements.zhCnEditor.dataset;
      const names = parseZhCnNames(elements.zhCnInput.value);
      try {
        const draft = readZhCnDraft();
        draft.set(artworkId, names);
        localStorage.setItem(ZH_CN_STORAGE, JSON.stringify(Object.fromEntries(draft)));
        zhCnSets.draft = draft;
      } catch (error) {
        elements.zhCnError.textContent = '浏览器未能保存。请保留输入，检查此网站的存储设置后重试。';
        return;
      }
      elements.zhCnEditor.close();
      refreshZhCnSets();
      updateFilterTags();
      applyFilters();
      const editButton = elements.cardsGrid.querySelector(
        `[data-card-id="${CSS.escape(cardId)}"] .zh-cn-edit`
      );
      (editButton || elements.searchInput).focus({ preventScroll: true });
    });

    elements.exportZhCnSets.addEventListener('click', () => {
      const merged = new Map([...zhCnSets.published, ...zhCnSets.draft]);
      const saved = Object.fromEntries([...merged].filter(([, names]) => names.length));
      const file = new Blob([JSON.stringify(saved, null, 2) + '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = ZH_CN_FILE;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    window.addEventListener('storage', event => {
      if (event.key !== ZH_CN_STORAGE && event.key !== null) return;
      zhCnSets.draft = readZhCnDraft();
      refreshZhCnSets();
      updateFilterTags();
      applyFilters();
    });
  }

  function syncCollapseControls() {
    elements.collapseToggle.checked = state.collapseMode;
    elements.collapseArtworkToggle.checked = state.collapseArtworkMode;
    elements.zhCnEditToggle.closest('label').hidden = !state.collapseArtworkMode;
    if (!state.collapseArtworkMode) state.zhCnEditMode = false;
    elements.zhCnEditToggle.checked = state.zhCnEditMode;
  }

  // 同名模式会合并组内卡图的简中卡包；同卡图模式只合并插图相同的卡。
  function collapseSameNameCards(cards) {
    return collapseCardsByKey(cards, getSameNameKey, true);
  }

  function collapseSameArtworkCards(cards) {
    return collapseCardsByKey(cards, getArtworkId, false);
  }

  function collapseCardsByKey(cards, getKey, mergeSimplifiedSets) {
    const groups = new Map();
    cards.forEach(card => {
      const key = getKey(card);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(card);
    });

    return [...groups.values()].map(group => {
      const sortedGroup = [...group].sort((a, b) => {
        const dateA = a['发售时间'] || '';
        const dateB = b['发售时间'] || '';
        if (dateA !== dateB) return dateA < dateB ? -1 : 1;
        return (parseInt(a['卡牌序号']) || 0) - (parseInt(b['卡牌序号']) || 0);
      });
      const selectedCard = { ...sortedGroup[0] };
      selectedCard._foldedCards = sortedGroup;
      const raritySet = new Set();
      const raritiesBySet = new Map();
      sortedGroup.forEach(card => {
        const rarity = card['稀有度'];
        const setCode = card['商品序号'];
        if (rarity) raritySet.add(rarity);
        if (!setCode) return;
        if (!raritiesBySet.has(setCode)) raritiesBySet.set(setCode, new Set());
        if (rarity) raritiesBySet.get(setCode).add(rarity);
      });
      selectedCard._allRarities = Array.from(raritySet).sort((a, b) => (
        (RARITY_ORDER[a] || 0) - (RARITY_ORDER[b] || 0)
      ));
      selectedCard._setLabels = Array.from(raritiesBySet, ([setCode, rarities]) => {
        const orderedRarities = Array.from(rarities).sort((a, b) => (
          (RARITY_ORDER[a] || 0) - (RARITY_ORDER[b] || 0)
        ));
        return orderedRarities.length ? `${setCode}-${orderedRarities.join(', ')}` : setCode;
      });
      if (mergeSimplifiedSets) {
        selectedCard._zhCnSets = [...new Set(sortedGroup.flatMap(card => (
          getZhCnSets(getArtworkId(card))
        )))];
      }
      return selectedCard;
    });
  }

  function sortCards(cards) {
    // 检查是否使用自然排序
    const useNaturalSort = state.sortRules.some(rule => rule.field === 'natural');

    if (useNaturalSort) {
      return sortNatural(cards);
    }

    return [...cards].sort((a, b) => {
      for (const rule of state.sortRules) {
        const field = rule.field;
        let valA = a[field];
        let valB = b[field];

        if (valA === undefined || valA === null) valA = '';
        if (valB === undefined || valB === null) valB = '';

        let comparison = 0;

        // 序号排序：特殊逻辑
        if (field === 'number') {
          const typeA = a['类别'] || '';
          const typeB = b['类别'] || '';
          const subTypeA = a['子类别'] || '';
          const subTypeB = b['子类别'] || '';

          // 先按类别分组：Pokemon > Trainer > Energy
          const mainTypeOrder = { 'Pokemon': 1, 'Trainer': 2, 'Energy': 3 };
          const mainA = mainTypeOrder[typeA] || 99;
          const mainB = mainTypeOrder[typeB] || 99;
          comparison = mainA - mainB;

          if (comparison === 0) {
            if (typeA === 'Pokemon') {
              // Pokemon 按图鉴序号
              const numA = parseInt(a['宝可梦图鉴序号']) || 0;
              const numB = parseInt(b['宝可梦图鉴序号']) || 0;
              comparison = numA - numB;
            } else {
              // Trainer/Energy 按子类别排序
              const subA = TRAINER_TYPE_ORDER.indexOf(subTypeA);
              const subB = TRAINER_TYPE_ORDER.indexOf(subTypeB);
              comparison = (subA === -1 ? 999 : subA) - (subB === -1 ? 999 : subB);

              // 子类别相同时，按 E 列假名排序
              if (comparison === 0) {
                const nameA = String(a['sortKana'] || '');
                const nameB = String(b['sortKana'] || '');
                comparison = nameA.localeCompare(nameB, 'ja');
              }
            }
          }

          if (comparison !== 0) {
            return rule.order === 'asc' ? comparison : -comparison;
          }
        }
        // 属性排序：按自定义顺序
        else if (field === '子类别') {
          const orderA = TYPE_ORDER[valA] || 99;
          const orderB = TYPE_ORDER[valB] || 99;
          comparison = orderA - orderB;

          if (comparison !== 0) {
            return rule.order === 'asc' ? comparison : -comparison;
          }
        }
        // 稀有度排序：按自定义顺序，相同稀有度按编号排序
        else if (field === '稀有度') {
          const orderA = RARITY_ORDER[valA] !== undefined ? RARITY_ORDER[valA] : 99;
          const orderB = RARITY_ORDER[valB] !== undefined ? RARITY_ORDER[valB] : 99;
          comparison = orderA - orderB;

          if (comparison === 0) {
            // 相同稀有度按编号排序
            const typeA = a['类别'] || '';
            const typeB = b['类别'] || '';
            const mainTypeOrder = { 'Pokemon': 1, 'Trainer': 2, 'Energy': 3 };
            const mainA = mainTypeOrder[typeA] || 99;
            const mainB = mainTypeOrder[typeB] || 99;
            comparison = mainA - mainB;

            if (comparison === 0) {
              if (typeA === 'Pokemon') {
                const numA = parseInt(a['宝可梦图鉴序号']) || 0;
                const numB = parseInt(b['宝可梦图鉴序号']) || 0;
                comparison = numA - numB;
              } else {
                const subTypeA = a['子类别'] || '';
                const subTypeB = b['子类别'] || '';
                const subA = TRAINER_TYPE_ORDER.indexOf(subTypeA);
                const subB = TRAINER_TYPE_ORDER.indexOf(subTypeB);
                comparison = (subA === -1 ? 999 : subA) - (subB === -1 ? 999 : subB);

                if (comparison === 0) {
                  const nameA = String(a['sortKana'] || '');
                  const nameB = String(b['sortKana'] || '');
                  comparison = nameA.localeCompare(nameB, 'ja');
                }
              }
            }
          }

          if (comparison !== 0) {
            return rule.order === 'asc' ? comparison : -comparison;
          }
        }
        // 其他字段排序
        else {
          if (typeof valA === 'number' && typeof valB === 'number') {
            comparison = valA - valB;
          } else {
            valA = String(valA);
            valB = String(valB);
            comparison = valA.localeCompare(valB, 'zh-CN');
          }

          if (comparison !== 0) {
            return rule.order === 'asc' ? comparison : -comparison;
          }
        }
      }
      return 0;
    });
  }

  // 自然排序：按进化链聚合Pokemon
  function sortNatural(cards) {
    // 分离 Pokemon 和 非Pokemon
    const pokemonCards = cards.filter(c => c['类别'] === 'Pokemon');
    const otherCards = cards.filter(c => c['类别'] !== 'Pokemon');

    // 构建进化链
    const chainMap = buildEvolutionChainMap(cards);

    // 按基础宝可梦的全国图鉴序号排序进化链
    const sortedChains = Object.values(chainMap).sort((chainA, chainB) => {
      const cardA = chainA.cards.find(c => !c['前身']) || chainA.cards[0];
      const cardB = chainB.cards.find(c => !c['前身']) || chainB.cards[0];
      const numA = parseInt(cardA['宝可梦图鉴序号']) || 0;
      const numB = parseInt(cardB['宝可梦图鉴序号']) || 0;
      return numA - numB;
    });

    // 扁平化：每个进化链的卡牌按进化顺序排列
    const sortedPokemon = sortedChains.flatMap(chain => chain.cards);

    // 处理非Pokemon（Trainer, Energy）- 按原有逻辑排序
    const sortedOther = [...otherCards].sort((a, b) => {
      const typeA = a['类别'] || '';
      const typeB = b['类别'] || '';
      const mainTypeOrder = { 'Trainer': 2, 'Energy': 3 };
      const mainA = mainTypeOrder[typeA] || 99;
      const mainB = mainTypeOrder[typeB] || 99;
      let comparison = mainA - mainB;

      if (comparison === 0) {
        const subTypeA = a['子类别'] || '';
        const subTypeB = b['子类别'] || '';
        const subA = TRAINER_TYPE_ORDER.indexOf(subTypeA);
        const subB = TRAINER_TYPE_ORDER.indexOf(subTypeB);
        comparison = (subA === -1 ? 999 : subA) - (subB === -1 ? 999 : subB);

        if (comparison === 0) {
          const nameA = String(a['sortKana'] || '');
          const nameB = String(b['sortKana'] || '');
          comparison = nameA.localeCompare(nameB, 'ja');
        }
      }

      return comparison;
    });

    return [...sortedPokemon, ...sortedOther];
  }

  function renderCards() {
    elements.cardsGrid.innerHTML = '';

    if (state.filteredCards.length === 0) {
      elements.emptyState.style.display = 'block';
      return;
    }

    elements.emptyState.style.display = 'none';

    state.filteredCards.forEach(card => {
      const cardEl = createCardElement(card);
      elements.cardsGrid.appendChild(cardEl);
    });
  }

  function createCardElement(card) {
    const cardEl = document.createElement('div');
    cardEl.className = 'card-item';
    cardEl.dataset.cardId = card.id;
    const name = card.name || card['宝可梦中文名称'] || card['名称'] || '';
    const artworkId = getArtworkId(card);
    const zhCnNames = card._zhCnSets || (
      state.collapseArtworkMode || state.collapseMode ? getZhCnSets(artworkId) : []
    );
    const zhCnTags = zhCnNames.map(setName => `<span class="card-tag">${escapeHtml(setName)}</span>`).join('');

    const cardImageHtml = card.image
      ? `<img src="${escapeHtml(card.image)}" alt="${escapeHtml(card.name)}" class="card-img">`
      : `<div class="card-placeholder"><div class="card-number-big">${card.number || ''}</div></div>`;

    // 稀有度显示：折叠模式下显示所有稀有度，非折叠模式下只显示当前卡的稀有度
    let rarityTags = '';
    if (card._allRarities && card._allRarities.length > 0) {
      rarityTags = card._allRarities.map(r => `<span class="card-tag">${escapeHtml(r)}</span>`).join('');
    } else if (card['稀有度']) {
      rarityTags = `<span class="card-tag">${escapeHtml(card['稀有度'])}</span>`;
    }

    const setLabels = card._setLabels || (card['商品序号'] ? [card['商品序号']] : []);
    const setValues = escapeHtml(setLabels.join(' | '));

    cardEl.innerHTML = `
      <div class="card-image">
        ${cardImageHtml}
      </div>
      <div class="card-body">
        <div class="card-header">
          <div class="card-name">${escapeHtml(name)}</div>
          <div class="card-number">#${card.number || ''}</div>
        </div>
        <div class="card-tags">
          ${card['子类别'] ? `<span class="card-tag">${escapeHtml(card['子类别'])}</span>` : ''}
          ${rarityTags}
          ${card['ex类型'] ? `<span class="card-tag">${escapeHtml(card['ex类型'])}</span>` : ''}
        </div>
        <div class="card-stats">
          ${card.hp !== undefined ? `<div class="card-stat"><span class="card-stat-value">${card.hp}</span><span>HP</span></div>` : ''}
          ${setValues ? `<div class="card-stat card-stat-set"><div class="card-stat-value card-set-values">${setValues}</div><span>SET</span></div>` : ''}
        </div>
        ${zhCnTags || state.zhCnEditMode ? `
          <div class="zh-cn-card">
            ${zhCnTags ? `<span class="zh-cn-label">简中卡包</span><div class="card-tags">${zhCnTags}</div>` : ''}
            ${state.zhCnEditMode ? `<button type="button" class="zh-cn-action zh-cn-edit">${zhCnTags ? '编辑简中卡包' : '＋ 录入简中卡包'}</button>` : ''}
          </div>
        ` : ''}
      </div>
    `;

    cardEl.addEventListener('click', () => {
      window.location.hash = `#/card/${card.id}`;
    });

    const editButton = cardEl.querySelector('.zh-cn-edit');
    editButton?.addEventListener('click', event => {
      event.stopPropagation();
      elements.zhCnEditor.dataset.artworkId = artworkId;
      elements.zhCnEditor.dataset.cardId = card.id;
      elements.zhCnEditorTitle.textContent = `${name} · 简中卡包`;
      elements.zhCnInput.value = getZhCnSets(artworkId).join('\n');
      elements.zhCnError.textContent = '';
      renderZhCnQuickPick();
      elements.zhCnEditor.showModal();
    });

    return cardEl;
  }

  function renderDetail(card) {
    const detailImageHtml = card.image
      ? `<img src="${escapeHtml(card.image)}" alt="${escapeHtml(card.name)}" class="detail-img">`
      : `<div class="detail-image-placeholder"><div class="detail-number">${card.number || ''}</div></div>`;

    const ability1 = parseAbility(card['技能1']);
    const ability2 = parseAbility(card['技能2']);

    function renderAbility(ability) {
      if (!ability) return '';
      const energyHtml = ability.energy.split('').map(function(e) {
        return '<span class="energy-sym">' + e + '</span>';
      }).join('');
      const descHtml = ability.description ? parseBracketEnergy(ability.description) : '';
      return `
        <div class="ability-item-full">
          <div class="ability-header">
            <span class="ability-energy">${energyHtml}</span>
            <span class="ability-name">${escapeHtml(ability.name)}</span>
            <span class="ability-damage">${ability.damage ? escapeHtml(ability.damage) : ''}</span>
          </div>
          ${descHtml ? `<div class="ability-desc">${descHtml}</div>` : ''}
        </div>
      `;
    }

    let abilitiesHtml = '';
    if (ability1 || ability2) {
      abilitiesHtml = `
        <div class="detail-section">
          <div class="detail-section-title">招式</div>
          <div class="abilities-list">
            ${renderAbility(ability1)}
            ${renderAbility(ability2)}
          </div>
        </div>
      `;
    }

    let featureHtml = '';
    if (card['特性']) {
      featureHtml = `
        <div class="detail-section">
          <div class="detail-section-title">特性</div>
          <div class="ability-item-full">
            <div class="ability-header">
              <span class="ability-name">${parseBracketEnergy(card['特性'].split(' ')[0] || '')}</span>
            </div>
            <div class="ability-desc">${parseBracketEnergy(card['特性'])}</div>
          </div>
        </div>
      `;
    }

    let descHtml = '';
    if (card['说明文']) {
      descHtml = `
        <div class="detail-section">
          <div class="detail-section-title">说明文</div>
          <div class="detail-description">${parseBracketEnergy(card['说明文'])}</div>
        </div>
      `;
    }

    const basicFields = [
      { key: '类别', label: '类别' },
      { key: '子类别', label: '属性' },
      { key: 'ex类型', label: 'ex类型' },
      { key: '宝可梦日文名称', label: '日文名称' },
      { key: '宝可梦图鉴序号', label: '全国图鉴' },
      { key: 'HP', label: 'HP' },
      { key: '等级', label: '等级' },
      { key: '弱点', label: '弱点' },
      { key: '抗性', label: '抗性' },
      { key: '撤退', label: '撤退费用' },
    ];

    let statsHtml = '';
    basicFields.forEach(field => {
      if (card[field.key] !== undefined && card[field.key] !== null && card[field.key] !== '') {
        statsHtml += `
          <tr>
            <th>${escapeHtml(field.label)}</th>
            <td>${escapeHtml(String(card[field.key]))}</td>
          </tr>
        `;
      }
    });

    const evolveFields = [
      { key: '前身', label: '前身日文名' },
      { key: '前身宝可梦', label: '前身宝可梦' },
      { key: '前身中文名', label: '前身中文名' },
      { key: '前身序号', label: '前身序号' },
    ];

    let evolveHtml = '';
    const hasEvolve = evolveFields.some(f => card[f.key]);
    if (hasEvolve) {
      let evolveRows = '';
      evolveFields.forEach(field => {
        if (card[field.key]) {
          evolveRows += `
            <tr>
              <th>${escapeHtml(field.label)}</th>
              <td>${escapeHtml(String(card[field.key]))}</td>
            </tr>
          `;
        }
      });
      evolveHtml = `
        <div class="detail-section">
          <div class="detail-section-title">进化</div>
          <table class="stats-table">
            <tbody>${evolveRows}</tbody>
          </table>
        </div>
      `;
    }

    const metaFields = [
      { key: '画师', label: '画师' },
      { key: '发售时间', label: '发售时间' },
      { key: '商品名', label: '商品名' },
      { key: '商品序号', label: '商品序号' },
      { key: '卡牌序号', label: '卡牌序号' },
      { key: '稀有度', label: '稀有度' },
    ];

    let metaHtml = '';
    let metaRows = '';
    metaFields.forEach(field => {
      if (card[field.key]) {
        metaRows += `
          <tr>
            <th>${escapeHtml(field.label)}</th>
            <td>${escapeHtml(String(card[field.key]))}</td>
          </tr>
        `;
      }
    });
    if (metaRows) {
      metaHtml = `
        <div class="detail-section">
          <div class="detail-section-title">卡牌信息</div>
          <table class="stats-table">
            <tbody>${metaRows}</tbody>
          </table>
        </div>
      `;
    }

    const foldedCardsHtml = renderFoldedCardDetails(card._foldedCards || []);

    elements.detailContainer.innerHTML = `
      <div class="detail-image-section">
        <div class="detail-image">
          ${detailImageHtml}
        </div>
        <div class="detail-image-caption">NO. ${card.number || '---'}</div>
      </div>
      <div class="detail-info-section">
        <div class="detail-header">
          <div class="detail-name">${escapeHtml(card.name || card['名称'] || '')}</div>
          <div class="detail-id-row">${escapeHtml(card['宝可梦日文名称'] || card['名称'] || card.id)}</div>
          <div class="detail-tags">
            ${card['子类别'] ? `<span class="detail-tag">${escapeHtml(card['子类别'])}</span>` : ''}
            ${card['稀有度'] ? `<span class="detail-tag">${escapeHtml(card['稀有度'])}</span>` : ''}
            ${card['ex类型'] ? `<span class="detail-tag">${escapeHtml(card['ex类型'])}</span>` : ''}
          </div>
        </div>

        ${statsHtml ? `
          <div class="detail-section">
            <div class="detail-section-title">基础信息</div>
            <table class="stats-table">
              <tbody>${statsHtml}</tbody>
            </table>
          </div>
        ` : ''}

        ${evolveHtml}
        ${featureHtml}
        ${abilitiesHtml}
        ${descHtml}
        ${metaHtml}
      </div>
      ${foldedCardsHtml}
    `;
  }

  function renderFoldedCardDetails(cards) {
    if (cards.length < 2) return '';
    const records = cards.map(card => {
      const name = card.name || card['宝可梦中文名称'] || card['名称'] || '';
      const titleParts = [card['商品名'], card['商品序号'], card['卡牌序号'] && `#${card['卡牌序号']}`, card['稀有度']]
        .filter(Boolean);
      const rows = Object.entries(card)
        .filter(([key, value]) => !['_foldedCards', '_allRarities', '_setLabels', '_zhCnSets'].includes(key)
          && !key.startsWith('_') && !['image', '卡牌图片', 'artworkId'].includes(key)
          && value !== undefined && value !== null && value !== '')
        .map(([key, value]) => {
          const displayValue = typeof value === 'string' ? value : JSON.stringify(value);
          return `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(displayValue)}</td></tr>`;
        }).join('');
      const imageHtml = card.image
        ? `<img class="folded-print-thumb" src="${escapeHtml(card.image)}" alt="${escapeHtml(name)} 卡图" loading="lazy">`
        : '';
      return `
        <details class="folded-print" open>
          <summary>
            ${imageHtml}
            <span class="folded-print-summary">
              <strong>${escapeHtml(name)}</strong>
              <span>${escapeHtml(titleParts.join(' · '))}</span>
            </span>
          </summary>
          <table class="stats-table folded-print-table"><tbody>${rows}</tbody></table>
        </details>
      `;
    }).join('');
    return `
      <section class="detail-folded-cards" aria-label="折叠卡牌详情">
        <h2>折叠的卡牌 <span>(${cards.length})</span></h2>
        <div class="folded-print-list">${records}</div>
      </section>
    `;
  }

  function updateStats() {
    elements.cardCount.textContent = state.cards.length;
    elements.totalCount.textContent = state.cards.length;
    elements.resultCount.textContent = state.filteredCards.length;
  }

  function updateResultCount() {
    elements.resultCount.textContent = state.filteredCards.length;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function parseBracketEnergy(text) {
    if (!text) return '';
    return escapeHtml(text).replace(/\[([A-Za-z])\]/g, function(match, letter) {
      return '<span class="energy-sym">' + letter + '</span>';
    });
  }

  function parseAbility(abilityStr) {
    if (!abilityStr) return null;
    const parts = [];
    let current = '';
    let inBracket = false;
    for (let i = 0; i < abilityStr.length; i++) {
      const ch = abilityStr[i];
      if (ch === '[') {
        if (inBracket) {
          current += ch;
        } else {
          inBracket = true;
          current = '';
        }
      } else if (ch === ']') {
        if (inBracket) {
          parts.push(current);
          inBracket = false;
        } else {
          current += ch;
        }
      } else {
        current += ch;
      }
    }
    if (parts.length === 0) return null;
    return {
      energy: parts[0] || '',
      name: parts[1] || '',
      damage: parts[2] || '',
      description: parts[3] || ''
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
