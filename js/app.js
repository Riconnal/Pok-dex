(function() {
  'use strict';

  const state = {
    config: null,
    cards: [],
    filteredCards: [],
    searchQuery: '',
    filters: {},
    sortRules: [{ field: 'number', order: 'asc' }],
    collapseMode: false
  };

  const elements = {};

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
    await loadData();
    setupFilters();
    setupSortRules();
    setupEventListeners();
    setupRouter();
    applyFilters();
    updateView();
  }

  function cacheElements() {
    elements.searchInput = document.getElementById('search-input');
    elements.filtersGroup = document.getElementById('filters-group');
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
    elements.viewGrid = document.getElementById('view-grid');
    elements.viewDetail = document.getElementById('view-detail');
    elements.detailContainer = document.getElementById('detail-container');
    elements.backBtn = document.getElementById('back-btn');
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
    if (!state.config || !state.config.filterCategories) return;

    state.config.filterCategories.forEach(cat => {
      const values = [...new Set(state.cards.map(c => c[cat.key]).filter(Boolean))];
      if (values.length === 0) return;

      const select = document.createElement('select');
      select.className = 'filter-select';
      select.dataset.filterKey = cat.key;
      select.multiple = true;
      select.size = 1;
      select.title = cat.label + '（按住 Cmd/Ctrl 多选）';

      const defaultOption = document.createElement('option');
      defaultOption.value = '';
      defaultOption.textContent = cat.label + '：全部';
      select.appendChild(defaultOption);

      values.forEach(val => {
        const option = document.createElement('option');
        option.value = val;
        option.textContent = val;
        select.appendChild(option);
      });

      select.addEventListener('change', (e) => {
        const selected = Array.from(e.target.selectedOptions)
          .map(opt => opt.value)
          .filter(val => val !== '');
        state.filters[cat.key] = selected;
        updateFilterTags();
        applyFilters();
      });

      select.addEventListener('dblclick', function() {
        this.selectedIndex = 0;
        this.dispatchEvent(new Event('change'));
      });

      elements.filtersGroup.appendChild(select);
    });
  }

  function setupSortRules() {
    renderSortRules();
    elements.addSortBtn.addEventListener('click', () => {
      state.sortRules.push({ field: 'number', order: 'asc' });
      renderSortRules();
    });
  }

  function renderSortRules() {
    elements.sortRules.innerHTML = '';

    const naturalAvailable = isNaturalSortAvailable();

    state.sortRules.forEach((rule, index) => {
      const ruleDiv = document.createElement('div');
      ruleDiv.className = 'sort-rule';

      const fieldSelect = document.createElement('select');
      fieldSelect.className = 'sort-select';
      fieldSelect.dataset.index = index;
      SORT_FIELDS.forEach(field => {
        const opt = document.createElement('option');
        opt.value = field.value;
        opt.textContent = field.label;
        if (field.value === rule.field) opt.selected = true;
        // 自然排序选项在条件不满足时禁用
        if (field.value === 'natural' && !naturalAvailable) {
          opt.disabled = true;
        }
        fieldSelect.appendChild(opt);
      });

      // 如果当前选中了自然排序但条件不满足，自动切换到编号
      if (rule.field === 'natural' && !naturalAvailable) {
        rule.field = 'number';
      }

      const orderSelect = document.createElement('select');
      orderSelect.className = 'sort-select sort-order-select';
      orderSelect.dataset.index = index;
      ['asc', 'desc'].forEach(order => {
        const opt = document.createElement('option');
        opt.value = order;
        opt.textContent = order === 'asc' ? '↑' : '↓';
        if (order === rule.order) opt.selected = true;
        orderSelect.appendChild(opt);
      });

      const removeBtn = document.createElement('button');
      removeBtn.className = 'sort-remove-btn';
      removeBtn.textContent = '×';
      removeBtn.title = '移除此排序规则';
      removeBtn.style.display = state.sortRules.length > 1 ? '' : 'none';

      fieldSelect.addEventListener('change', (e) => {
        state.sortRules[index].field = e.target.value;
        applyFilters();
      });

      orderSelect.addEventListener('change', (e) => {
        state.sortRules[index].order = e.target.value;
        applyFilters();
      });

      removeBtn.addEventListener('click', () => {
        if (state.sortRules.length > 1) {
          state.sortRules.splice(index, 1);
          renderSortRules();
          applyFilters();
        }
      });

      ruleDiv.appendChild(fieldSelect);
      ruleDiv.appendChild(orderSelect);
      ruleDiv.appendChild(removeBtn);
      elements.sortRules.appendChild(ruleDiv);
    });
  }

  function updateFilterTags() {
    elements.filterTags.innerHTML = '';

    Object.entries(state.filters).forEach(([key, values]) => {
      if (values.length > 0) {
        values.forEach(value => {
          const tag = document.createElement('span');
          tag.className = 'filter-tag-item';
          tag.innerHTML = `${escapeHtml(value)}<span class="remove-tag" data-key="${key}" data-value="${value}">×</span>`;
          elements.filterTags.appendChild(tag);
        });
      }
    });

    document.querySelectorAll('.filter-tag-item .remove-tag').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const key = e.target.dataset.key;
        const value = e.target.dataset.value;
        const select = document.querySelector(`.filter-select[data-filter-key="${key}"]`);
        if (select) {
          Array.from(select.options).forEach(opt => {
            if (opt.value === value) opt.selected = false;
          });
          state.filters[key] = state.filters[key].filter(v => v !== value);
          updateFilterTags();
          applyFilters();
        }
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
      elements.searchInput.value = '';
      elements.collapseToggle.checked = false;
      document.querySelectorAll('.filter-select').forEach(sel => {
        Array.from(sel.options).forEach(opt => opt.selected = false);
        sel.selectedIndex = 0;
      });
      updateFilterTags();
      renderSortRules();
      applyFilters();
    });

    elements.backBtn.addEventListener('click', () => {
      window.location.hash = '#/';
    });

    elements.collapseToggle.addEventListener('change', (e) => {
      state.collapseMode = e.target.checked;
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
    const card = state.cards.find(c => c.id === cardId);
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
        result = result.filter(card => values.includes(card[key]));
      }
    });

    if (state.collapseMode) {
      result = collapseSameNameCards(result);
    }

    result = sortCards(result);
    state.filteredCards = result;
    renderCards();
    updateResultCount();
    // 筛选变化后重新渲染排序选项（更新自然排序可用性）
    renderSortRules();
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
    'U': 2,
    'R': 3,
    'RR': 4,
    'AR': 5,
    'SR': 6,
    'SAR': 7,
    'UR': 8
  };

  // Pokemon 属性列表（用于自然排序条件检测）
  const POKEMON_TYPES = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Dragon', 'Colorless'];

  // 判断是否满足自然排序条件：开启折叠 + 筛选了Pokemon属性
  function isNaturalSortAvailable() {
    if (!state.collapseMode) return false;
    const attrFilter = state.filters['子类别'];
    if (!attrFilter || attrFilter.length === 0) return false;
    // 检查是否只筛选了Pokemon属性
    return attrFilter.every(attr => POKEMON_TYPES.includes(attr));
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
        return depthA - depthB;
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

  // 折叠同名卡，保留发售时间最早、卡牌序号最小的卡
  function collapseSameNameCards(cards) {
    const groups = {};

    cards.forEach(card => {
      const key = getSameNameKey(card);
      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(card);
    });

    return Object.values(groups).map(group => {
      if (group.length === 1) {
        const card = group[0];
        card._allRarities = card['稀有度'] ? [card['稀有度']] : [];
        return card;
      }

      // 按发售时间排序（早的在前），发售时间相同按卡牌序号排序（小的在前）
      const sortedGroup = group.sort((a, b) => {
        const dateA = a['发售时间'] || '';
        const dateB = b['发售时间'] || '';
        if (dateA !== dateB) {
          return dateA < dateB ? -1 : 1;
        }
        const numA = parseInt(a['卡牌序号']) || 0;
        const numB = parseInt(b['卡牌序号']) || 0;
        return numA - numB;
      });

      const selectedCard = { ...sortedGroup[0] };

      // 收集所有稀有度（去重，排除空值，按稀有度顺序排序）
      const raritySet = new Set();
      sortedGroup.forEach(c => {
        if (c['稀有度']) raritySet.add(c['稀有度']);
      });
      selectedCard._allRarities = Array.from(raritySet).sort((a, b) => {
        return (RARITY_ORDER[a] || 0) - (RARITY_ORDER[b] || 0);
      });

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

    cardEl.innerHTML = `
      <div class="card-image">
        ${cardImageHtml}
      </div>
      <div class="card-body">
        <div class="card-header">
          <div class="card-name">${escapeHtml(card.name || card['宝可梦中文名称'] || card['名称'] || '')}</div>
          <div class="card-number">#${card.number || ''}</div>
        </div>
        <div class="card-tags">
          ${card['子类别'] ? `<span class="card-tag">${escapeHtml(card['子类别'])}</span>` : ''}
          ${rarityTags}
          ${card['ex类型'] ? `<span class="card-tag">${escapeHtml(card['ex类型'])}</span>` : ''}
        </div>
        <div class="card-stats">
          ${card.hp !== undefined ? `<div class="card-stat"><span class="card-stat-value">${card.hp}</span><span>HP</span></div>` : ''}
          ${card['商品序号'] ? `<div class="card-stat"><span class="card-stat-value" style="font-size:11px;">${escapeHtml(card['商品序号'])}</span><span>SET</span></div>` : ''}
        </div>
      </div>
    `;

    cardEl.addEventListener('click', () => {
      window.location.hash = `#/card/${card.id}`;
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
