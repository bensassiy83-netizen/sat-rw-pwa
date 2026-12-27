/* ============================================================
   SAT R&W Practice — Bluebook-Inspired PWA Logic
   ============================================================ */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    CUSTOM_BANK: 'satrw_custom_bank_v1',
    PROGRESS: 'satrw_progress_v1',
    HIGHLIGHTS: 'satrw_highlights_v1',
    NOTES: 'satrw_notes_v1',
    ELIMINATIONS: 'satrw_eliminations_v1',
    SETTINGS: 'satrw_settings_v1',
    STATS: 'satrw_stats_v1'
  };

  const HIGHLIGHT_META = {
    yellow: { label: 'Yellow · Main Idea / Claim' },
    green:  { label: 'Green · Evidence / Support' },
    blue:   { label: 'Blue · Contrast / Transition' },
    purple: { label: 'Purple · Tone / Rhetorical Shift' },
    pink:   { label: 'Pink · Key Term / Context Clue' },
    eraser: { label: 'Eraser · Tap any highlight to remove' }
  };

  const DEFAULT_SETTINGS = {
    timerMode: 'stopwatch',   // stopwatch | session_stopwatch | question_countdown | session_countdown | off
    timerHidden: false,
    textSize: 'md',           // sm | md | lg
    hlScope: 'word'           // word | sentence
  };

  const DEFAULT_STATS = {
    currentStreak: 0,
    bestStreak: 0,
    totalCorrect: 0,
    totalIncorrect: 0
  };

  // Fallback only used if running directly via file:// where fetch is blocked
  const FALLBACK_SAMPLE_QUESTIONS = [];

  // ==================== Application State ====================
  const state = {
    allQuestions: [],
    filteredQuestions: [],
    activeView: 'practice',       // practice | mistakes | stats
    reviewMode: false,            // true when drilling Mistakes inside Practice view
    activeSkill: 'All',
    activeDifficulty: 'All',
    currentIndex: 0,
    selectedTool: 'yellow',
    hlScope: 'word',
    timerSeconds: 0,
    timerPaused: false,
    timerInterval: null,
    toastTimeout: null,
    // Persisted maps
    progress: {},      // { [qId]: { selected, checked, isCorrect, lastWrong, updatedAt } }
    mistakes: new Set(),
    highlights: {},    // { [qId]: { [tokenIndex]: color } }
    notes: {},         // { [qId]: string }
    eliminations: {},  // { [qId]: ['A', 'C'] }
    settings: { ...DEFAULT_SETTINGS },
    stats: { ...DEFAULT_STATS }
  };

  // ==================== DOM References ====================
  const $ = (id) => document.getElementById(id);

  const els = {
    sessionSubtitle: $('session-subtitle'),
    timerBtn: $('timer-btn'),
    timerDisplay: $('timer-display'),
    timerHideBtn: $('timer-hide-btn'),
    openNavBtn: $('open-navigator-btn'),
    openSettingsBtn: $('open-settings-btn'),

    views: {
      practice: $('view-practice'),
      mistakes: $('view-mistakes'),
      stats: $('view-stats')
    },
    navTabs: Array.from(document.querySelectorAll('.nav-tab')),
    mistakesBadge: $('mistakes-badge'),

    reviewBanner: $('review-banner'),
    reviewBannerText: $('review-banner-text'),
    exitReviewBtn: $('exit-review-btn'),

    filterStrip: $('filter-strip'),
    skillChips: $('skill-filter-chips'),
    difficultyFilter: $('difficulty-filter'),

    practiceEmpty: $('practice-empty'),
    emptyTitle: $('empty-title'),
    emptyDesc: $('empty-desc'),
    emptyResetBtn: $('empty-reset-btn'),
    practiceSplit: $('practice-split'),

    qNumberBadge: $('q-number-badge'),
    qSkill: $('q-skill'),
    qDifficulty: $('q-difficulty'),
    qIdLabel: $('q-id-label'),

    swatches: Array.from(document.querySelectorAll('.swatch')),
    eraserBtn: $('eraser-tool-btn'),
    hlScopeBtn: $('hl-scope-btn'),
    hlScopeLabel: $('hl-scope-label'),
    toggleNoteBtn: $('toggle-note-btn'),
    clearHlBtn: $('clear-hl-btn'),
    hlLegend: $('hl-legend'),
    hlLegendText: $('hl-legend-text'),

    passageBody: $('passage-body'),
    noteDrawer: $('note-drawer'),
    noteInput: $('question-note-input'),
    noteSavedHint: $('note-saved-hint'),

    questionPrompt: $('question-prompt'),
    optionsList: $('options-list'),
    prevBtn: $('prev-btn'),
    checkBtn: $('check-btn'),
    nextBtn: $('next-btn'),
    rationaleCard: $('rationale-card'),
    rationaleStatus: $('rationale-status'),
    rationaleBody: $('rationale-body'),
    retryQuestionBtn: $('retry-question-btn'),

    mistakesList: $('mistakes-list'),
    mistakesEmpty: $('mistakes-empty'),
    practiceMistakesBtn: $('practice-mistakes-btn'),
    goPracticeBtn: $('go-practice-btn'),

    statAccuracy: $('stat-accuracy'),
    statAnswered: $('stat-answered'),
    statMistakes: $('stat-mistakes'),
    statStreak: $('stat-streak'),
    skillBreakdown: $('skill-breakdown'),
    difficultyBreakdown: $('difficulty-breakdown'),

    navModal: $('navigator-modal'),
    closeNavBtn: $('close-navigator-btn'),
    navJumpInput: $('nav-jump-input'),
    navJumpBtn: $('nav-jump-btn'),
    navPages: $('nav-pages'),
    navGrid: $('navigator-grid'),

    settingsModal: $('settings-modal'),
    closeSettingsBtn: $('close-settings-btn'),
    bankCountPill: $('bank-count-pill'),
    jsonFileInput: $('json-file-input'),
    exportJsonBtn: $('export-json-btn'),
    jsonPasteInput: $('json-paste-input'),
    importPasteBtn: $('import-paste-btn'),
    importFeedback: $('import-feedback'),
    timerModeSelect: $('timer-mode-select'),
    textSizeSelect: $('text-size-select'),
    defaultHlScopeSelect: $('default-hl-scope-select'),
    restoreDefaultBtn: $('restore-default-btn'),
    resetProgressBtn: $('reset-progress-btn'),

    toast: $('toast')
  };

  // ==================== Storage Helpers ====================
  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.warn('LocalStorage write failed:', err);
    }
  }

  function loadPersistedState() {
    state.progress = readJSON(STORAGE_KEYS.PROGRESS, {});
    state.highlights = readJSON(STORAGE_KEYS.HIGHLIGHTS, {});
    state.notes = readJSON(STORAGE_KEYS.NOTES, {});
    state.eliminations = readJSON(STORAGE_KEYS.ELIMINATIONS, {});
    state.settings = { ...DEFAULT_SETTINGS, ...readJSON(STORAGE_KEYS.SETTINGS, {}) };
    state.stats = { ...DEFAULT_STATS, ...readJSON(STORAGE_KEYS.STATS, {}) };
    state.hlScope = state.settings.hlScope || 'word';

    // Recompute mistakes set from progress
    state.mistakes = new Set();
    Object.entries(state.progress).forEach(([qId, entry]) => {
      if (entry && entry.inMistakes) {
        state.mistakes.add(qId);
      }
    });
  }

  function persistProgress() {
    writeJSON(STORAGE_KEYS.PROGRESS, state.progress);
    writeJSON(STORAGE_KEYS.STATS, state.stats);
  }

  // ==================== Question Normalization & Loading ====================
  function normalizeQuestion(raw, idx = 0) {
    if (!raw || typeof raw !== 'object') return null;

    const passage = String(raw.passage ?? raw.stimulus ?? raw.text ?? '').trim();
    const question = String(raw.question ?? raw.stem ?? raw.prompt ?? '').trim();
    if (!passage && !question) return null;

    const id = String(raw.id ?? raw.questionId ?? `Q-${idx + 1}`).trim();
    const domain = String(raw.domain ?? raw.category ?? 'Craft and Structure').trim();
    const skill = String(raw.skill ?? raw.subskill ?? raw.topic ?? 'Words in Context').trim();

    let diffRaw = String(raw.difficulty ?? raw.level ?? 'Medium').trim().toLowerCase();
    const difficulty = diffRaw.startsWith('e')
      ? 'Easy'
      : diffRaw.startsWith('h')
      ? 'Hard'
      : 'Medium';

    // Options can be { A, B, C, D } or an array
    let options = {};
    if (Array.isArray(raw.options)) {
      ['A', 'B', 'C', 'D'].forEach((letter, i) => {
        const val = raw.options[i];
        if (val !== undefined) {
          options[letter] = typeof val === 'object' ? String(val.text ?? val.content ?? val.value ?? '') : String(val);
        }
      });
    } else if (raw.options && typeof raw.options === 'object') {
      ['A', 'B', 'C', 'D'].forEach((letter) => {
        const val = raw.options[letter] ?? raw.options[letter.toLowerCase()];
        if (val !== undefined) options[letter] = String(val);
      });
    } else if (raw.choices && typeof raw.choices === 'object') {
      ['A', 'B', 'C', 'D'].forEach((letter, i) => {
        const val = Array.isArray(raw.choices) ? raw.choices[i] : raw.choices[letter];
        if (val !== undefined) options[letter] = String(val);
      });
    }

    if (Object.keys(options).length < 2) return null;

    const ansRaw = String(raw.correct_answer ?? raw.correctAnswer ?? raw.answer ?? 'A').trim().toUpperCase();
    const correct_answer = ['A', 'B', 'C', 'D'].includes(ansRaw[0]) ? ansRaw[0] : 'A';
    const rationale = String(raw.rationale ?? raw.explanation ?? 'No rationale provided for this question.').trim();

    return { id, domain, skill, difficulty, passage, question, options, correct_answer, rationale };
  }

  function extractQuestionArray(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.questions)) return parsed.questions;
      if (Array.isArray(parsed.data)) return parsed.data;
      if (Array.isArray(parsed.items)) return parsed.items;
    }
    return null;
  }

  async function loadInitialQuestions() {
    const customBank = readJSON(STORAGE_KEYS.CUSTOM_BANK, null);
    if (Array.isArray(customBank) && customBank.length > 0) {
      state.allQuestions = customBank.map(normalizeQuestion).filter(Boolean);
      return;
    }

    try {
      const res = await fetch('./questions.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const arr = extractQuestionArray(data) || [];
      state.allQuestions = arr.map(normalizeQuestion).filter(Boolean);
    } catch (err) {
      console.warn('Could not fetch ./questions.json:', err);
      state.allQuestions = FALLBACK_SAMPLE_QUESTIONS;
      showToast('Could not load questions.json — use Settings to import.');
    }
  }

  // ==================== Toast Helper ====================
  function showToast(message, duration = 2400) {
    clearTimeout(state.toastTimeout);
    els.toast.textContent = message;
    els.toast.classList.remove('hidden');
    state.toastTimeout = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, duration);
  }

  // ==================== Filtering ====================
  function getUniqueSkills() {
    const set = new Set(state.allQuestions.map((q) => q.skill));
    return ['All', ...Array.from(set)];
  }

  function renderSkillChips() {
    const skills = getUniqueSkills();
    if (!skills.includes(state.activeSkill)) {
      state.activeSkill = 'All';
    }
    els.skillChips.innerHTML = '';
    skills.forEach((skill) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (state.activeSkill === skill ? ' active' : '');
      btn.textContent = skill;
      btn.addEventListener('click', () => {
        state.activeSkill = skill;
        state.currentIndex = 0;
        applyFiltersAndRender();
      });
      els.skillChips.appendChild(btn);
    });
  }

  function applyFilters() {
    let base = state.reviewMode
      ? state.allQuestions.filter((q) => state.mistakes.has(q.id))
      : state.allQuestions;

    if (!state.reviewMode) {
      if (state.activeSkill !== 'All') {
        base = base.filter((q) => q.skill === state.activeSkill);
      }
      if (state.activeDifficulty !== 'All') {
        base = base.filter((q) => q.difficulty === state.activeDifficulty);
      }
    }

    state.filteredQuestions = base;
    if (state.currentIndex >= base.length) {
      state.currentIndex = Math.max(0, base.length - 1);
    }
  }

  function getCurrentQuestion() {
    return state.filteredQuestions[state.currentIndex] || null;
  }

  // ==================== Passage Tokenization & Highlighter ====================
  function renderPassageWithTokens(question) {
    const body = els.passageBody;
    body.className = `passage-body size-${state.settings.textSize}`;
    body.innerHTML = '';

    const savedHighlights = state.highlights[question.id] || {};
    const paragraphs = question.passage.split(/\n\s*\n/);
    let tokenIndex = 0;
    let sentenceIndex = 0;

    paragraphs.forEach((rawPara) => {
      const lines = rawPara.split('\n');
      lines.forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) return;

        // Detect "Text 1" / "Text 2" headers in Cross-Text Connections
        if (/^Text\s+\d+$/i.test(trimmed)) {
          const label = document.createElement('p');
          label.className = 'passage-para text-label';
          label.textContent = trimmed;
          body.appendChild(label);
          return;
        }

        const p = document.createElement('p');
        p.className = 'passage-para';

        // Split into alternating words and whitespace
        const parts = trimmed.split(/(\s+)/);
        parts.forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            p.appendChild(document.createTextNode(part));
            return;
          }

          const span = document.createElement('span');
          span.className = 'token';
          span.textContent = part;
          span.dataset.tokenIdx = String(tokenIndex);
          span.dataset.sentenceIdx = String(sentenceIndex);

          const hlColor = savedHighlights[tokenIndex];
          if (hlColor) {
            span.classList.add(`hl-${hlColor}`);
          }

          p.appendChild(span);
          tokenIndex++;

          // Increment sentence counter on terminal punctuation (avoiding common abbreviations)
          if (/[.!?]["'”’)]*$/.test(part) && !/^(Mr|Mrs|Ms|Dr|Prof|St|e\.g|i\.e|vs)\.$/i.test(part)) {
            sentenceIndex++;
          }
        });

        body.appendChild(p);
      });
    });
  }

  function applyHighlightToIndices(qId, indices, tool) {
    if (!state.highlights[qId]) state.highlights[qId] = {};
    const map = state.highlights[qId];

    if (tool === 'eraser') {
      indices.forEach((idx) => delete map[idx]);
    } else {
      // If all targeted tokens already have this exact color, toggle them off
      const allSame = indices.length > 0 && indices.every((idx) => map[idx] === tool);
      indices.forEach((idx) => {
        if (allSame) {
          delete map[idx];
        } else {
          map[idx] = tool;
        }
      });
    }

    if (Object.keys(map).length === 0) {
      delete state.highlights[qId];
    }
    writeJSON(STORAGE_KEYS.HIGHLIGHTS, state.highlights);

    // Update DOM classes cleanly without re-creating nodes
    indices.forEach((idx) => {
      const el = els.passageBody.querySelector(`.token[data-token-idx="${idx}"]`);
      if (!el) return;
      el.classList.remove('hl-yellow', 'hl-green', 'hl-blue', 'hl-purple', 'hl-pink');
      const color = state.highlights[qId]?.[idx];
      if (color) el.classList.add(`hl-${color}`);
    });
  }

  function handlePassageTap(e) {
    const q = getCurrentQuestion();
    if (!q) return;

    // Ignore tap if user made a multi-word text drag selection
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 0 && !sel.isCollapsed) {
      return;
    }

    const tokenEl = e.target.closest('.token');
    if (!tokenEl) return;

    if (state.hlScope === 'sentence') {
      const sIdx = tokenEl.dataset.sentenceIdx;
      const sentenceTokens = Array.from(
        els.passageBody.querySelectorAll(`.token[data-sentence-idx="${sIdx}"]`)
      ).map((el) => el.dataset.tokenIdx);
      applyHighlightToIndices(q.id, sentenceTokens, state.selectedTool);
    } else {
      applyHighlightToIndices(q.id, [tokenEl.dataset.tokenIdx], state.selectedTool);
    }
  }

  function handlePassageSelectionHighlight() {
    const q = getCurrentQuestion();
    if (!q) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!els.passageBody.contains(range.commonAncestorContainer)) return;

    const tokens = Array.from(els.passageBody.querySelectorAll('.token'));
    const hitIndices = [];
    tokens.forEach((el) => {
      if (range.intersectsNode(el)) {
        hitIndices.push(el.dataset.tokenIdx);
      }
    });

    if (hitIndices.length > 0) {
      applyHighlightToIndices(q.id, hitIndices, state.selectedTool);
      sel.removeAllRanges();
    }
  }

  function updateHighlighterToolbarUI() {
    els.swatches.forEach((sw) => {
      sw.classList.toggle('active', sw.dataset.color === state.selectedTool);
    });
    els.eraserBtn.classList.toggle('active', state.selectedTool === 'eraser');
    els.hlScopeLabel.textContent = state.hlScope === 'sentence' ? 'Sentence' : 'Word';

    const meta = HIGHLIGHT_META[state.selectedTool];
    const dot = els.hlLegend.querySelector('.hl-legend-dot');
    dot.className = `hl-legend-dot ${state.selectedTool}`;
    const actionHint = state.selectedTool === 'eraser'
      ? ''
      : ` — Tap ${state.hlScope === 'sentence' ? 'sentences' : 'words'} or drag`;
    els.hlLegendText.textContent = meta.label + actionHint;
  }

  // ==================== Practice Question Rendering ====================
  function renderCurrentQuestion() {
    const q = getCurrentQuestion();

    els.reviewBanner.classList.toggle('hidden', !state.reviewMode);
    els.filterStrip.classList.toggle('hidden', state.reviewMode);

    if (state.reviewMode) {
      els.reviewBannerText.textContent = `Reviewing Mistakes (${state.filteredQuestions.length} left)`;
    }

    if (!q) {
      els.practiceSplit.classList.add('hidden');
      els.practiceEmpty.classList.remove('hidden');
      if (state.reviewMode) {
        els.emptyTitle.textContent = 'All mistakes cleared!';
        els.emptyDesc.textContent = 'Nice work — you have no missed questions left to review.';
        els.emptyResetBtn.textContent = 'Back to Practice';
      } else {
        els.emptyTitle.textContent = 'No matching questions';
        els.emptyDesc.textContent = 'Try adjusting your skill or difficulty filters, or import a question bank in Settings.';
        els.emptyResetBtn.textContent = 'Reset Filters';
      }
      els.sessionSubtitle.textContent = '0 questions';
      return;
    }

    els.practiceEmpty.classList.add('hidden');
    els.practiceSplit.classList.remove('hidden');

    const total = state.filteredQuestions.length;
    els.sessionSubtitle.textContent = state.reviewMode
      ? `Mistake Review · ${state.currentIndex + 1} of ${total}`
      : `Question ${state.currentIndex + 1} of ${total}`;

    els.qNumberBadge.textContent = String(state.currentIndex + 1);
    els.qSkill.textContent = q.skill;
    els.qDifficulty.textContent = q.difficulty;
    els.qDifficulty.className = `diff-badge ${q.difficulty.toLowerCase()}`;
    els.qIdLabel.textContent = q.id;

    // Passage & highlights
    renderPassageWithTokens(q);
    updateHighlighterToolbarUI();

    // Note state
    const existingNote = state.notes[q.id] || '';
    els.noteInput.value = existingNote;
    els.toggleNoteBtn.classList.toggle('has-note', existingNote.trim().length > 0);
    els.noteSavedHint.textContent = existingNote.trim() ? 'Saved locally' : 'Auto-saves as you type';

    // Question prompt
    els.questionPrompt.textContent = q.question;

    // Progress & eliminations
    const pEntry = state.progress[q.id] || { selected: null, checked: false, isCorrect: false };
    const elimList = new Set(state.eliminations[q.id] || []);

    els.optionsList.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach((letter) => {
      if (q.options[letter] === undefined) return;

      const row = document.createElement('div');
      row.className = 'option-row' + (elimList.has(letter) ? ' eliminated' : '');

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'option-card';
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', String(pEntry.selected === letter));

      if (!pEntry.checked && pEntry.selected === letter) {
        card.classList.add('selected');
      }
      if (pEntry.checked) {
        if (letter === q.correct_answer) {
          card.classList.add('correct');
        } else if (pEntry.selected === letter) {
          card.classList.add('incorrect');
        }
      }

      const letterEl = document.createElement('span');
      letterEl.className = 'option-letter';
      letterEl.textContent = letter;

      const textEl = document.createElement('span');
      textEl.className = 'option-text';
      textEl.textContent = q.options[letter];

      card.appendChild(letterEl);
      card.appendChild(textEl);

      card.addEventListener('click', () => {
        if (pEntry.checked) return;
        selectOption(q.id, letter);
      });

      const elimBtn = document.createElement('button');
      elimBtn.type = 'button';
      elimBtn.className = 'elim-btn';
      elimBtn.title = elimList.has(letter) ? `Restore choice ${letter}` : `Cross out choice ${letter}`;
      elimBtn.setAttribute('aria-label', elimList.has(letter) ? `Restore choice ${letter}` : `Eliminate choice ${letter}`);
      elimBtn.innerHTML = `<span class="elim-letter">${letter}</span>`;
      elimBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleEliminate(q.id, letter);
      });

      row.appendChild(card);
      row.appendChild(elimBtn);
      els.optionsList.appendChild(row);
    });

    // Action Bar buttons
    els.prevBtn.disabled = state.currentIndex === 0;
    els.nextBtn.disabled = state.currentIndex >= total - 1;

    if (pEntry.checked) {
      els.checkBtn.textContent = state.currentIndex < total - 1 ? 'Next Question' : 'All Done';
      els.checkBtn.disabled = false;
    } else {
      els.checkBtn.textContent = 'Check Answer';
      els.checkBtn.disabled = !pEntry.selected;
    }

    // Rationale Panel
    if (pEntry.checked) {
      els.rationaleCard.classList.remove('hidden', 'is-correct', 'is-incorrect');
      els.rationaleCard.classList.add(pEntry.isCorrect ? 'is-correct' : 'is-incorrect');
      els.rationaleStatus.textContent = pEntry.isCorrect
        ? `✓ Correct — Choice ${q.correct_answer}`
        : `✕ Incorrect — Answer is Choice ${q.correct_answer}`;
      els.rationaleBody.textContent = q.rationale;
    } else {
      els.rationaleCard.classList.add('hidden');
    }

    updateMistakesBadge();
    els.bankCountPill.textContent = `${state.allQuestions.length} question${state.allQuestions.length === 1 ? '' : 's'} loaded`;
  }

  function applyFiltersAndRender() {
    applyFilters();
    renderSkillChips();
    renderCurrentQuestion();
    if (state.activeView === 'mistakes') renderMistakesView();
    if (state.activeView === 'stats') renderStatsView();
  }

  // ==================== Answering & Elimination ====================
  function selectOption(qId, letter) {
    const prev = state.progress[qId] || {};
    if (prev.checked) return;

    // If user selects an eliminated option, un-eliminate it automatically
    if (state.eliminations[qId]?.includes(letter)) {
      state.eliminations[qId] = state.eliminations[qId].filter((l) => l !== letter);
      writeJSON(STORAGE_KEYS.ELIMINATIONS, state.eliminations);
    }

    state.progress[qId] = {
      ...prev,
      selected: letter,
      checked: false
    };
    persistProgress();
    renderCurrentQuestion();
  }

  function toggleEliminate(qId, letter) {
    const current = new Set(state.eliminations[qId] || []);
    if (current.has(letter)) {
      current.delete(letter);
    } else {
      current.add(letter);
      // Clear selection if user eliminates the selected option before checking
      const pEntry = state.progress[qId];
      if (pEntry && !pEntry.checked && pEntry.selected === letter) {
        pEntry.selected = null;
        persistProgress();
      }
    }
    state.eliminations[qId] = Array.from(current);
    writeJSON(STORAGE_KEYS.ELIMINATIONS, state.eliminations);
    renderCurrentQuestion();
  }

  function handleCheckOrNext() {
    const q = getCurrentQuestion();
    if (!q) return;

    const pEntry = state.progress[q.id];
    if (pEntry && pEntry.checked) {
      if (state.currentIndex < state.filteredQuestions.length - 1) {
        goToQuestion(state.currentIndex + 1);
      } else {
        switchView('stats');
      }
      return;
    }

    if (!pEntry || !pEntry.selected) {
      showToast('Select an answer choice first.');
      return;
    }

    const isCorrect = pEntry.selected === q.correct_answer;

    if (isCorrect) {
      state.stats.totalCorrect++;
      state.stats.currentStreak++;
      if (state.stats.currentStreak > state.stats.bestStreak) {
        state.stats.bestStreak = state.stats.currentStreak;
      }
      // If it was in mistakes, clear it!
      if (state.mistakes.has(q.id)) {
        state.mistakes.delete(q.id);
        showToast('Mastered! Removed from Mistakes.');
      }
    } else {
      state.stats.totalIncorrect++;
      state.stats.currentStreak = 0;
      state.mistakes.add(q.id);
    }

    state.progress[q.id] = {
      ...pEntry,
      checked: true,
      isCorrect,
      lastWrong: isCorrect ? pEntry.lastWrong : pEntry.selected,
      inMistakes: !isCorrect,
      updatedAt: Date.now()
    };

    persistProgress();
    renderCurrentQuestion();

    // Smoothly bring rationale into view on mobile
    if (window.innerWidth < 900) {
      setTimeout(() => {
        els.rationaleCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  }

  function retryCurrentQuestion() {
    const q = getCurrentQuestion();
    if (!q) return;
    const prev = state.progress[q.id] || {};
    state.progress[q.id] = {
      ...prev,
      selected: null,
      checked: false,
      isCorrect: false
    };
    persistProgress();
    if (state.settings.timerMode === 'stopwatch' || state.settings.timerMode === 'question_countdown') {
      resetTimerForMode();
    }
    renderCurrentQuestion();
  }

  function goToQuestion(idx) {
    if (idx < 0 || idx >= state.filteredQuestions.length) return;
    state.currentIndex = idx;
    if (state.settings.timerMode === 'stopwatch' || state.settings.timerMode === 'question_countdown') {
      resetTimerForMode();
    }
    renderCurrentQuestion();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==================== Timer ====================
  function formatTime(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function resetTimerForMode() {
    const mode = state.settings.timerMode;
    if (mode === 'question_countdown') {
      state.timerSeconds = 71; // Official Digital SAT R&W pace: 32 min / 27 Q ≈ 1:11
    } else if (mode === 'session_countdown') {
      state.timerSeconds = 32 * 60;
    } else {
      state.timerSeconds = 0;
    }
    updateTimerDisplay();
  }

  function updateTimerDisplay() {
    const mode = state.settings.timerMode;
    if (mode === 'off') {
      els.timerDisplay.textContent = 'Off';
      els.timerBtn.classList.add('timer-off');
      els.timerBtn.classList.remove('warning', 'paused');
      return;
    }

    els.timerBtn.classList.remove('timer-off');
    els.timerBtn.classList.toggle('paused', state.timerPaused);

    if (state.settings.timerHidden) {
      els.timerDisplay.textContent = 'Show';
      els.timerBtn.classList.remove('warning');
      return;
    }

    els.timerDisplay.textContent = formatTime(state.timerSeconds);
    const isCountdown = mode === 'question_countdown' || mode === 'session_countdown';
    els.timerBtn.classList.toggle('warning', isCountdown && state.timerSeconds <= 15);
  }

  function startTimerLoop() {
    clearInterval(state.timerInterval);
    resetTimerForMode();

    state.timerInterval = setInterval(() => {
      if (state.settings.timerMode === 'off' || state.timerPaused) return;
      if (state.activeView !== 'practice') return;

      const isCountdown =
        state.settings.timerMode === 'question_countdown' ||
        state.settings.timerMode === 'session_countdown';

      if (isCountdown) {
        if (state.timerSeconds > 0) {
          state.timerSeconds--;
          if (state.timerSeconds === 0) {
            showToast('Time is up!');
          }
        }
      } else {
        state.timerSeconds++;
      }
      updateTimerDisplay();
    }, 1000);
  }

  // ==================== Navigation / Views ====================
  function switchView(viewName) {
    state.activeView = viewName;
    Object.entries(els.views).forEach(([name, el]) => {
      el.classList.toggle('active', name === viewName);
    });
    els.navTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.view === viewName);
    });

    if (viewName === 'mistakes') renderMistakesView();
    if (viewName === 'stats') renderStatsView();
    if (viewName === 'practice') renderCurrentQuestion();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function updateMistakesBadge() {
    const count = state.mistakes.size;
    els.mistakesBadge.textContent = String(count);
    els.mistakesBadge.classList.toggle('hidden', count === 0);
  }

  // ==================== Mistakes View ====================
  function renderMistakesView() {
    const missedQuestions = state.allQuestions.filter((q) => state.mistakes.has(q.id));
    els.practiceMistakesBtn.classList.toggle('hidden', missedQuestions.length === 0);

    if (missedQuestions.length === 0) {
      els.mistakesList.innerHTML = '';
      els.mistakesEmpty.classList.remove('hidden');
      return;
    }

    els.mistakesEmpty.classList.add('hidden');
    els.mistakesList.innerHTML = '';

    missedQuestions.forEach((q) => {
      const pEntry = state.progress[q.id] || {};
      const card = document.createElement('div');
      card.className = 'mistake-card';

      const snippet = q.passage.replace(/\s+/g, ' ').slice(0, 140) + (q.passage.length > 140 ? '…' : '');
      const hlCount = Object.keys(state.highlights[q.id] || {}).length;

      card.innerHTML = `
        <div class="mistake-card-top">
          <div class="q-meta">
            <span class="meta-domain">${escapeHtml(q.skill)}</span>
            <span class="diff-badge ${q.difficulty.toLowerCase()}">${escapeHtml(q.difficulty)}</span>
          </div>
          <span class="q-id-label">${escapeHtml(q.id)}</span>
        </div>
        <p class="mistake-snippet">${escapeHtml(snippet)}</p>
        <div class="mistake-summary">
          ${pEntry.lastWrong ? `<span class="mistake-wrong">Your pick: ${escapeHtml(pEntry.lastWrong)}</span>` : ''}
          <span class="mistake-right">Correct: ${escapeHtml(q.correct_answer)}</span>
          ${hlCount > 0 ? `<span class="q-id-label">${hlCount} highlight${hlCount === 1 ? '' : 's'}</span>` : ''}
        </div>
        <div class="mistake-actions">
          <button type="button" class="text-btn remove-mistake-btn">Remove</button>
          <button type="button" class="btn btn-primary btn-sm retry-mistake-btn">Retry Now</button>
        </div>
      `;

      card.querySelector('.remove-mistake-btn').addEventListener('click', () => {
        state.mistakes.delete(q.id);
        if (state.progress[q.id]) {
          state.progress[q.id].inMistakes = false;
          persistProgress();
        }
        updateMistakesBadge();
        renderMistakesView();
      });

      card.querySelector('.retry-mistake-btn').addEventListener('click', () => {
        state.reviewMode = true;
        applyFilters();
        const idx = state.filteredQuestions.findIndex((item) => item.id === q.id);
        state.currentIndex = idx >= 0 ? idx : 0;
        // Reset check state so user can re-attempt immediately
        if (state.progress[q.id]) {
          state.progress[q.id].selected = null;
          state.progress[q.id].checked = false;
          persistProgress();
        }
        switchView('practice');
      });

      els.mistakesList.appendChild(card);
    });
  }

  // ==================== Progress & Stats View ====================
  function renderStatsView() {
    const total = state.allQuestions.length;
    const checkedEntries = state.allQuestions.filter((q) => state.progress[q.id]?.checked);
    const correctCount = checkedEntries.filter((q) => state.progress[q.id]?.isCorrect).length;
    const accuracy = checkedEntries.length > 0
      ? Math.round((correctCount / checkedEntries.length) * 100)
      : null;

    els.statAccuracy.textContent = accuracy !== null ? `${accuracy}%` : '—';
    els.statAnswered.textContent = `${checkedEntries.length} / ${total}`;
    els.statMistakes.textContent = String(state.mistakes.size);
    els.statStreak.textContent = String(state.stats.bestStreak);

    // By Skill
    const bySkill = {};
    state.allQuestions.forEach((q) => {
      if (!bySkill[q.skill]) bySkill[q.skill] = { total: 0, answered: 0, correct: 0 };
      bySkill[q.skill].total++;
      const p = state.progress[q.id];
      if (p?.checked) {
        bySkill[q.skill].answered++;
        if (p.isCorrect) bySkill[q.skill].correct++;
      }
    });
    renderBreakdownList(els.skillBreakdown, bySkill);

    // By Difficulty
    const byDiff = { Easy: { total: 0, answered: 0, correct: 0 }, Medium: { total: 0, answered: 0, correct: 0 }, Hard: { total: 0, answered: 0, correct: 0 } };
    state.allQuestions.forEach((q) => {
      if (!byDiff[q.difficulty]) byDiff[q.difficulty] = { total: 0, answered: 0, correct: 0 };
      byDiff[q.difficulty].total++;
      const p = state.progress[q.id];
      if (p?.checked) {
        byDiff[q.difficulty].answered++;
        if (p.isCorrect) byDiff[q.difficulty].correct++;
      }
    });
    renderBreakdownList(els.difficultyBreakdown, byDiff);
  }

  function renderBreakdownList(container, map) {
    container.innerHTML = '';
    Object.entries(map).forEach(([label, info]) => {
      if (info.total === 0) return;
      const pct = info.answered > 0 ? Math.round((info.correct / info.answered) * 100) : 0;
      const toneClass = info.answered === 0 ? '' : pct >= 75 ? 'high' : pct < 50 ? 'low' : '';

      const row = document.createElement('div');
      row.className = 'breakdown-row';
      const numsText = info.answered > 0
        ? (info.answered < info.total
            ? `${info.correct}/${info.answered} of ${info.total} (${pct}%)`
            : `${info.correct}/${info.answered} (${pct}%)`)
        : `0/${info.total} tried`;

      row.innerHTML = `
        <div class="breakdown-meta">
          <span class="breakdown-name">${escapeHtml(label)}</span>
          <span class="breakdown-nums">${numsText}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${toneClass}" style="width: ${pct}%"></div>
        </div>
      `;
      container.appendChild(row);
    });
  }

  // ==================== Question Navigator Sheet ====================
  const NAV_PAGE_SIZE = 100;
  let navPage = 0;

  function renderNavigatorPage(page) {
    const total = state.filteredQuestions.length;
    const totalPages = Math.max(1, Math.ceil(total / NAV_PAGE_SIZE));
    navPage = Math.max(0, Math.min(page, totalPages - 1));

    // Page selector pills
    els.navPages.innerHTML = '';
    if (totalPages > 1) {
      for (let p = 0; p < totalPages; p++) {
        const startNum = p * NAV_PAGE_SIZE + 1;
        const endNum = Math.min(total, (p + 1) * NAV_PAGE_SIZE);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-page-btn' + (p === navPage ? ' active' : '');
        btn.textContent = `${startNum}–${endNum}`;
        btn.addEventListener('click', () => renderNavigatorPage(p));
        els.navPages.appendChild(btn);
      }
      els.navPages.classList.remove('hidden');
    } else {
      els.navPages.classList.add('hidden');
    }

    // Render grid slice
    els.navGrid.innerHTML = '';
    const startIdx = navPage * NAV_PAGE_SIZE;
    const endIdx = Math.min(total, startIdx + NAV_PAGE_SIZE);
    for (let idx = startIdx; idx < endIdx; idx++) {
      const q = state.filteredQuestions[idx];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nav-q-btn';
      btn.textContent = String(idx + 1);
      btn.title = `${q.id} · ${q.skill} (${q.difficulty})`;

      const p = state.progress[q.id];
      if (idx === state.currentIndex) {
        btn.classList.add('current');
      } else if (p?.checked) {
        btn.classList.add(p.isCorrect ? 'correct' : 'incorrect');
      }

      btn.addEventListener('click', () => {
        closeNavigator();
        if (state.activeView !== 'practice') switchView('practice');
        goToQuestion(idx);
      });
      els.navGrid.appendChild(btn);
    }
  }

  function handleNavigatorJump() {
    const query = (els.navJumpInput.value || '').trim();
    if (!query) return;

    let targetIdx = -1;
    if (/^\d+$/.test(query)) {
      const num = parseInt(query, 10);
      if (num >= 1 && num <= state.filteredQuestions.length) {
        targetIdx = num - 1;
      }
    } else {
      const lower = query.toLowerCase();
      targetIdx = state.filteredQuestions.findIndex((q) => q.id.toLowerCase().includes(lower));
    }

    if (targetIdx >= 0) {
      els.navJumpInput.value = '';
      closeNavigator();
      if (state.activeView !== 'practice') switchView('practice');
      goToQuestion(targetIdx);
    } else {
      showToast(`No question matching "${query}"`);
    }
  }

  function openNavigator() {
    navPage = Math.floor(state.currentIndex / NAV_PAGE_SIZE);
    renderNavigatorPage(navPage);
    els.navModal.classList.remove('hidden');
    setTimeout(() => els.navJumpInput.focus(), 80);
  }

  function closeNavigator() {
    els.navModal.classList.add('hidden');
  }

  // ==================== Settings & JSON Importer ====================
  function openSettings() {
    els.timerModeSelect.value = state.settings.timerMode;
    els.textSizeSelect.value = state.settings.textSize;
    els.defaultHlScopeSelect.value = state.settings.hlScope;
    els.bankCountPill.textContent = `${state.allQuestions.length} question${state.allQuestions.length === 1 ? '' : 's'} loaded`;
    els.importFeedback.classList.add('hidden');
    els.settingsModal.classList.remove('hidden');
  }

  function closeSettings() {
    els.settingsModal.classList.add('hidden');
  }

  function showImportFeedback(msg, type = 'success') {
    els.importFeedback.textContent = msg;
    els.importFeedback.className = `import-feedback ${type}`;
  }

  function importRawJsonString(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      showImportFeedback('Invalid JSON syntax. Please check your file or pasted text.', 'error');
      return;
    }

    const arr = extractQuestionArray(parsed);
    if (!arr || arr.length === 0) {
      showImportFeedback('No questions array found. Expected an array or { "questions": [...] }.', 'error');
      return;
    }

    const normalized = arr.map(normalizeQuestion).filter(Boolean);
    if (normalized.length === 0) {
      showImportFeedback('Could not parse any valid questions. Ensure each item has passage/question and options A–D.', 'error');
      return;
    }

    const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'merge';
    if (mode === 'replace') {
      state.allQuestions = normalized;
      state.currentIndex = 0;
    } else {
      const byId = new Map(state.allQuestions.map((q) => [q.id, q]));
      normalized.forEach((q) => byId.set(q.id, q));
      state.allQuestions = Array.from(byId.values());
    }

    writeJSON(STORAGE_KEYS.CUSTOM_BANK, state.allQuestions);
    applyFiltersAndRender();
    els.bankCountPill.textContent = `${state.allQuestions.length} question${state.allQuestions.length === 1 ? '' : 's'} loaded`;
    showImportFeedback(
      `${mode === 'replace' ? 'Replaced bank with' : 'Merged'} ${normalized.length} question${normalized.length === 1 ? '' : 's'}!`,
      'success'
    );
    showToast(`Loaded ${normalized.length} question${normalized.length === 1 ? '' : 's'}`);
  }

  function exportCurrentBank() {
    const blob = new Blob([JSON.stringify(state.allQuestions, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sat-rw-questions.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Exported question bank JSON');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ==================== Event Bindings ====================
  function bindEvents() {
    // Bottom nav
    els.navTabs.forEach((tab) => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });

    // Timer
    els.timerBtn.addEventListener('click', () => {
      if (state.settings.timerMode === 'off') {
        openSettings();
        return;
      }
      if (state.settings.timerHidden) {
        state.settings.timerHidden = false;
        writeJSON(STORAGE_KEYS.SETTINGS, state.settings);
      } else {
        state.timerPaused = !state.timerPaused;
      }
      updateTimerDisplay();
    });

    els.timerHideBtn.addEventListener('click', () => {
      state.settings.timerHidden = !state.settings.timerHidden;
      writeJSON(STORAGE_KEYS.SETTINGS, state.settings);
      updateTimerDisplay();
    });

    // Modals
    els.openNavBtn.addEventListener('click', openNavigator);
    els.closeNavBtn.addEventListener('click', closeNavigator);
    els.navModal.addEventListener('click', (e) => {
      if (e.target === els.navModal) closeNavigator();
    });

    els.openSettingsBtn.addEventListener('click', openSettings);
    els.closeSettingsBtn.addEventListener('click', closeSettings);
    els.settingsModal.addEventListener('click', (e) => {
      if (e.target === els.settingsModal) closeSettings();
    });

    // Filters
    els.difficultyFilter.addEventListener('change', () => {
      state.activeDifficulty = els.difficultyFilter.value;
      state.currentIndex = 0;
      applyFiltersAndRender();
    });

    els.emptyResetBtn.addEventListener('click', () => {
      if (state.reviewMode) {
        state.reviewMode = false;
      } else {
        state.activeSkill = 'All';
        state.activeDifficulty = 'All';
        els.difficultyFilter.value = 'All';
      }
      state.currentIndex = 0;
      applyFiltersAndRender();
    });

    els.exitReviewBtn.addEventListener('click', () => {
      state.reviewMode = false;
      state.currentIndex = 0;
      applyFiltersAndRender();
    });

    // Highlighter toolbar
    els.swatches.forEach((sw) => {
      sw.addEventListener('click', () => {
        state.selectedTool = sw.dataset.color;
        updateHighlighterToolbarUI();
      });
    });

    els.eraserBtn.addEventListener('click', () => {
      state.selectedTool = state.selectedTool === 'eraser' ? 'yellow' : 'eraser';
      updateHighlighterToolbarUI();
    });

    els.hlScopeBtn.addEventListener('click', () => {
      state.hlScope = state.hlScope === 'word' ? 'sentence' : 'word';
      updateHighlighterToolbarUI();
    });

    els.clearHlBtn.addEventListener('click', () => {
      const q = getCurrentQuestion();
      if (!q) return;
      if (!state.highlights[q.id]) {
        showToast('No highlights to clear.');
        return;
      }
      delete state.highlights[q.id];
      writeJSON(STORAGE_KEYS.HIGHLIGHTS, state.highlights);
      renderPassageWithTokens(q);
      showToast('Highlights cleared');
    });

    els.toggleNoteBtn.addEventListener('click', () => {
      els.noteDrawer.classList.toggle('hidden');
      if (!els.noteDrawer.classList.contains('hidden')) {
        els.noteInput.focus();
      }
    });

    els.noteInput.addEventListener('input', () => {
      const q = getCurrentQuestion();
      if (!q) return;
      const val = els.noteInput.value;
      if (val.trim()) {
        state.notes[q.id] = val;
      } else {
        delete state.notes[q.id];
      }
      writeJSON(STORAGE_KEYS.NOTES, state.notes);
      els.toggleNoteBtn.classList.toggle('has-note', val.trim().length > 0);
      els.noteSavedHint.textContent = 'Saved locally';
    });

    // Passage interaction (tap & drag selection)
    els.passageBody.addEventListener('click', handlePassageTap);
    els.passageBody.addEventListener('mouseup', () => setTimeout(handlePassageSelectionHighlight, 10));
    els.passageBody.addEventListener('touchend', () => setTimeout(handlePassageSelectionHighlight, 80));

    // Action bar
    els.prevBtn.addEventListener('click', () => goToQuestion(state.currentIndex - 1));
    els.nextBtn.addEventListener('click', () => goToQuestion(state.currentIndex + 1));
    els.checkBtn.addEventListener('click', handleCheckOrNext);
    els.retryQuestionBtn.addEventListener('click', retryCurrentQuestion);

    // Mistakes View
    els.practiceMistakesBtn.addEventListener('click', () => {
      if (state.mistakes.size === 0) return;
      state.reviewMode = true;
      state.currentIndex = 0;
      applyFilters();
      switchView('practice');
    });

    els.goPracticeBtn.addEventListener('click', () => {
      state.reviewMode = false;
      switchView('practice');
    });

    // Settings controls
    els.jsonFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => importRawJsonString(String(reader.result || ''));
      reader.readAsText(file);
      e.target.value = '';
    });

    els.importPasteBtn.addEventListener('click', () => {
      const raw = els.jsonPasteInput.value.trim();
      if (!raw) {
        showImportFeedback('Paste some JSON first.', 'error');
        return;
      }
      importRawJsonString(raw);
    });

    els.exportJsonBtn.addEventListener('click', exportCurrentBank);

    els.timerModeSelect.addEventListener('change', () => {
      state.settings.timerMode = els.timerModeSelect.value;
      state.timerPaused = false;
      writeJSON(STORAGE_KEYS.SETTINGS, state.settings);
      resetTimerForMode();
    });

    els.textSizeSelect.addEventListener('change', () => {
      state.settings.textSize = els.textSizeSelect.value;
      writeJSON(STORAGE_KEYS.SETTINGS, state.settings);
      const q = getCurrentQuestion();
      if (q) renderPassageWithTokens(q);
    });

    els.defaultHlScopeSelect.addEventListener('change', () => {
      state.settings.hlScope = els.defaultHlScopeSelect.value;
      state.hlScope = state.settings.hlScope;
      writeJSON(STORAGE_KEYS.SETTINGS, state.settings);
      updateHighlighterToolbarUI();
    });

    els.restoreDefaultBtn.addEventListener('click', async () => {
      localStorage.removeItem(STORAGE_KEYS.CUSTOM_BANK);
      await loadInitialQuestions();
      state.currentIndex = 0;
      state.activeSkill = 'All';
      state.activeDifficulty = 'All';
      els.difficultyFilter.value = 'All';
      applyFiltersAndRender();
      showImportFeedback('Restored default questions.json bank.', 'success');
      showToast('Default bank restored');
    });

    els.resetProgressBtn.addEventListener('click', () => {
      const confirmed = window.confirm('Reset all answers, mistakes, streaks, highlights, and notes? Your question bank will be kept.');
      if (!confirmed) return;

      state.progress = {};
      state.mistakes = new Set();
      state.highlights = {};
      state.notes = {};
      state.eliminations = {};
      state.stats = { ...DEFAULT_STATS };
      state.reviewMode = false;

      [
        STORAGE_KEYS.PROGRESS,
        STORAGE_KEYS.HIGHLIGHTS,
        STORAGE_KEYS.NOTES,
        STORAGE_KEYS.ELIMINATIONS,
        STORAGE_KEYS.STATS
      ].forEach((key) => localStorage.removeItem(key));

      applyFiltersAndRender();
      closeSettings();
      showToast('Progress & highlights reset');
    });

    // Navigator Jump controls
    els.navJumpBtn.addEventListener('click', handleNavigatorJump);
    els.navJumpInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleNavigatorJump();
      }
    });

    // Laptop / Desktop Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';

      if (e.key === 'Escape') {
        if (!els.navModal.classList.contains('hidden')) closeNavigator();
        if (!els.settingsModal.classList.contains('hidden')) closeSettings();
        return;
      }

      if (isTyping) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const modalOpen = !els.navModal.classList.contains('hidden') || !els.settingsModal.classList.contains('hidden');
      if (e.key.toLowerCase() === 'g' && !modalOpen) {
        e.preventDefault();
        openNavigator();
        return;
      }

      if (modalOpen || state.activeView !== 'practice') return;
      const q = getCurrentQuestion();
      if (!q) return;

      const key = e.key.toUpperCase();
      const numMap = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      const letter = ['A', 'B', 'C', 'D'].includes(key) ? key : numMap[key];

      if (letter && q.options[letter] !== undefined) {
        e.preventDefault();
        if (e.shiftKey) {
          toggleEliminate(q.id, letter);
        } else {
          selectOption(q.id, letter);
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (state.currentIndex < state.filteredQuestions.length - 1) {
          goToQuestion(state.currentIndex + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (state.currentIndex > 0) {
          goToQuestion(state.currentIndex - 1);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleCheckOrNext();
      }
    });
  }

  // ==================== Service Worker Registration ====================
  function registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service worker registration skipped:', err);
      });
    }
  }

  // ==================== Initialize ====================
  async function init() {
    loadPersistedState();
    await loadInitialQuestions();
    bindEvents();
    applyFiltersAndRender();
    startTimerLoop();
    registerServiceWorker();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
