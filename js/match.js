(function () {
  'use strict';

  const STORAGE_KEY = 'cardex.manual-artwork-matches.v1';
  const CATEGORY_ORDER = ['草', '火', '水', '雷', '超', '斗', '恶', '钢', '妖', '龙', '无色', '物品', '宝可梦道具', '支援者', '竞技场', '特殊能量', '基本能量'];
  const MAIN_CATEGORY_LABELS = {
    Grass: '草', Fire: '火', Water: '水', Lightning: '雷', Psychic: '超', Fighting: '斗',
    Darkness: '恶', Metal: '钢', Fairy: '妖', Dragon: '龙', Colorless: '无色',
    Item: '物品', Tool: '宝可梦道具', Supporter: '支援者', Stadium: '竞技场', Special: '特殊能量', Basic: '基本能量'
  };
  const els = {};
  const state = {
    mode: 'pokemon',
    species: [],
    speciesByDex: new Map(),
    mainGroupsById: new Map(),
    zhGroupsById: new Map(),
    manualMainGroups: [],
    manualZhGroups: [],
    missingDexGroups: [],
    activeDex: '',
    search: '',
    status: 'pending',
    categoryFilter: '',
    regulationFilter: '',
    showMatchedManual: false,
    selectedMain: new Set(),
    selectedZh: new Set(),
    matches: [],
    touchedMainArtworkIds: new Set(),
    reviewedDex: new Set(),
    currentRules: {},
    toastTimer: 0
  };

  function cacheElements() {
    for (const id of [
      'species-total', 'reviewed-total', 'mapped-total', 'species-controls', 'species-search', 'species-status',
      'shared-category-filter', 'zh-regulation-filter',
      'species-list-title', 'species-list-count', 'species-list', 'match-layout', 'workbench', 'rules-preview',
      'download-rules', 'write-rules', 'export-progress', 'import-progress-button', 'import-progress', 'toast'
    ]) els[id] = document.getElementById(id);
  }

  async function init() {
    cacheElements();
    try {
      const [main, zh, rules] = await Promise.all([
        fetchJson('data/cards.json'), fetchJson('data/zh-cn-cards.json'), fetchJson('data/zh-cn-sets.json')
      ]);
      state.currentRules = rules;
      buildCardGroups(main, zh);
      populateTopFilters();
      loadProgress();
      setupEvents();
      state.activeDex = filteredSpecies()[0]?.dex || '';
      renderAll();
    } catch (error) {
      console.error('Failed to load card matching data:', error);
      els.workbench.innerHTML = '<div class="error-state">卡牌数据读取失败。请通过本地服务器打开 match.html。</div>';
      els['rules-preview'].textContent = '数据加载失败';
    }
  }

  async function fetchJson(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  }

  function normalizeDex(value) {
    const digits = String(value ?? '').match(/\d+/)?.[0];
    return digits ? String(Number(digits)) : '';
  }

  function groupCardsByArtwork(cards, side) {
    const groups = new Map();
    cards.forEach(card => {
      const id = String(card.artworkId || card.id || card.number || card.collectionNumber);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push({ ...card, _side: side });
    });
    return groups;
  }

  function buildCardGroups(mainCards, zhCards) {
    const mainPokemon = mainCards.filter(card => card['类别'] === 'Pokemon' && normalizeDex(card['宝可梦图鉴序号']));
    const zhPokemon = zhCards.filter(card => card.cardType === '宝可梦' && normalizeDex(card.pokedexNumber));
    const mainDexGroups = groupCardsByDex(mainPokemon, 'main');
    const zhDexGroups = groupCardsByDex(zhPokemon, 'zh');

    const allMain = groupCardsByArtwork(mainCards, 'main');
    const allZh = groupCardsByArtwork(zhCards, 'zh');
    state.mainGroupsById = new Map([...allMain].map(([id, cards]) => [id, makeGroup(id, cards, 'main')]));
    state.zhGroupsById = new Map([...allZh].map(([id, cards]) => [id, makeGroup(id, cards, 'zh')]));
    state.manualMainGroups = [...state.mainGroupsById.values()].filter(group => group.cards.some(card => card['类别'] !== 'Pokemon'))
      .sort((a, b) => groupSort(a, b, 'main'));
    state.manualZhGroups = [...state.zhGroupsById.values()].filter(group => group.cards.some(card => card.cardType !== '宝可梦'))
      .sort((a, b) => groupSort(a, b, 'zh'));

    const allDex = new Set([...mainDexGroups.keys(), ...zhDexGroups.keys()]);
    state.species = [...allDex].map(dex => {
      const mainGroups = materializeDexGroups(mainDexGroups.get(dex), 'main');
      const zhGroups = materializeDexGroups(zhDexGroups.get(dex), 'zh');
      return {
        dex,
        label: mainGroups.map(group => group.speciesName).find(Boolean) || chooseCanonicalZhName(zhGroups) || `图鉴 #${dex.padStart(4, '0')}`,
        mainGroups,
        zhGroups
      };
    }).sort((a, b) => Number(a.dex) - Number(b.dex));
    state.speciesByDex = new Map(state.species.map(species => [species.dex, species]));

    const unknownDexCards = zhCards.filter(card => card.cardType === '宝可梦' && !normalizeDex(card.pokedexNumber));
    state.missingDexGroups = [...groupCardsByArtwork(unknownDexCards, 'zh')]
      .map(([id, cards]) => state.zhGroupsById.get(id) || makeGroup(id, cards, 'zh'))
      .sort((a, b) => compareText(a.name, b.name) || compareText(a.id, b.id));
  }

  function groupCardsByDex(cards, side) {
    const groups = new Map();
    cards.forEach(card => {
      const dex = normalizeDex(side === 'main' ? card['宝可梦图鉴序号'] : card.pokedexNumber);
      const id = String(card.artworkId || card.id || card.number || card.collectionNumber);
      if (!groups.has(dex)) groups.set(dex, new Map());
      if (!groups.get(dex).has(id)) groups.get(dex).set(id, []);
      groups.get(dex).get(id).push({ ...card, _side: side });
    });
    return groups;
  }

  function materializeDexGroups(groups, side) {
    if (!groups) return [];
    return [...groups].map(([id, cards]) => makeGroup(id, cards, side)).sort((a, b) => groupSort(a, b, side));
  }

  function makeGroup(id, cards, side) {
    const sorted = [...cards].sort((a, b) => side === 'main'
      ? compareText(a['发售时间'] || '', b['发售时间'] || '') || numeric(a['卡牌序号']) - numeric(b['卡牌序号'])
      : numeric(a.id) - numeric(b.id));
    const representative = sorted[0];
    const name = side === 'main'
      ? String(representative.name || representative['宝可梦中文名称'] || representative['名称'] || '未命名卡牌')
      : String(representative.name || '未命名卡牌');
    return {
      id: String(id), side, cards: sorted, representative, name,
      speciesName: side === 'main' ? String(representative['宝可梦中文名称'] || '') : '',
      image: side === 'main' ? (representative.image || representative['卡牌图片'] || '') : representative.image,
      count: sorted.length,
      codes: unique(sorted.flatMap(card => card.productCodes || [])),
      numbers: unique(sorted.map(card => String(side === 'main'
        ? card.number || card['卡牌序号'] || ''
        : card.collectionNumber || '')).filter(Boolean)),
      products: unique(sorted.flatMap(card => card.products || [])),
      categories: unique(sorted.map(card => categoryLabel(card, side)).filter(Boolean)),
      marks: unique(side === 'zh' ? sorted.map(card => card.regulationMark || '无标记') : [])
    };
  }

  function categoryLabel(card, side) {
    if (side === 'zh') return String(card.category || '未分类');
    const raw = String(card.type || card['子类别'] || '');
    return MAIN_CATEGORY_LABELS[raw] || raw;
  }

  function chooseCanonicalZhName(groups) {
    const counts = new Map();
    groups.forEach(group => group.cards.forEach(card => {
      const base = normalizeZhName(card.name);
      if (base) counts.set(base, (counts.get(base) || 0) + 1);
    }));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length || compareText(a[0], b[0]))[0]?.[0] || '';
  }

  function normalizeZhName(name) {
    let value = String(name || '').trim();
    value = value.replace(/^.*?的/u, '');
    value = value.replace(/^(?:阿罗拉|伽勒尔|洗翠|帕底亚)\s*/u, '');
    value = value.replace(/^(?:超级|起源|一击|连击|白马|黑马|暗黑|焰白|究极|邪恶|冲浪|飞翔)/u, '');
    value = value.replace(/^M(?=[\u4e00-\u9fff])/u, '');
    value = value.replace(/\s+(?:赫月|碧草面具|火灶面具|水井面具|础石面具|拂晓之翼|黄昏之鬃).*$/u, '');
    value = value.replace(/(?:V-UNION|VMAX|VSTAR|GX|EX|ex|V|BREAK|LEGEND|LV\.X)$/i, '').trim();
    if (value.includes(' ')) value = value.split(/\s+/u)[0];
    return value;
  }

  function groupSort(a, b, side) {
    if (side === 'main') {
      const numA = numeric(a.representative['卡牌序号'] || a.representative.number);
      const numB = numeric(b.representative['卡牌序号'] || b.representative.number);
      return numA - numB || compareText(a.id, b.id);
    }
    return numeric(a.representative.id) - numeric(b.representative.id) || compareText(a.id, b.id);
  }

  function populateTopFilters() {
    const allGroups = [...state.mainGroupsById.values(), ...state.zhGroupsById.values()];
    const categories = orderedCategories(unique(allGroups.flatMap(group => group.categories)));
    const marks = [...new Set([...state.zhGroupsById.values()].flatMap(group => group.marks))].sort(compareMarks);
    els['shared-category-filter'].innerHTML = `<option value="">全部属性 / 类别</option>${categories.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}`;
    els['zh-regulation-filter'].innerHTML = `<option value="">全部赛制标记</option>${marks.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}`;
  }

  function loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      if (saved.version !== 1) return;
      state.matches = Array.isArray(saved.matches) ? saved.matches.filter(isValidMatch) : [];
      state.touchedMainArtworkIds = new Set(Array.isArray(saved.touchedMainArtworkIds)
        ? saved.touchedMainArtworkIds.filter(id => state.mainGroupsById.has(String(id))).map(String)
        : []);
      state.matches.forEach(match => match.mainArtworkIds.forEach(id => state.touchedMainArtworkIds.add(id)));
      state.reviewedDex = new Set(Array.isArray(saved.reviewedDex) ? saved.reviewedDex.map(normalizeDex).filter(Boolean) : []);
    } catch (error) {
      console.warn('Ignoring invalid saved matching progress:', error);
      state.matches = [];
      state.reviewedDex = new Set();
    }
  }

  function isValidMatch(match) {
    return match && typeof match.dex === 'string'
      && Array.isArray(match.mainArtworkIds) && match.mainArtworkIds.length
      && match.mainArtworkIds.every(id => state.mainGroupsById.has(String(id)))
      && Array.isArray(match.zhArtworkIds) && match.zhArtworkIds.length
      && match.zhArtworkIds.every(id => state.zhGroupsById.has(String(id)))
      && (match.dex === 'manual' || state.speciesByDex.has(normalizeDex(match.dex)));
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1, updatedAt: new Date().toISOString(), matches: state.matches,
        touchedMainArtworkIds: [...state.touchedMainArtworkIds], reviewedDex: [...state.reviewedDex]
      }));
      return true;
    } catch (error) {
      showToast('浏览器未能保存进度，请先下载进度备份。');
      return false;
    }
  }

  function setupEvents() {
    document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
      state.mode = button.dataset.mode;
      if (state.mode === 'manual' && state.status === 'missing-dex') {
        state.status = 'pending';
        els['species-status'].value = 'pending';
      }
      state.selectedMain.clear();
      state.selectedZh.clear();
      syncActiveSpecies();
      document.querySelectorAll('[data-mode]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === button)));
      els['match-layout'].classList.toggle('manual-mode', state.mode === 'manual');
      els['species-controls'].hidden = state.mode === 'manual';
      renderSpeciesList();
      renderWorkbench();
    }));
    els['species-search'].addEventListener('input', () => {
      state.search = els['species-search'].value.trim().toLocaleLowerCase('zh-CN');
      renderSpeciesList();
      if (state.status === 'missing-dex') renderWorkbench();
    });
    els['species-status'].addEventListener('change', () => {
      state.status = els['species-status'].value;
      syncActiveSpecies();
      renderSpeciesList();
      renderWorkbench();
    });
    els['shared-category-filter'].addEventListener('change', () => {
      state.categoryFilter = els['shared-category-filter'].value;
      syncActiveSpecies();
      renderSpeciesList();
      renderWorkbench();
    });
    els['zh-regulation-filter'].addEventListener('change', () => {
      state.regulationFilter = els['zh-regulation-filter'].value;
      syncActiveSpecies();
      renderSpeciesList();
      renderWorkbench();
    });
    els['export-progress'].addEventListener('click', exportProgress);
    els['import-progress-button'].addEventListener('click', () => els['import-progress'].click());
    els['import-progress'].addEventListener('change', importProgress);
    els['download-rules'].addEventListener('click', downloadRules);
    els['write-rules'].addEventListener('click', writeRules);
  }

  function syncActiveSpecies() {
    if (state.status === 'missing-dex') return;
    if (!filteredSpecies().some(species => species.dex === state.activeDex)) {
      state.activeDex = filteredSpecies()[0]?.dex || '';
    }
  }

  function renderAll() {
    els['match-layout'].classList.toggle('manual-mode', state.mode === 'manual');
    els['species-controls'].hidden = state.mode === 'manual';
    renderStats();
    renderSpeciesList();
    renderWorkbench();
    renderRulesPreview();
  }

  function renderStats() {
    els['species-total'].textContent = state.species.length.toLocaleString('zh-CN');
    els['reviewed-total'].textContent = state.reviewedDex.size.toLocaleString('zh-CN');
    els['mapped-total'].textContent = new Set(state.matches.filter(match => match.dex !== 'manual').map(match => match.dex)).size.toLocaleString('zh-CN');
  }

  function filteredSpecies() {
    return state.species.filter(species => {
      const reviewed = state.reviewedDex.has(species.dex);
      const matched = state.matches.some(match => match.dex === species.dex);
      if (state.status === 'pending' && (reviewed || !hasBothFilteredSides(species))) return false;
      if (state.status === 'reviewed' && !reviewed) return false;
      if (state.status === 'matched' && !matched) return false;
      if (state.status === 'main-only' && (!species.mainGroups.length || species.zhGroups.length)) return false;
      if (state.status === 'zh-only' && (!species.zhGroups.length || species.mainGroups.length)) return false;
      return !state.search || `${species.label} ${species.dex}`.toLocaleLowerCase('zh-CN').includes(state.search);
    });
  }

  function hasBothFilteredSides(species) {
    return filterGroups(species.mainGroups, 'main').length > 0
      && filterGroups(species.zhGroups, 'zh').length > 0;
  }

  function renderSpeciesList() {
    const missingMode = state.status === 'missing-dex';
    const options = missingMode ? [] : filteredSpecies();
    const headings = { pending: '待核对', all: '全部宝可梦', reviewed: '已核对', matched: '已有对应', 'main-only': '仅主站有卡图', 'zh-only': '仅简中有卡图', 'missing-dex': '简中缺少图鉴号' };
    els['species-list-title'].textContent = headings[state.status] || '宝可梦';
    els['species-list-count'].textContent = missingMode ? `${visibleMissingDexGroups().length} 组` : `${options.length} 项`;
    if (missingMode) {
      els['species-list'].innerHTML = '<div class="no-results">在右侧查看待处理卡图</div>';
      return;
    }
    els['species-list'].replaceChildren();
    if (!options.length) {
      els['species-list'].innerHTML = '<div class="no-results">没有找到宝可梦</div>';
      return;
    }
    options.forEach(species => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'species-row';
      row.setAttribute('aria-current', String(state.activeDex === species.dex));
      const dex = document.createElement('span');
      dex.className = 'species-row-dex';
      dex.textContent = `#${species.dex.padStart(4, '0')}`;
      const name = document.createElement('span');
      name.className = 'species-row-name';
      name.textContent = species.label;
      const stateLabel = document.createElement('span');
      stateLabel.className = `species-row-state${state.reviewedDex.has(species.dex) ? ' done' : ''}`;
      stateLabel.textContent = state.reviewedDex.has(species.dex) ? '已核对' : `${species.mainGroups.length}/${species.zhGroups.length}`;
      row.append(dex, name, stateLabel);
      row.addEventListener('click', () => {
        state.activeDex = species.dex;
        state.selectedMain.clear();
        state.selectedZh.clear();
        renderSpeciesList();
        renderWorkbench();
      });
      els['species-list'].appendChild(row);
    });
  }

  function renderWorkbench() {
    if (state.mode === 'manual') {
      renderManualWorkbench();
      return;
    }
    if (state.status === 'missing-dex') {
      renderMissingDexGroups();
      return;
    }
    const species = state.speciesByDex.get(state.activeDex);
    if (!species) {
      els.workbench.innerHTML = state.status === 'pending'
        ? '<div class="no-results">当前筛选下，没有主站与简中站都有卡图的待核对宝可梦。</div>'
        : '<div class="no-results">选择左侧宝可梦开始核对。</div>';
      return;
    }
    const reviewed = state.reviewedDex.has(species.dex);
    const matches = state.matches.filter(match => match.dex === species.dex);
    els.workbench.innerHTML = `
      <div class="workbench-top">
        <div class="workbench-title">
          <h2>${escapeHtml(species.label)} <span class="match-badge">全国图鉴 #${species.dex.padStart(4, '0')}</span>${reviewed ? '<span class="match-badge reviewed">已核对</span>' : ''}</h2>
          <p>主站 ${species.mainGroups.length} 组卡图 · 简中 ${species.zhGroups.length} 组卡图。未选中的组会保持未匹配状态。</p>
        </div>
        <div class="workbench-actions">
          <button class="button button-quiet" type="button" data-action="clear-selection">清除选择</button>
          <button class="button ${reviewed ? 'button-quiet' : 'button-primary'}" type="button" data-action="toggle-reviewed">${reviewed ? '取消已核对' : '标记本组已核对'}</button>
        </div>
      </div>
      <div class="compare-grid">
        ${renderSide(filterGroups(species.mainGroups, 'main'), 'main', '主站', species.mainGroups.length)}
        ${renderSide(filterGroups(species.zhGroups, 'zh'), 'zh', '简中站', species.zhGroups.length)}
      </div>
      ${renderSelectionBar('pokemon')}
      <section class="saved-matches">
        <h3>本宝可梦的匹配关系 <span class="match-badge">${matches.length}</span></h3>
        ${matches.length ? matches.map(renderSavedMatch).join('') : '<p class="empty-matches">暂无对应。可以只匹配部分卡图，也可以标记本组已核对并保留未匹配项。</p>'}
      </section>`;
    attachWorkbenchEvents(species);
  }

  function renderManualWorkbench() {
    const mainGroups = filteredManualGroups('main');
    const zhGroups = filteredManualGroups('zh');
    const mainFilteredTotal = filterGroups(state.manualMainGroups, 'main').length;
    const zhFilteredTotal = filterGroups(state.manualZhGroups, 'zh').length;
    const matches = state.matches.filter(match => match.dex === 'manual');
    els.workbench.innerHTML = `
      <div class="workbench-top">
        <div class="workbench-title">
          <h2>训练家与能量卡自由匹配</h2>
          <p>不按名称或图鉴编号对齐。顶部属性 / 类别筛选会同时作用于两边，赛制标记筛选只作用于简中卡图。</p>
        </div>
        <div class="workbench-actions">
          <label class="show-matched-toggle"><input type="checkbox" data-action="toggle-show-matched" ${state.showMatchedManual ? 'checked' : ''}>显示已匹配</label>
          <button class="button button-quiet" type="button" data-action="clear-selection">清除选择</button>
        </div>
      </div>
      <p class="manual-match-note">已匹配的卡图组默认隐藏；打开“显示已匹配”可继续补充对应关系。</p>
      <div class="compare-grid">
        ${renderSide(mainGroups, 'main', '主站', mainFilteredTotal)}
        ${renderSide(zhGroups, 'zh', '简中站', zhFilteredTotal)}
      </div>
      ${renderSelectionBar('manual')}
      <details class="saved-matches saved-matches-collapsible">
        <summary>已建立的自由匹配关系 <span class="match-badge">${matches.length}</span><small>展开查看或删除</small></summary>
        <div class="saved-matches-list">${matches.length ? matches.map(renderSavedMatch).join('') : '<p class="empty-matches">暂无对应。选择任意一组或多组主站卡图和简中卡图即可建立对应。</p>'}</div>
      </details>`;
    attachWorkbenchEvents(null);
  }

  function filteredManualGroups(side, includeMatched = false) {
    const allGroups = side === 'main' ? state.manualMainGroups : state.manualZhGroups;
    const groups = filterGroups(allGroups, side);
    const matchedIds = new Set(state.matches
      .filter(match => match.dex === 'manual')
      .flatMap(match => side === 'main' ? match.mainArtworkIds : match.zhArtworkIds));
    return groups.filter(group => includeMatched || state.showMatchedManual || !matchedIds.has(group.id));
  }

  function filterGroups(groups, side) {
    return groups.filter(group => {
      if (state.categoryFilter && !group.categories.includes(state.categoryFilter)) return false;
      if (side === 'zh' && state.regulationFilter && !group.marks.includes(state.regulationFilter)) return false;
      return true;
    });
  }

  function renderSide(groups, side, title, totalCount) {
    const selected = side === 'main' ? state.selectedMain : state.selectedZh;
    const mappedIds = new Set(state.matches.flatMap(match => side === 'main' ? match.mainArtworkIds : match.zhArtworkIds));
    return `<section class="compare-column">
      <div class="compare-heading"><h3>${title}（折叠同卡图）</h3><span>显示 ${groups.length} / ${totalCount} 组</span></div>
      <div class="compare-list" aria-label="${title}卡图组">
        ${groups.length ? groups.map(group => renderArtworkOption(group, side, selected.has(group.id), mappedIds.has(group.id), side === 'main' && Boolean(state.currentRules[group.id]?.length))).join('') : '<div class="empty-side">当前筛选下没有卡图</div>'}
      </div>
    </section>`;
  }

  function renderArtworkOption(group, side, checked, mapped, existingRule = false) {
    const numberLabel = group.numbers.length ? `卡牌编号 ${group.numbers.slice(0, 3).join('、')}${group.numbers.length > 3 ? '…' : ''}` : `记录 ${group.count} 张`;
    const categoryLabelText = group.categories.join('、') || '未分类';
    const line = side === 'zh'
      ? `<span class="option-code">${escapeHtml(categoryLabelText)} · ${escapeHtml(group.marks.join('、') || '无标记')}</span><span class="option-code">商品编号：${escapeHtml(group.codes.length ? group.codes.join('、') : '无')}</span>`
      : `<span>${escapeHtml(categoryLabelText)} · ${escapeHtml(unique(group.cards.map(card => card['商品序号']).filter(Boolean)).join('、') || numberLabel)}</span>`;
    const badge = mapped ? '已匹配' : existingRule ? '已有规则' : '';
    return `<label class="artwork-option${badge ? ' is-mapped' : ''}" data-badge="${badge}">
      <input type="checkbox" data-select-side="${side}" data-artwork-id="${escapeHtml(group.id)}" ${checked ? 'checked' : ''} aria-label="选择 ${escapeHtml(group.name)} 卡图组">
      <img loading="lazy" src="${escapeHtml(safeImage(group.image))}" alt="${escapeHtml(group.name)}">
      <span class="artwork-option-info"><strong>${escapeHtml(group.name)}</strong><span>${escapeHtml(numberLabel)} · ${group.count} 张折叠记录</span>${line}</span>
    </label>`;
  }

  function renderSelectionBar(scope) {
    return `<div class="selection-bar">
      <span>已选主站 ${state.selectedMain.size} 组 ↔ 简中 ${state.selectedZh.size} 组</span>
      <button class="button button-primary" type="button" data-action="create-match" data-match-scope="${scope}" ${!state.selectedMain.size || !state.selectedZh.size ? 'disabled' : ''}>建立对应</button>
    </div>`;
  }

  function renderSavedMatch(match) {
    const species = match.dex === 'manual' ? null : state.speciesByDex.get(match.dex);
    const mainGroups = match.mainArtworkIds.map(id => species?.mainGroups.find(group => group.id === id) || state.mainGroupsById.get(id)).filter(Boolean);
    const zhGroups = match.zhArtworkIds.map(id => state.zhGroupsById.get(id)).filter(Boolean);
    const codes = unique(zhGroups.flatMap(group => group.codes));
    const mainNames = mainGroups.map(group => group.name).join('、');
    const zhNames = zhGroups.map(group => group.name).join('、');
    return `<div class="saved-match">
      <span class="saved-match-side" title="${escapeHtml(mainNames)}">${escapeHtml(mainNames)}<small class="saved-match-codes">${mainGroups.length} 组主站卡图</small></span>
      <span class="saved-match-arrow">↔</span>
      <span class="saved-match-side" title="${escapeHtml(zhNames)}">${escapeHtml(zhNames)}<small class="saved-match-codes">商品编号 ${escapeHtml(codes.join('、') || '无')}</small></span>
      <button class="remove-match" type="button" data-action="remove-match" data-match-id="${escapeHtml(match.id)}">删除</button>
    </div>`;
  }

  function renderMissingDexGroups() {
    const groups = visibleMissingDexGroups();
    els.workbench.innerHTML = `
      <div class="workbench-top"><div class="workbench-title"><h2>简中卡牌缺少图鉴号</h2><p>${groups.length} 个折叠同卡图组。这些组尚未分配到物种，先集中展示供你指出对应关系。</p></div><div class="workbench-actions"><button class="button button-quiet" type="button" data-action="export-progress">备份进度</button></div></div>
      <p class="missing-dex-note">这些卡牌不会自动写入任何主站规则。你提供对应宝可梦后，我可以补充映射逻辑，再将它们纳入逐组匹配。</p>
      <div class="missing-dex-list">${groups.map(group => `<article class="missing-dex-group"><img loading="lazy" src="${escapeHtml(safeImage(group.image))}" alt="${escapeHtml(group.name)}"><div><strong>${escapeHtml(group.name)}</strong><span>${group.count} 张折叠记录 · 商品编号 ${escapeHtml(group.codes.join('、') || '无')}</span></div></article>`).join('') || '<div class="no-results">当前筛选下没有卡牌。</div>'}</div>`;
    attachWorkbenchEvents(null);
  }

  function visibleMissingDexGroups() {
    return filterGroups(state.missingDexGroups, 'zh').filter(group =>
      !state.search || `${group.name} ${group.codes.join(' ')}`.toLocaleLowerCase('zh-CN').includes(state.search)
    );
  }

  function attachWorkbenchEvents(species) {
    els.workbench.querySelectorAll('[data-select-side]').forEach(input => {
      input.addEventListener('change', () => {
        const set = input.dataset.selectSide === 'main' ? state.selectedMain : state.selectedZh;
        if (input.checked) set.add(input.dataset.artworkId);
        else set.delete(input.dataset.artworkId);
        const bar = els.workbench.querySelector('.selection-bar');
        if (bar) {
          bar.querySelector('span').textContent = `已选主站 ${state.selectedMain.size} 组 ↔ 简中 ${state.selectedZh.size} 组`;
          bar.querySelector('[data-action="create-match"]').disabled = !state.selectedMain.size || !state.selectedZh.size;
        }
      });
    });
    els.workbench.querySelectorAll('[data-action]').forEach(button => {
      button.addEventListener('click', () => {
        const action = button.dataset.action;
        if (action === 'toggle-show-matched') {
          state.showMatchedManual = button.checked;
          if (!state.showMatchedManual) {
            const matchedMain = new Set(state.matches.filter(match => match.dex === 'manual').flatMap(match => match.mainArtworkIds));
            const matchedZh = new Set(state.matches.filter(match => match.dex === 'manual').flatMap(match => match.zhArtworkIds));
            matchedMain.forEach(id => state.selectedMain.delete(id));
            matchedZh.forEach(id => state.selectedZh.delete(id));
          }
          renderWorkbench();
        } else if (action === 'clear-selection') {
          state.selectedMain.clear();
          state.selectedZh.clear();
          renderWorkbench();
        } else if (action === 'toggle-reviewed' && species) {
          if (state.reviewedDex.has(species.dex)) state.reviewedDex.delete(species.dex);
          else state.reviewedDex.add(species.dex);
          if (state.status === 'pending') syncActiveSpecies();
          saveProgress();
          renderStats();
          renderSpeciesList();
          renderWorkbench();
        } else if (action === 'create-match') {
          createMatch(species, button.dataset.matchScope === 'manual' ? 'manual' : 'pokemon');
        } else if (action === 'remove-match') {
          const removed = state.matches.find(match => match.id === button.dataset.matchId);
          removed?.mainArtworkIds.forEach(id => state.touchedMainArtworkIds.add(id));
          state.matches = state.matches.filter(match => match.id !== button.dataset.matchId);
          saveProgress();
          renderAll();
        } else if (action === 'export-progress') exportProgress();
      });
    });
  }

  function createMatch(species, scope) {
    if (!state.selectedMain.size || !state.selectedZh.size) return;
    state.matches.push({
      id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      dex: scope === 'manual' ? 'manual' : species.dex,
      scope,
      mainArtworkIds: [...state.selectedMain],
      zhArtworkIds: [...state.selectedZh]
    });
    state.selectedMain.forEach(id => state.touchedMainArtworkIds.add(id));
    state.selectedMain.clear();
    state.selectedZh.clear();
    saveProgress();
    renderAll();
    showToast('已建立对应关系，简中折叠组的商品编号已加入待写规则。');
  }

  function buildUpdatedRules(baseRules) {
    const output = { ...baseRules };
    const codesByMainArt = new Map([...state.touchedMainArtworkIds].map(id => [id, new Set()]));
    const activeMainArtworkIds = new Set(state.matches.flatMap(match => match.mainArtworkIds));
    state.matches.forEach(match => {
      match.mainArtworkIds.forEach(mainId => {
        if (!codesByMainArt.has(mainId)) codesByMainArt.set(mainId, new Set());
        const codes = codesByMainArt.get(mainId);
        match.zhArtworkIds.forEach(zhId => (state.zhGroupsById.get(zhId)?.codes || []).forEach(code => codes.add(code)));
      });
    });
    codesByMainArt.forEach((codes, mainId) => {
      if (codes.size) output[mainId] = [...codes];
      else if (!activeMainArtworkIds.has(mainId)) delete output[mainId];
    });
    return {
      output,
      changedKeys: [...codesByMainArt.keys()],
      codesCount: new Set([...codesByMainArt.values()].flatMap(set => [...set])).size
    };
  }

  function renderRulesPreview() {
    const { changedKeys, codesCount } = buildUpdatedRules(state.currentRules);
    els['rules-preview'].textContent = `${changedKeys.length} 个主站卡图规则将按匹配结果更新 · 涉及 ${codesCount} 个商品编号 · 其他规则保留`;
    els['download-rules'].disabled = !changedKeys.length;
    els['write-rules'].disabled = !changedKeys.length;
  }

  function downloadRules() {
    const { output } = buildUpdatedRules(state.currentRules);
    downloadJson('zh-cn-sets.json', output);
    showToast('已下载合并后的简中卡包规则。');
  }

  async function writeRules() {
    if (!state.matches.length) return;
    if (!window.showOpenFilePicker) {
      downloadRules();
      showToast('此浏览器不支持直接写入文件，已下载更新后的规则。');
      return;
    }
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [{ description: '简中卡包规则 JSON', accept: { 'application/json': ['.json'] } }]
      });
      if (handle.name !== 'zh-cn-sets.json') {
        showToast('请选择项目中的 data/zh-cn-sets.json 文件。');
        return;
      }
      const current = JSON.parse(await (await handle.getFile()).text());
      if (!current || Array.isArray(current) || typeof current !== 'object') throw new Error('所选文件不是规则对象。');
      const { output, changedKeys } = buildUpdatedRules(current);
      const writable = await handle.createWritable();
      await writable.write(`${JSON.stringify(output, null, 2)}\n`);
      await writable.close();
      state.currentRules = output;
      renderRulesPreview();
      showToast(`已写入 ${changedKeys.length} 个主站卡图规则。`);
    } catch (error) {
      if (error?.name === 'AbortError') return;
      console.error('Could not write matching rules:', error);
      showToast(error instanceof SyntaxError ? '所选 JSON 无法解析，请重新选择规则文件。' : '写入失败；可以下载更新后的规则文件。');
    }
  }

  function exportProgress() {
    downloadJson('cardex-artwork-matching-progress.json', {
      format: 'cardex-artwork-matching-v1', version: 1, updatedAt: new Date().toISOString(),
      matches: state.matches, touchedMainArtworkIds: [...state.touchedMainArtworkIds], reviewedDex: [...state.reviewedDex]
    });
    showToast('已下载匹配进度备份。');
  }

  async function importProgress(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      if (imported.format !== 'cardex-artwork-matching-v1' || imported.version !== 1) throw new Error('进度文件格式不匹配。');
      state.matches = Array.isArray(imported.matches) ? imported.matches.filter(isValidMatch) : [];
      state.touchedMainArtworkIds = new Set(Array.isArray(imported.touchedMainArtworkIds)
        ? imported.touchedMainArtworkIds.filter(id => state.mainGroupsById.has(String(id))).map(String)
        : []);
      state.matches.forEach(match => match.mainArtworkIds.forEach(id => state.touchedMainArtworkIds.add(id)));
      state.reviewedDex = new Set(Array.isArray(imported.reviewedDex) ? imported.reviewedDex.map(normalizeDex).filter(Boolean) : []);
      saveProgress();
      renderAll();
      showToast('已导入并保存匹配进度。');
    } catch (error) {
      showToast(error.message || '进度文件读取失败。');
    }
  }

  function downloadJson(filename, data) {
    const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function orderedCategories(values) {
    return values.sort((a, b) => {
      const indexA = CATEGORY_ORDER.indexOf(a);
      const indexB = CATEGORY_ORDER.indexOf(b);
      return (indexA < 0 ? CATEGORY_ORDER.length : indexA) - (indexB < 0 ? CATEGORY_ORDER.length : indexB) || compareText(a, b);
    });
  }

  function compareMarks(a, b) {
    if (a === '无标记') return 1;
    if (b === '无标记') return -1;
    return compareText(a, b);
  }

  function safeImage(path) { return String(path || '').replace(/["<>]/g, ''); }
  function unique(values) { return [...new Set(values.filter(value => value !== null && value !== undefined && String(value) !== '').map(String))]; }
  function numeric(value) { const result = Number.parseInt(String(value || '').replace(/\D/g, ''), 10); return Number.isFinite(result) ? result : 0; }
  function compareText(a, b) { return String(a).localeCompare(String(b), 'zh-CN', { numeric: true, sensitivity: 'base' }); }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function showToast(message) {
    window.clearTimeout(state.toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    state.toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 3200);
  }

  init();
})();
