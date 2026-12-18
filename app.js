/* Curiosity Deck — daily seeded swipeable deck powered by Wikipedia REST, The Met & Open Trivia DB */
(function () {
  'use strict';

  var CACHE_KEY = 'curiosity-deck.cache.v1';
  var SAVED_KEY = 'curiosity-deck.saved.v1';
  var MET_SEEDS = [436535, 437853, 436121, 459080, 436528, 437133, 436965, 436532, 435809, 438817, 437984, 436105, 459055, 437329, 436838, 435882, 436524, 437430, 438011, 436173];

  var state = {
    index: 0,
    dateKey: '',
    cards: { wiki: null, art: null, trivia: null },
    saved: loadJson(SAVED_KEY, []),
    triviaAnswered: false
  };

  var stage = document.getElementById('deck-stage');
  var cardEls = Array.prototype.slice.call(document.querySelectorAll('.card'));
  var railEls = Array.prototype.slice.call(document.querySelectorAll('.rail__item'));
  var dotEls = Array.prototype.slice.call(document.querySelectorAll('.dot'));
  var netBanner = document.getElementById('net-banner');
  var netBannerText = document.getElementById('net-banner-text');
  var toastEl = document.getElementById('toast');
  var savedPanel = document.getElementById('saved-panel');
  var savedList = document.getElementById('saved-list');
  var savedCount = document.getElementById('saved-count');
  var savedToggle = document.getElementById('saved-toggle');
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function decodeEntities(str) {
    var ta = document.createElement('textarea');
    ta.innerHTML = str || '';
    return ta.value;
  }

  var toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }

  function setBanner(msg) {
    if (!netBanner) return;
    if (!msg) {
      netBanner.hidden = true;
      return;
    }
    netBannerText.textContent = msg;
    netBanner.hidden = false;
  }

  function todayInfo() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return {
      date: d,
      key: y + '-' + m + '-' + day,
      month: m,
      day: day,
      monthLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      weekday: d.toLocaleDateString(undefined, { weekday: 'long' })
    };
  }

  function renderDate(info) {
    document.getElementById('date-day').textContent = info.day;
    document.getElementById('date-month').textContent = info.monthLabel;
    document.getElementById('date-weekday').textContent = info.weekday;
  }

  function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 12000) : null;
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        if (res.status === 429) {
          var err = new Error('Rate limited (HTTP 429). Please retry in a moment.');
          err.status = 429;
          throw err;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
  }

  /* ---- Live API fetchers ---- */
  function fetchWiki(info, seed) {
    var url = 'https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/' + info.month + '/' + info.day;
    return fetchJson(url).then(function (data) {
      var list = (data && data.selected) || [];
      if (!list.length) throw new Error('No Wikipedia items');
      var pick = list[seed % list.length];
      var page = (pick.pages && pick.pages[0]) || {};
      return {
        id: 'wiki:' + info.key + ':' + (pick.year || ''),
        room: 'History',
        kicker: 'On this day · ' + (pick.year || info.key),
        title: page.normalizedtitle || page.title || 'Historical milestone',
        body: pick.text || page.extract || '',
        image: page.thumbnail && page.thumbnail.source ? page.thumbnail.source : '',
        url: (page.content_urls && page.content_urls.desktop && page.content_urls.desktop.page) || 'https://en.wikipedia.org/',
        foot: 'Wikipedia REST · On This Day'
      };
    }).catch(function () {
      return fetchJson('https://en.wikipedia.org/api/rest_v1/page/random/summary').then(function (p) {
        return {
          id: 'wiki:' + info.key + ':' + (p.pageid || 'rand'),
          room: 'History',
          kicker: 'Wikipedia highlight',
          title: p.title || 'Featured summary',
          body: p.extract || '',
          image: p.thumbnail && p.thumbnail.source ? p.thumbnail.source : '',
          url: (p.content_urls && p.content_urls.desktop && p.content_urls.desktop.page) || 'https://en.wikipedia.org/',
          foot: 'Wikipedia REST · Summary'
        };
      });
    });
  }

  function fetchArt(info, seed) {
    var objId = MET_SEEDS[seed % MET_SEEDS.length];
    return fetchJson('https://collectionapi.metmuseum.org/public/collection/v1/objects/' + objId).then(function (obj) {
      if (!obj || !obj.title) throw new Error('Empty Met object');
      return {
        id: 'art:' + info.key + ':' + obj.objectID,
        room: 'Gallery',
        kicker: (obj.department || 'The Met Collection') + (obj.objectDate ? ' · ' + obj.objectDate : ''),
        title: obj.title,
        artist: obj.artistDisplayName || 'Unknown artist',
        medium: obj.medium || '',
        culture: obj.culture || obj.country || '',
        image: obj.primaryImageSmall || obj.primaryImage || '',
        url: obj.objectURL || 'https://www.metmuseum.org/',
        foot: 'The Met · Object #' + obj.objectID
      };
    });
  }

  function fetchTrivia(info, seed) {
    return fetchJson('https://opentdb.com/api.php?amount=1&type=multiple').then(function (data) {
      var item = data && data.results && data.results[0];
      if (!item) throw new Error('No trivia returned');
      var correct = decodeEntities(item.correct_answer);
      var opts = (item.incorrect_answers || []).map(decodeEntities).concat([correct]);
      opts.sort(function (a, b) { return hashString(a + seed) - hashString(b + seed); });
      return {
        id: 'trivia:' + info.key + ':' + hashString(item.question),
        room: 'Parlour',
        kicker: decodeEntities(item.category || 'Trivia') + ' · ' + (item.difficulty || 'medium'),
        question: decodeEntities(item.question),
        options: opts,
        answer: correct,
        url: 'https://opentdb.com/',
        foot: 'Open Trivia DB'
      };
    });
  }

  /* ---- Renderers ---- */
  function renderWikiCard(card) {
    var host = document.querySelector('[data-content="wiki"]');
    var foot = document.querySelector('[data-foot="wiki"]');
    var link = document.querySelector('[data-source="wiki"]');
    if (!card) return;
    host.innerHTML =
      '<p class="card__kicker">' + esc(card.kicker) + '</p>' +
      '<h2 class="card__title">' + esc(card.title) + '</h2>' +
      (card.image ? '<img class="card__thumb" src="' + esc(card.image) + '" alt="' + esc(card.title) + '" loading="lazy">' : '') +
      '<p class="card__body">' + esc(card.body) + '</p>';
    foot.textContent = card.foot;
    link.href = card.url;
    syncSaveButton('wiki');
  }

  function renderArtCard(card) {
    var host = document.querySelector('[data-content="art"]');
    var foot = document.querySelector('[data-foot="art"]');
    var link = document.querySelector('[data-source="art"]');
    if (!card) return;
    host.innerHTML =
      '<p class="card__kicker">' + esc(card.kicker) + '</p>' +
      (card.image ? '<div class="card__art-frame"><img src="' + esc(card.image) + '" alt="' + esc(card.title) + '" loading="lazy"></div>' : '') +
      '<h2 class="card__title">' + esc(card.title) + '</h2>' +
      '<div class="card__meta-row">' +
        '<span class="card__pill">' + esc(card.artist) + '</span>' +
        (card.medium ? '<span class="card__pill">' + esc(card.medium) + '</span>' : '') +
        (card.culture ? '<span class="card__pill">' + esc(card.culture) + '</span>' : '') +
      '</div>';
    foot.textContent = card.foot;
    link.href = card.url;
    syncSaveButton('art');
  }

  function renderTriviaCard(card) {
    var host = document.querySelector('[data-content="trivia"]');
    var foot = document.querySelector('[data-foot="trivia"]');
    var link = document.querySelector('[data-source="trivia"]');
    if (!card) return;
    state.triviaAnswered = false;
    var buttons = card.options.map(function (opt, i) {
      return '<button class="trivia-opt" type="button" data-opt="' + i + '">' + esc(opt) + '</button>';
    }).join('');
    host.innerHTML =
      '<p class="card__kicker">' + esc(card.kicker) + '</p>' +
      '<h2 class="card__title">' + esc(card.question) + '</h2>' +
      '<div class="trivia-options">' + buttons + '</div>' +
      '<p class="trivia-feedback" id="trivia-feedback" aria-live="polite"></p>';
    foot.textContent = card.foot;
    link.href = card.url;
    Array.prototype.slice.call(host.querySelectorAll('.trivia-opt')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (state.triviaAnswered) return;
        state.triviaAnswered = true;
        var chosen = card.options[Number(btn.dataset.opt)];
        var fb = document.getElementById('trivia-feedback');
        Array.prototype.slice.call(host.querySelectorAll('.trivia-opt')).forEach(function (b) {
          b.disabled = true;
          var val = card.options[Number(b.dataset.opt)];
          if (val === card.answer) b.classList.add('is-correct');
          else if (b === btn) b.classList.add('is-wrong');
        });
        fb.textContent = chosen === card.answer ? 'Correct — well played.' : 'Answer: ' + card.answer;
      });
    });
    syncSaveButton('trivia');
  }

  function renderError(slot, err, retryFn) {
    var host = document.querySelector('[data-content="' + slot + '"]');
    var foot = document.querySelector('[data-foot="' + slot + '"]');
    host.innerHTML =
      '<div class="card__error">' +
        '<p class="card__kicker">Temporarily unavailable</p>' +
        '<p class="card__body">' + esc(err && err.message ? err.message : 'Could not load this card.') + '</p>' +
        '<button class="chip-btn" type="button" data-retry="' + slot + '">Retry</button>' +
      '</div>';
    foot.textContent = 'Error loading live card';
    var btn = host.querySelector('[data-retry]');
    if (btn) btn.addEventListener('click', retryFn);
  }

  /* ---- Deck layout & GSAP transitions ---- */
  function layoutDeck(animate) {
    var hasGsap = typeof window.gsap !== 'undefined' && animate && !reducedMotion;
    cardEls.forEach(function (el, idx) {
      var rel = (idx - state.index + cardEls.length) % cardEls.length;
      var props = {
        x: rel * 26,
        y: rel * 14,
        scale: 1 - rel * 0.045,
        rotation: rel === 0 ? 0 : (rel === 1 ? 1.8 : -1.5),
        opacity: rel === 0 ? 1 : (rel === 1 ? 0.72 : 0.42),
        zIndex: cardEls.length - rel
      };
      el.setAttribute('aria-hidden', rel === 0 ? 'false' : 'true');
      if (hasGsap) {
        window.gsap.to(el, Object.assign({ duration: 0.46, ease: 'power3.out', overwrite: 'auto' }, props));
      } else {
        el.style.zIndex = String(props.zIndex);
        el.style.opacity = String(props.opacity);
        el.style.transform = 'translate3d(' + props.x + 'px,' + props.y + 'px,0) scale(' + props.scale + ') rotate(' + props.rotation + 'deg)';
      }
    });
    railEls.forEach(function (el, i) { el.classList.toggle('is-active', i === state.index); });
    dotEls.forEach(function (el, i) {
      el.classList.toggle('is-active', i === state.index);
      if (i === state.index) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    });
    updateHash();
  }

  function goTo(idx) {
    state.index = ((idx % cardEls.length) + cardEls.length) % cardEls.length;
    layoutDeck(true);
  }

  function updateHash() {
    var key = ['wiki', 'art', 'trivia'][state.index] || 'wiki';
    try {
      history.replaceState(null, '', '#' + state.dateKey + ':' + key);
    } catch (_) {}
  }

  function applyHash() {
    var h = (window.location.hash || '').replace(/^#/, '');
    if (!h) return;
    var parts = h.split(':');
    var slot = parts[parts.length - 1];
    var idx = ['wiki', 'art', 'trivia'].indexOf(slot);
    if (idx >= 0) state.index = idx;
  }

  /* ---- Favourites ---- */
  function isSaved(id) {
    return state.saved.some(function (x) { return x.id === id; });
  }

  function syncSaveButton(slot) {
    var card = state.cards[slot];
    var btn = document.querySelector('[data-save="' + slot + '"]');
    if (!btn || !card) return;
    btn.setAttribute('aria-pressed', isSaved(card.id) ? 'true' : 'false');
  }

  function renderSavedList() {
    savedCount.textContent = String(state.saved.length);
    if (!state.saved.length) {
      savedList.innerHTML = '<li class="saved-empty">Tap the heart on any card to keep it in your cabinet.</li>';
      return;
    }
    savedList.innerHTML = state.saved.map(function (item) {
      return '<li class="saved-item">' +
        '<div class="saved-item__top"><span>' + esc(item.room) + '</span>' +
        '<button class="saved-item__remove" type="button" data-remove="' + esc(item.id) + '">Remove</button></div>' +
        '<p class="saved-item__title">' + esc(item.title) + '</p>' +
        '<p class="saved-item__meta">' + esc(item.kicker) + '</p>' +
      '</li>';
    }).join('');
    Array.prototype.slice.call(savedList.querySelectorAll('[data-remove]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.dataset.remove;
        state.saved = state.saved.filter(function (x) { return x.id !== id; });
        saveJson(SAVED_KEY, state.saved);
        renderSavedList();
        ['wiki', 'art', 'trivia'].forEach(syncSaveButton);
      });
    });
  }

  function toggleSave(slot) {
    var card = state.cards[slot];
    if (!card) return;
    if (isSaved(card.id)) {
      state.saved = state.saved.filter(function (x) { return x.id !== card.id; });
      showToast('Removed from cabinet');
    } else {
      state.saved.unshift({ id: card.id, room: card.room, title: card.title || card.question, kicker: card.kicker, url: card.url });
      showToast('Saved to cabinet');
    }
    saveJson(SAVED_KEY, state.saved);
    renderSavedList();
    syncSaveButton(slot);
  }

  /* ---- Ambient Canvas backdrop ---- */
  function initBackdrop() {
    var canvas = document.getElementById('backdrop');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    function draw() {
      var w = canvas.width = window.innerWidth;
      var h = canvas.height = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      var g1 = ctx.createRadialGradient(w * 0.82, h * 0.14, 20, w * 0.82, h * 0.14, w * 0.55);
      g1.addColorStop(0, 'rgba(223, 177, 102, 0.11)');
      g1.addColorStop(1, 'rgba(18, 16, 14, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);
      var g2 = ctx.createRadialGradient(w * 0.14, h * 0.86, 20, w * 0.14, h * 0.86, w * 0.5);
      g2.addColorStop(0, 'rgba(139, 184, 153, 0.08)');
      g2.addColorStop(1, 'rgba(18, 16, 14, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    }
    draw();
    window.addEventListener('resize', draw);
  }

  /* ---- Drag / swipe & controls ---- */
  function initInteractions() {
    document.getElementById('prev-btn').addEventListener('click', function () { goTo(state.index - 1); });
    document.getElementById('next-btn').addEventListener('click', function () { goTo(state.index + 1); });
    railEls.forEach(function (el) { el.addEventListener('click', function () { goTo(Number(el.dataset.goto)); }); });
    dotEls.forEach(function (el) { el.addEventListener('click', function () { goTo(Number(el.dataset.goto)); }); });
    cardEls.forEach(function (el, idx) {
      el.addEventListener('click', function () {
        if (idx !== state.index) goTo(idx);
      });
    });

    document.querySelectorAll('[data-save]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        toggleSave(btn.dataset.save);
      });
    });

    savedToggle.addEventListener('click', function () {
      var open = savedPanel.hidden;
      savedPanel.hidden = !open;
      savedToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.getElementById('saved-close').addEventListener('click', function () {
      savedPanel.hidden = true;
      savedToggle.setAttribute('aria-expanded', 'false');
    });

    document.getElementById('share-btn').addEventListener('click', function () {
      var url = window.location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { showToast('Share link copied'); }).catch(function () { showToast(url); });
      } else {
        showToast('Link updated in address bar');
      }
    });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') goTo(state.index + 1);
      else if (e.key === 'ArrowLeft') goTo(state.index - 1);
      else if (e.key === 'Escape' && !savedPanel.hidden) {
        savedPanel.hidden = true;
        savedToggle.setAttribute('aria-expanded', 'false');
      }
    });

    var startX = 0;
    var dragging = false;
    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button, a')) return;
      startX = e.clientX;
      dragging = true;
    });
    stage.addEventListener('pointerup', function (e) {
      if (!dragging) return;
      dragging = false;
      var dx = e.clientX - startX;
      if (dx < -45) goTo(state.index + 1);
      else if (dx > 45) goTo(state.index - 1);
    });
  }

  /* ---- Load today's deck ---- */
  function loadDeck() {
    var info = todayInfo();
    state.dateKey = info.key;
    renderDate(info);
    applyHash();
    layoutDeck(false);

    var seed = hashString('curiosity-deck:' + info.key);
    var cached = loadJson(CACHE_KEY, null);
    if (cached && cached.dateKey === info.key && cached.cards) {
      state.cards = cached.cards;
      if (state.cards.wiki) renderWikiCard(state.cards.wiki);
      if (state.cards.art) renderArtCard(state.cards.art);
      if (state.cards.trivia) renderTriviaCard(state.cards.trivia);
    }

    function persist() {
      saveJson(CACHE_KEY, { dateKey: info.key, cards: state.cards });
    }

    function loadSlot(slot, fn, renderFn) {
      return fn(info, seed).then(function (card) {
        state.cards[slot] = card;
        renderFn(card);
        persist();
      }).catch(function (err) {
        if (cached && cached.cards && cached.cards[slot]) {
          state.cards[slot] = cached.cards[slot];
          renderFn(state.cards[slot]);
          setBanner('Showing cached cards while a live source is unreachable.');
        } else {
          renderError(slot, err, function () { loadSlot(slot, fn, renderFn); });
        }
      });
    }

    if (!navigator.onLine) {
      setBanner('You are offline. Showing the last cards saved on this device.');
    }
    window.addEventListener('offline', function () { setBanner('You are offline. Showing cached cards.'); });
    window.addEventListener('online', function () { setBanner(''); });

    if (!state.cards.wiki) loadSlot('wiki', fetchWiki, renderWikiCard);
    if (!state.cards.art) loadSlot('art', fetchArt, renderArtCard);
    if (!state.cards.trivia) loadSlot('trivia', fetchTrivia, renderTriviaCard);
  }

  initBackdrop();
  initInteractions();
  renderSavedList();
  loadDeck();
})();
