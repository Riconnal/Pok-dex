(() => {
  'use strict';

  const {
    sets, cardImage, makeBox, storageKey, emptyRecord, readRecord, selectedBox, addBox,
    nextUnfinishedPack, beginPack, revealCard, summarizePack,
    applyFinish, finishLabel, isMirror, rarityColors, moveLight, trackLight,
  } = globalThis.CardexSimulator;

  const $ = selector => document.querySelector(selector);
  const stage = $('#stage');
  const stageContent = $('#stage-content');
  const mainAction = $('#main-action');
  const quickAction = $('#quick-action');
  const peekAction = $('#peek-action');
  const boxMeter = $('#box-meter');
  const boxSelect = $('#box-select');
  const counterFormat = new Intl.NumberFormat('zh-CN');
  const pad = number => String(number).padStart(2, '0');
  const cardNumber = number => String(number).padStart(3, '0');
  const appURL = new URL(location.href);
  const setSelect = $('#set-select select');
  const featuredFinishes = ['AR', 'SR', 'MA', 'SAR', 'MUR'];
  const rarityList = ['N', 'R', 'RR', 'mirror', ...featuredFinishes];

  let set = sets.find(candidate => candidate.id === appURL.searchParams.get('set')) ?? sets[0];
  let catalog = [];
  let cards = new Map();
  let record = emptyRecord();
  let storageWorks = true;
  let pending = false;
  let viewHasData = false;
  let previousMode;
  let previousCard;

  function element(tag, className, html) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (html !== undefined) node.textContent = html;
    return node;
  }

  function cardFace(pull, options = {}) {
    const card = cards.get(pull.number);
    const face = element('div', 'card-face');
    const image = element('img');
    image.src = cardImage(set, card.number);
    image.alt = options.hidden ? '' : card.name;
    image.loading = options.lazy ? 'lazy' : 'eager';
    image.draggable = false;
    face.append(image);
    applyFinish(face, card, pull.finish);
    return face;
  }

  function miniCard(pull, count, lazy = false) {
    const card = cards.get(pull.number);
    const button = element('button', 'mini-card');
    button.type = 'button';
    button.setAttribute('aria-label', card.name + '，' + finishLabel(pull.finish));
    button.style.setProperty('--rarity-color', rarityColors[isMirror(pull.finish) ? 'mirror' : pull.finish]);
    const meta = element('span', 'mini-meta');
    meta.append(
      element('span', '', count ? '×' + counterFormat.format(count) : '#' + cardNumber(card.number)),
      element('b', '', isMirror(pull.finish) ? '镜面' : finishLabel(pull.finish)),
    );
    button.append(cardFace(pull, { lazy }), meta);
    button.addEventListener('click', () => previewCard(pull));
    return button;
  }

  function previewCard(pull) {
    const face = cardFace(pull);
    $('#preview-title').textContent = cards.get(pull.number).name + ' · ' + finishLabel(pull.finish);
    $('#preview-art').replaceChildren(face);
    trackLight(face);
    $('#card-dialog').showModal();
  }

  function packWrapper() {
    const wrapper = element('span', 'wrapper');
    const art = element('img', 'wrapper-art');
    art.src = new URL(set.packArt, set.artDirectory).href;
    art.alt = '';
    art.draggable = false;
    wrapper.style.setProperty('--tear-y', (set.tearAt ?? 25) + '%');
    wrapper.setAttribute('aria-hidden', 'true');
    wrapper.append(art);
    return wrapper;
  }

  function sealedWrapper() {
    const button = element('button', 'wrapper-button');
    const wrapper = packWrapper();
    button.type = 'button';
    button.setAttribute('aria-label', '拆开卡包，也可横划四分之一处的撕口');
    button.append(wrapper);

    let gesture = null;
    let openedBySwipe = false;
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || gesture) return;
      openedBySwipe = false;
      const rect = wrapper.getBoundingClientRect();
      const tearRatio = (set.tearAt ?? 25) / 100;
      if (Math.abs((event.clientY - rect.top) / rect.height - tearRatio) > .11 ||
          event.clientX < rect.left || event.clientX > rect.right) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointermove', event => {
      if (gesture?.id !== event.pointerId) return;
      const distance = Math.abs(event.clientX - gesture.x);
      const progress = Math.min(1, distance / (wrapper.clientWidth * .48));
      wrapper.style.setProperty('--rip-progress', (progress * 100) + '%');
    });
    button.addEventListener('pointerup', event => {
      if (gesture?.id !== event.pointerId) return;
      const dx = Math.abs(event.clientX - gesture.x);
      const dy = Math.abs(event.clientY - gesture.y);
      gesture = null;
      wrapper.style.removeProperty('--rip-progress');
      openedBySwipe = dx > wrapper.clientWidth * .33 && dx > dy;
      if (openedBySwipe) primaryAction();
    });
    button.addEventListener('pointercancel', () => {
      gesture = null;
      wrapper.style.removeProperty('--rip-progress');
    });
    button.addEventListener('click', event => {
      if (openedBySwipe && event.detail !== 0) return;
      primaryAction();
    });
    return button;
  }

  function animateTear() {
    const layer = element('div', 'tear-layer');
    const wrapper = packWrapper();
    const seal = wrapper.cloneNode(true);
    seal.classList.add('tear-seal');
    wrapper.classList.add('tear-body');
    layer.setAttribute('aria-hidden', 'true');
    layer.append(wrapper, seal);
    layer.addEventListener('animationend', event => {
      if (event.target === layer) layer.remove();
    });
    stageContent.append(layer);
  }

  function cardDeck(pack, session, animate) {
    const deck = element('div', 'deck-gesture' + (animate ? ' is-new' : ''));
    const remaining = pack.slice(session.current);
    const canPeek = remaining.length > 1;
    deck.setAttribute('role', 'group');
    deck.setAttribute('aria-label', '本包当前及后续卡位');
    const layers = remaining.map((pull, offset) => {
      const index = session.current + offset;
      const active = offset === 0;
      const button = element('button', 'deck-layer' + (active ? ' is-current' : ''));
      const frame = element('span', 'deck-window');
      const face = cardFace(pull, { hidden: true });
      const label = element('span', 'deck-slot', pad(index + 1));
      label.setAttribute('aria-hidden', 'true');
      frame.append(face);
      button.type = 'button';
      button.setAttribute('aria-label', '第 ' + (index + 1) + ' 张' + (session.seen[index] ? '，' + cards.get(pull.number).name : '，未翻开'));
      button.style.setProperty('--foil-color', rarityColors[isMirror(pull.finish) ? 'mirror' : pull.finish]);
      button.append(frame, label);
      deck.append(button);
      return { button, face, active, index };
    });

    let peeking = false;
    let peekSide = -1;
    let peekAmount = 0;
    let peekDirection = peekSide;
    let pointer = null;
    let suppressClick = false;
    let frame = 0;
    let light = { x: .5, y: .5, active: false };
    let peekPose = light;

    function position() {
      const { x, y } = peeking ? peekPose : light;
      const last = Math.max(1, layers.length - 1);
      const cardWidth = layers[0].button.offsetWidth;
      const room = Math.max(0, deck.clientWidth - cardWidth - 32);
      const edgeWidth = Math.min(cardWidth * .045, 10, room / last);
      layers.forEach(({ button, face }, offset) => {
        const lane = .5 + peekSide * (offset / last - .5);
        const weight = Math.max(0, 1 - Math.abs(lane - x) * 2);
        const offsetX = peeking
          ? (lane - .5) * last * edgeWidth * peekAmount + (x - .5) * (9 + 4 * weight)
          : (x - .5) * 9 + Math.min(6, offset) * .65;
        const offsetY = peeking
          ? offset * .34 + (y - .5) * (8 + 3 * weight)
          : (y - .5) * 6 + Math.min(6, offset) * 1.3;
        const turn = (x - .5) * 3 + (peeking ? (lane - .5) * 1.2 * peekAmount : 0);
        button.style.setProperty('--deck-x', offsetX + 'px');
        button.style.setProperty('--deck-y', offsetY + 'px');
        button.style.setProperty('--rz', turn + 'deg');
        button.style.setProperty('--rx', ((.5 - y) * (peeking ? 3 + weight * 7 : 11)) + 'deg');
        button.style.setProperty('--ry', ((x - .5) * (peeking ? 4 + weight * 8 : 15)) + 'deg');
        const edgeLight = peekSide < 0 ? .15 : .85;
        moveLight(face, peeking && offset > 0 ? edgeLight + (light.x - lane) * .22 : light.x,
          light.y, light.active ? .75 + weight * .31 : .45);
      });
    }

    function queuePosition() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        position();
      });
    }

    function follow(event) {
      const rect = deck.getBoundingClientRect();
      light = {
        x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
        active: true,
      };
      queuePosition();
    }

    function spread(open, side = peekSide) {
      peeking = open;
      peekSide = side;
      if (!open) peekAmount = 0;
      deck.classList.toggle('is-peeking', open);
      deck.dataset.peekSide = side < 0 ? 'left' : 'right';
      peekAction.setAttribute('aria-pressed', String(open));
      peekAction.textContent = open ? '收拢卡叠' : '搓看后续';
      $('#stage-instruction').textContent = open ? '点卡边翻开，点空白处收拢' : canPeek ? '从卡边横拖或点「搓看后续」' : '已到本包最后一张';
      layers.forEach(({ button, active }, offset) => {
        button.tabIndex = open || active ? 0 : -1;
        button.toggleAttribute('inert', !open && !active);
        button.style.zIndex = String(layers.length - offset);
      });
      position();
    }

    layers.forEach(({ button, index }) => button.addEventListener('click', event => {
      if (suppressClick && event.detail !== 0) return;
      if (peeking) {
        spread(false);
        updatePack(state => revealCard(state, index));
      } else {
        primaryAction();
      }
      if (event.detail === 0) mainAction.focus({ preventScroll: true });
    }));

    deck.addEventListener('pointerdown', event => {
      if (!canPeek || event.button !== 0 || pointer) return;
      suppressClick = false;
      const box = layers[0].button.getBoundingClientRect();
      const fraction = (event.clientX - box.left) / box.width;
      const side = fraction < .3 ? -1 : fraction > .7 ? 1 : 0;
      if (!peeking && (!side || !event.target.closest('.deck-layer.is-current'))) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, side, dragging: false, startAmount: peekAmount };
    });
    deck.addEventListener('pointermove', event => {
      follow(event);
      if (pointer?.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (!pointer.dragging) {
        const distance = Math.abs(dx);
        if (distance <= 9 || distance <= Math.abs(dy) * .7) return;
        suppressClick = true;
        pointer.dragging = true;
        deck.setPointerCapture(event.pointerId);
        deck.classList.add('is-dragging');
        if (!peeking) peekDirection = Math.sign(dx);
      }
      peekAmount = Math.min(1, Math.max(0, pointer.startAmount + dx * peekDirection / 62));
      peekPose = light;
      if (!peeking) {
        spread(true, pointer.side);
      }
    });
    function finishDrag(event) {
      if (pointer?.id !== event.pointerId) return;
      const { dragging } = pointer;
      pointer = null;
      if (!dragging) return;
      if (peeking && peekAmount === 0) spread(false);
      else position();
      deck.classList.remove('is-dragging');
    }

    deck.addEventListener('pointerup', finishDrag);
    deck.addEventListener('pointercancel', finishDrag);
    deck.addEventListener('lostpointercapture', finishDrag);
    deck.addEventListener('pointerleave', () => {
      if (pointer) return;
      light = { x: .5, y: .5, active: false };
      queuePosition();
    });

    deck.closePeek = () => {
      if (!peeking) return false;
      if (pointer?.dragging) finishDrag({ pointerId: pointer.id });
      if (deck.contains(document.activeElement)) peekAction.focus({ preventScroll: true });
      spread(false);
      return true;
    };
    deck.togglePeek = () => {
      if (!canPeek) return false;
      if (!deck.closePeek()) {
        peekAmount = 1;
        peekDirection = peekSide;
        peekPose = light;
        spread(true);
      }
      return true;
    };
    deck.addEventListener('click', event => {
      if (event.target === deck && !suppressClick) deck.closePeek();
    });
    deck.reposition = position;
    spread(false);
    queuePosition();
    return deck;
  }

  function setAction(button, text, icon) {
    button.replaceChildren(document.createTextNode(text));
    if (icon) {
      const arrow = element('span', '', icon);
      arrow.setAttribute('aria-hidden', 'true');
      button.append(arrow);
    }
  }

  function renderStage() {
    const box = selectedBox(record);
    const index = box.selectedPack;
    const session = box.sessions[index];
    const pack = box.packs?.[index];
    const mode = !session ? 'sealed' : session.summary ? 'summary' : 'draw';
    const total = pack?.length ?? set.slots.length;
    stage.dataset.mode = mode;
    $('#stage-position').textContent = '第 ' + pad(record.selectedBox + 1) + ' 盒 · 第 ' + pad(index + 1) + ' 包';
    $('#step-dots').hidden = mode !== 'draw';
    peekAction.hidden = mode !== 'draw' || session.current >= total - 1;
    quickAction.hidden = mode !== 'draw';
    quickAction.textContent = '本包一览';
    mainAction.disabled = pending || !viewHasData;

    if (mode === 'sealed') {
      stageContent.replaceChildren(sealedWrapper());
      $('#stage-status').textContent = '未拆封';
      $('#stage-instruction').textContent = '点按拆包，或沿上方撕口横划';
      $('#caption-title').textContent = '准备拆包';
      $('#caption-detail').textContent = box.legacy ? '本盒沿用旧版封包卡位' : '每包 ' + total + ' 张 · 单盒 ' + set.packsPerBox + ' 包';
      setAction(mainAction, '拆开卡包', '↗');
    } else if (mode === 'summary') {
      const grid = element('div', 'summary-grid');
      grid.append(...pack.map(pull => miniCard(pull)));
      stageContent.replaceChildren(grid);
      $('#stage-status').textContent = box.opened === set.packsPerBox ? '本盒已拆完' : '本包已拆完';
      $('#stage-instruction').textContent = '点按卡牌可放大查看闪膜';
      $('#caption-title').textContent = '本包一览';
      $('#caption-detail').textContent = '共 ' + total + ' 张，已计入收藏';
      const next = nextUnfinishedPack(box, set.packsPerBox);
      setAction(mainAction, next < 0 ? '选择下一盒' : box.sessions[next] ? '继续下一包' : '拆开下一包', '↗');
    } else {
      const pull = pack[session.current];
      const card = cards.get(pull.number);
      const seen = session.seen.filter(Boolean).length;
      const cardId = record.selectedBox + ':' + index + ':' + session.current + ':' + seen;
      if (mode !== previousMode || cardId !== previousCard) {
        stageContent.replaceChildren(cardDeck(pack, session, true));
      }
      previousCard = cardId;
      $('#stage-status').textContent = '翻卡中';
      const dots = session.seen.map((opened, position) =>
        element('i', position === session.current ? 'is-current' : opened ? 'is-seen' : ''));
      $('#step-dots').replaceChildren(...dots);
      $('#caption-title').textContent = card.name;
      $('#caption-detail').textContent = '#' + cardNumber(card.number) + '/' + set.printedTotal
        + ' · ' + finishLabel(pull.finish) + ' · 第 ' + (session.current + 1) + ' 张';
      $('#announcement').textContent = '第 ' + (session.current + 1) + ' 张，' + card.name + '，'
        + finishLabel(pull.finish) + '。本包已入藏 ' + seen + ' 张。';
      setAction(mainAction, seen < total ? '下一张未翻卡' : '本包一览', '→');
      quickAction.hidden = seen === total;
    }
    previousMode = mode;
  }

  function renderBox() {
    const box = selectedBox(record);
    $('#box-opened').textContent = box.opened;
    $('#box-total').textContent = ' / ' + set.packsPerBox;
    const options = record.shelf.map((entry, index) => {
      const status = entry.legacy ? ' · 旧封包' : '';
      const option = element('option', '', '第 ' + pad(index + 1) + ' 盒' + status + ' · ' + entry.opened + '/' + set.packsPerBox);
      option.value = String(index);
      return option;
    });
    boxSelect.replaceChildren(...options);
    boxSelect.value = String(record.selectedBox);
    boxMeter.style.setProperty('--packs', set.packsPerBox);
    if (boxMeter.childElementCount !== set.packsPerBox) {
      const segments = Array.from({ length: set.packsPerBox }, (_, index) => {
        const button = element('button', 'pack-segment', pad(index + 1));
        button.type = 'button';
        button.addEventListener('click', () => update(state => { selectedBox(state).selectedPack = index; }));
        return button;
      });
      boxMeter.replaceChildren(...segments);
    }
    for (const [index, button] of Array.from(boxMeter.children).entries()) {
      const session = box.sessions[index];
      const done = session?.seen.every(Boolean);
      const status = done ? '已拆完' : session ? '翻卡中' : '未拆封';
      button.classList.toggle('is-open', Boolean(done));
      button.classList.toggle('is-partial', Boolean(session && !done));
      button.setAttribute('aria-pressed', String(index === box.selectedPack));
      button.setAttribute('aria-label', '第 ' + (index + 1) + ' 包，' + status);
      button.title = status;
    }
    $('#guarantees').textContent = set.guaranteed.map(rule => catalog.find(card => {
      const pool = set.pools[rule.pool];
      return pool.rarity ? card.rarity === pool.rarity : pool.numbers?.includes(card.number);
    })?.rarity + ' × ' + rule.count).join('  ·  ');
  }

  function inventoryEntries() {
    return Object.entries(record.inventory).map(([key, count]) => {
      const [number, finish] = key.split(':');
      return { number: Number(number), finish, count };
    }).filter(pull => cards.has(pull.number)).sort((a, b) => a.number - b.number || a.finish.localeCompare(b.finish));
  }

  function renderCounters(container, base, unique) {
    const counts = [...base];
    if (unique !== undefined) counts.push(['收集编号', unique + ' / ' + catalog.length]);
    container.replaceChildren(...counts.map(([label, value]) => {
      const counter = element('div', 'counter');
      counter.append(element('strong', '', typeof value === 'number' ? counterFormat.format(value) : value), element('span', '', label));
      return counter;
    }));
  }

  function renderRarities(container, rarities, entries) {
    container.replaceChildren(...rarities.map(finish => {
      const line = element('span', 'rarity-stat');
      const matches = entries.filter(pull => finish === 'mirror' ? isMirror(pull.finish) : pull.finish === finish);
      const count = matches.reduce((sum, pull) => sum + pull.count, 0);
      line.style.setProperty('--rarity-color', rarityColors[finish]);
      line.append(element('b', '', finish === 'mirror' ? '镜面' : finishLabel(finish)), element('span', '', counterFormat.format(count)));
      return line;
    }));
  }

  function renderCollection(entries = inventoryEntries()) {
    if ($('#collection').hidden) return;
    const filter = $('#finish-filter').value;
    const visible = entries.filter(pull => filter === 'all' || (filter === 'mirror' ? isMirror(pull.finish) : pull.finish === filter));
    $('#collection-grid').replaceChildren(...visible.map(pull => miniCard(pull, pull.count, true)));
    $('#collection-empty').hidden = visible.length > 0;
    $('#collection-empty').textContent = entries.length ? '还没有抽到这个类别的卡牌。' : '拆开第一包后，你的卡牌会出现在这里。';

    const history = record.recent.map((pack, index) => {
      const row = element('div', 'recent-row');
      const hits = pack.filter(pull => featuredFinishes.includes(pull.finish));
      const best = hits.length ? hits : pack.filter(pull => pull.finish === 'RR' || isMirror(pull.finish));
      const highlight = element('div', 'recent-cards');
      highlight.append(...best.map(pull => miniCard(pull, null, true)));
      row.append(element('h3', '', '累计第 ' + (record.packs - index) + ' 包'), highlight);
      return row;
    });
    $('#history-empty').hidden = history.length > 0;
    $('#recent-packs').replaceChildren(...history);
  }

  function renderStats() {
    const entries = inventoryEntries();
    const base = [['已拆完盒', record.boxes], ['已拆包', record.packs], ['已获得', record.cards]];
    renderCounters($('#quick-stats'), base);
    renderCounters($('#collection-stats'), base, new Set(entries.map(pull => pull.number)).size);
    renderRarities($('#quick-rarities'), featuredFinishes, entries);
    renderRarities($('#all-rarities'), rarityList, entries);
    $('#save-note').lastChild.textContent = storageWorks ? ' 进度保存在当前浏览器' : ' 当前浏览器无法保存，刷新会丢失进度';
    renderCollection(entries);
  }

  function render() {
    renderStage();
    renderBox();
    renderStats();
  }

  function refreshView() {
    const collecting = location.hash === '#collection';
    $('#opening').hidden = collecting;
    $('#collection').hidden = !collecting;
    for (const link of document.querySelectorAll('.views a')) {
      if (link.hash === (collecting ? '#collection' : '#opening')) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (viewHasData) renderCollection();
  }

  function loadRecord(fallback) {
    try {
      return readRecord(localStorage, storageKey(set.id), fallback);
    } catch {
      storageWorks = false;
      return fallback;
    }
  }

  async function update(action) {
    if (pending || !viewHasData) return;
    pending = true;
    const source = set;
    const key = storageKey(source.id);
    let openedWrapper = false;
    const commit = () => {
      if (source !== set) return;
      if (storageWorks) record = loadRecord(record);
      openedWrapper = action(record) === true;
      try {
        localStorage.setItem(key, JSON.stringify(record));
        storageWorks = true;
      } catch {
        storageWorks = false;
      }
    };
    try {
      if (location.protocol !== 'file:' && navigator.locks?.request) await navigator.locks.request(key, commit);
      else commit();
    } catch (error) {
      showError(error);
    } finally {
      pending = false;
      if (viewHasData && set === source) {
        render();
        if (openedWrapper && !matchMedia('(prefers-reduced-motion: reduce)').matches) animateTear();
      }
    }
  }

  function updatePack(action) {
    const boxIndex = record.selectedBox;
    const packIndex = selectedBox(record).selectedPack;
    return update(state => {
      const box = selectedBox(state);
      if (state.selectedBox === boxIndex && box.selectedPack === packIndex) {
        return action(state, box, box.sessions[packIndex]);
      }
    });
  }

  function primaryAction() {
    updatePack((state, box, session) => {
      if (!session) return beginPack(state, () => makeBox(set, catalog));
      if (session.summary) {
        const next = nextUnfinishedPack(box, set.packsPerBox);
        if (next !== -1) {
          box.selectedPack = next;
          return beginPack(state, () => makeBox(set, catalog));
        }
        const available = state.shelf.findIndex(entry => entry.opened < set.packsPerBox);
        if (available === -1) addBox(state);
        else state.selectedBox = available;
        return;
      }
      for (let offset = 1; offset <= session.seen.length; offset++) {
        const index = (session.current + offset) % session.seen.length;
        if (!session.seen[index]) {
          revealCard(state, index);
          return;
        }
      }
      summarizePack(state);
    });
  }

  function showError(error) {
    const banner = $('#loading-error');
    banner.textContent = '卡包暂时无法使用。' + error.message;
    banner.hidden = false;
  }

  function renderRules() {
    const note = element('p', '', set.rulesNote);
    const intro = element('p', '', '概率来自开箱汇总，作为本模拟器的估计值。镜面位在能量纹与对应的球纹或火箭队纹之间等概率抽取。');
    const list = element('ul');
    for (const tier of set.bonus) list.append(element('li', '', tier.name + ' · 约 ' + (tier.probability * 100) + '% / 盒'));
    const sources = element('p', 'rule-sources');
    for (const source of set.sources) {
      const link = element('a', '', source.title);
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      if (sources.childNodes.length) sources.append(' · ');
      sources.append(link);
    }
    $('#rules-content').replaceChildren(note, intro, list, sources);
  }

  function loadSet(selected) {
    set = selected;
    viewHasData = false;
    mainAction.disabled = true;
    $('#loading-error').hidden = true;
    try {
      const data = globalThis.CardexCatalogs[selected.id];
      if (!data?.length) throw new Error('未能读取卡表，请刷新重试。');
      catalog = data;
      cards = new Map(data.map(card => [card.number, card]));
      record = loadRecord(emptyRecord());
      previousMode = undefined;
      viewHasData = true;
      $('#set-code').textContent = set.id;
      $('#edition').textContent = set.edition + ' · ' + set.originalName;
      const title = $('#set-title');
      title.replaceChildren(set.name, element('em', '', set.suffix));
      renderRules();
      refreshView();
      render();
    } catch (error) {
      if (set === selected) showError(error);
    }
  }

  for (const candidate of sets) {
    const option = element('option', '', candidate.id + ' · ' + candidate.name + candidate.suffix);
    option.value = candidate.id;
    setSelect.append(option);
  }
  $('#set-select').hidden = sets.length < 2;
  setSelect.value = set.id;
  setSelect.addEventListener('change', () => {
    const selection = sets.find(candidate => candidate.id === setSelect.value);
    appURL.searchParams.set('set', selection.id);
    appURL.hash = location.hash;
    history.replaceState(null, '', appURL);
    loadSet(selection);
  });

  for (const finish of ['all', ...rarityList]) {
    const option = element('option', '', finish === 'all' ? '全部' : finish === 'mirror' ? '镜面闪' : finishLabel(finish));
    option.value = finish;
    $('#finish-filter').append(option);
  }
  $('#finish-filter').addEventListener('change', () => renderCollection());
  mainAction.addEventListener('click', primaryAction);
  quickAction.addEventListener('click', () => updatePack(summarizePack));
  peekAction.addEventListener('click', () => stageContent.querySelector('.deck-gesture')?.togglePeek());
  stage.addEventListener('click', event => {
    if (!event.target.closest('button, .deck-gesture')) stageContent.querySelector('.deck-gesture')?.closePeek();
  });
  boxSelect.addEventListener('change', () => {
    const index = Number(boxSelect.value);
    update(state => { if (state.shelf[index]) state.selectedBox = index; });
  });
  $('#add-box').addEventListener('click', () => update(addBox));
  window.addEventListener('resize', () => stageContent.querySelector('.deck-gesture')?.reposition());
  document.querySelector('[data-dialog="rules-dialog"]').addEventListener('click', () => $('#rules-dialog').showModal());
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.querySelector('.close-button').addEventListener('click', () => dialog.close());
  }
  window.addEventListener('hashchange', refreshView);
  window.addEventListener('storage', event => {
    if (viewHasData && event.key === storageKey(set.id)) {
      record = loadRecord(emptyRecord());
      previousMode = undefined;
      render();
    }
  });
  document.addEventListener('keydown', event => {
    if (!viewHasData || $('#opening').hidden || $('dialog[open]') || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape' && stageContent.querySelector('.deck-gesture')?.closePeek()) {
      event.preventDefault();
      return;
    }
    if (event.key === 'ArrowLeft' && (event.target === mainAction || event.target.closest('.deck-gesture') || !event.target.closest('button, a, select, input'))) {
      const deck = stageContent.querySelector('.deck-gesture');
      if (deck?.togglePeek()) {
        event.preventDefault();
        return;
      }
    }
    if (event.target.closest('button, a, select, input')) return;
    if (event.key === 'ArrowRight' || event.code === 'Space') {
      event.preventDefault();
      primaryAction();
    }
  });
  loadSet(set);
})();
