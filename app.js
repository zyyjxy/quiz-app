/* ============================================================
 * 刷题练习 —— UI 层
 * 依赖：bank.js（内置题库：2026.10-11业务练兵）、store.js（数据层）
 * ============================================================ */
(function () {
  'use strict';

  var TYPE_LABEL = { single: '单选题', multiple: '多选题', judge: '判断题' };
  var MODE_LABEL = {
    single: '单选练习',
    multiple: '多选练习',
    judge: '判断练习',
    random: '随机练习',
    case: '案例练习',
    paper: '套题模考',
    wrong: '错题重练',
    favorite: '我的收藏'
  };
  var MODES = ['single', 'multiple', 'judge', 'random', 'case', 'paper', 'favorite'];

  var state = {
    mode: 'single',
    count: 10,
    questions: [],
    answers: [],
    current: 0,
    elapsed: 0,
    timer: null,
    finished: false,
    autoTimer: null,
    resultFrom: 'home',       // 'home' = 交卷后 | 'settings' = 从练习历史点进来
    paper: null,              // 套题信息 { name, plan:{judge,single,multiple,cases}, bankId, limit }
    limitSec: 0,              // 限时秒数（0 = 不限时，向上累计）
    timeUp: false,            // 是否是倒计时归零自动交卷
    caseOpen: true,           // 案例材料是否展开
    revealed: {},             // 题号 -> true，背题模式下已亮答案
    excluded: {},             // 题号 -> { 'A': true }，长按排除的选项
    recite: false,            // 本次练习是否背题模式（错题本强制开启）
    browse: false             // 是否是「查看解析」只读浏览
  };

  function $(id) { return document.getElementById(id); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  /* ---------------- 通用工具 ---------------- */

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) return h + ' 小时 ' + m + ' 分';
    if (m > 0) return m + ' 分 ' + s + ' 秒';
    return s + ' 秒';
  }

  function fmtDate(d) {
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) +
           ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    var x = a.slice().sort(), y = b.slice().sort();
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }

  function isCorrect(q, ans) { return sameSet(ans || [], q.answer || []); }

  function countByType(list) {
    var c = { single: 0, multiple: 0, judge: 0 };
    (list || []).forEach(function (q) { if (c[q.type] !== undefined) c[q.type]++; });
    return c;
  }

  /* 整个题库的题型统计：普通题 + 案例小题（案例小题不在 b.questions 里） */
  function countBankAll(b) {
    var c = countByType(b.questions);
    var caseCount = 0, caseQs = 0;
    (b.cases || []).forEach(function (cs) {
      caseCount++;
      var cc = countByType(cs.questions);
      c.single += cc.single;
      c.multiple += cc.multiple;
      c.judge += cc.judge;
      caseQs += (cs.questions || []).length;
    });
    c.case = caseQs;
    c.caseCount = caseCount;
    /* 案例小题已经计入 single / multiple / judge，这里不能再加一次 c.case */
    c.total = c.single + c.multiple + c.judge;
    return c;
  }

  function showScreen(name) {
    $$('.screen').forEach(function (s) { s.classList.remove('active'); });
    $('screen-' + name).classList.add('active');
  }

  /* ---------------- 首页 ---------------- */

  function refreshBankStat() {
    var banks = Store.banks();
    var sel = Store.selectedIds();
    var qs = Store.activeQuestions();
    var names = banks
      .filter(function (b) { return sel.indexOf(b.id) >= 0; })
      .map(function (b) { return b.name; });

    var c = countByType(qs);
    $('bank-stat').textContent = '练习范围：' + (names.join(' + ') || '（未选择）') +
      '（单选 ' + c.single + ' · 多选 ' + c.multiple + ' · 判断 ' + c.judge +
      '，共 ' + qs.length + ' 题）';
  }

  function refreshProgress() {
    var qs = Store.activeQuestions();
    var correctMap = Store.correct();
    var done = { single: 0, multiple: 0, judge: 0, random: 0, case: 0 };
    var total = { single: 0, multiple: 0, judge: 0, random: 0, case: 0 };

    qs.forEach(function (q) {
      if (total[q.type] === undefined) return;
      total[q.type]++;
      total.random++;
      if (correctMap[Store.seenKey(q)]) {
        done[q.type]++;
        done.random++;
      }
    });

    /* 案例进度按「案例」算：整个案例的所有小题都答对过才算这一个案例过关 */
    var cases = Store.activeCases();
    total.case = cases.length;
    cases.forEach(function (c) {
      var all = c.questions.every(function (q) { return !!correctMap[Store.seenKey(q)]; });
      if (all) done.case++;
    });

    MODES.forEach(function (m) {
      var el = document.querySelector('[data-progress="' + m + '"]');
      if (!el) return;
      el.innerHTML = '<b>' + done[m] + '</b>/' + total[m];
    });
  }

  /* 当前勾选题库范围内的全部题目（含案例小题），错题本 / 收藏夹的计数与出题口径都以它为准。
   * 未勾选的题库既不显示错题，也不显示收藏。 */
  var _scopeCache = null;
  function resetScopeCache() { _scopeCache = null; }

  function scopeQuestions() {
    if (_scopeCache) return _scopeCache;
    var out = [];
    var seen = {};
    function push(q) {
      var k = Store.seenKey(q);
      if (seen[k]) return;
      seen[k] = 1;
      out.push(q);
    }
    Store.activeQuestions().forEach(push);
    Store.activeCases().forEach(function (c) {
      (c.questions || []).forEach(push);
    });
    _scopeCache = out;
    return out;
  }

  /** 只统计落在当前勾选题库里的错题 / 收藏条数。 */
  function scopedCount(kind) {
    var keys = kind === 'wrong' ? Store.wrong() : Store.favorites();
    if (!keys.length) return 0;
    var set = {};
    scopeQuestions().forEach(function (q) { set[Store.seenKey(q)] = 1; });
    var n = 0;
    keys.forEach(function (k) { if (set[k]) n++; });
    return n;
  }

  function refreshWrongCard() {
    var n = scopedCount('wrong');
    var hidden = Store.wrong().length - n;
    var card = $('mode-wrong');
    $('wrong-count').textContent = n;
    card.classList.toggle('is-empty', n === 0);
    $('wrong-desc').textContent = n
      ? ('当前范围内 ' + n + ' 道错题，可专项重练' +
         (hidden > 0 ? '（其他题库 ' + hidden + ' 道未计入）' : ''))
      : (hidden > 0
        ? '当前题库范围暂无错题（其他题库 ' + hidden + ' 道未计入）'
        : '暂无错题，答错的题会自动收录');
  }

  function refreshFavCard() {
    var n = scopedCount('favorite');
    var hidden = Store.favorites().length - n;
    var cnt = $('fav-count');
    var desc = $('fav-desc');
    if (!cnt || !desc) return;
    cnt.textContent = n;
    cnt.classList.toggle('is-empty', n === 0);
    desc.textContent = n
      ? ('当前范围内 ' + n + ' 道收藏，一次做完' +
         (hidden > 0 ? '（其他题库 ' + hidden + ' 道未计入）' : ''))
      : (hidden > 0
        ? '当前题库范围暂无收藏（其他题库 ' + hidden + ' 道未计入）'
        : '答题时点右上角星标即可收藏');
  }

  /** 题型为空的练习模式直接隐藏：只勾财务题库时不会出现案例题。 */
  function refreshModeCards() {
    var c = countByType(Store.activeQuestions());
    var avail = {
      single: c.single > 0,
      multiple: c.multiple > 0,
      judge: c.judge > 0,
      random: (c.single + c.multiple + c.judge) > 0,
      case: Store.activeCases().length > 0
    };
    Object.keys(avail).forEach(function (m) {
      var card = document.querySelector('.mode-card[data-mode="' + m + '"]');
      if (card) card.hidden = !avail[m];
    });
    /* 只在这五种题型里回退；错题本/收藏不受题型空置影响 */
    if (Object.prototype.hasOwnProperty.call(avail, state.mode) && !avail[state.mode]) {
      var order = ['single', 'multiple', 'judge', 'random', 'case'];
      for (var i = 0; i < order.length; i++) {
        if (avail[order[i]]) { state.mode = order[i]; break; }
      }
    }
    return avail;
  }

  function refreshHome() {
    resetScopeCache();
    refreshBankStat();
    refreshProgress();
    refreshModeCards();
    refreshWrongCard();
    refreshFavCard();
    refreshReciteSeg();
    refreshResumeBar();
    if (state.mode !== 'paper') {
      $$('.mode-card').forEach(function (c) {
        c.classList.toggle('selected', c.dataset.mode === state.mode);
      });
      applyCountRange(state.mode);
    }
  }

  function setMode(mode) {
    if (mode === 'paper') { openPaperScreen(); return; }

    var card = document.querySelector('.mode-card[data-mode="' + mode + '"]');
    if (card && card.hidden) return; /* 当前题库没有该题型 */

    state.mode = mode;
    $$('.mode-card').forEach(function (c) {
      c.classList.toggle('selected', c.dataset.mode === mode);
    });
    applyCountRange(mode);
  }

  /** 案例题按「案例数」计，范围 1–20；其余按题数 1–100；错题本/收藏默认全部，不受题量限制。 */
  function applyCountRange(mode) {
    var all = (mode === 'wrong' || mode === 'favorite');
    var isCase = (mode === 'case');
    var max = isCase ? 20 : 100;
    var presets = isCase ? [3, 5, 10, 20] : [5, 10, 20, 50, 100];

    var box = document.querySelector('.count-box');
    if (box) box.hidden = all;

    var note = $('count-all');
    if (note) {
      note.hidden = !all;
      if (all) {
        var n = scopedCount(mode);
        note.innerHTML = n
          ? ('一次做完 <b>' + n + '</b> 题，不受题量限制')
          : '当前练习范围内暂无题目';
      }
    }

    $('count-range').max = max;
    $('count-input').max = max;
    $('count-hint').textContent = all
      ? (mode === 'wrong' ? '错题本默认全部，一次做完' : '收藏夹默认全部，一次做完')
      : (isCase ? '可自定义 1 – 20 个案例' : '可自定义 1 – 100 题');

    var pbox = $('count-presets');
    pbox.innerHTML = '';
    presets.forEach(function (n) {
      var b = document.createElement('button');
      b.dataset.count = n;
      b.textContent = n;
      b.addEventListener('click', function () { setCount(n); });
      pbox.appendChild(b);
    });

    if (state.count > max) setCount(max);
    else setCount(state.count);
  }

  function setCount(n) {
    var max = Number($('count-range').max) || 100;
    n = Math.round(Number(n));
    if (!isFinite(n)) n = 10;
    n = Math.min(max, Math.max(1, n));
    state.count = n;
    $('count-range').value = n;
    $('count-input').value = n;
    Array.prototype.forEach.call($('count-presets').children, function (b) {
      b.classList.toggle('selected', Number(b.dataset.count) === n);
    });
  }

  /* ---------------- 断点续做 ---------------- */

  function saveResume() {
    if (state.finished || !state.questions.length) return;
    Store.saveResume({
      mode: state.mode,
      keys: state.questions.map(function (q) { return Store.seenKey(q); }),
      answers: state.answers,
      current: state.current,
      elapsed: state.elapsed,
      paper: state.paper,
      savedAt: Date.now()
    });
  }

  function loadResume() {
    var d = Store.resume();
    if (!d || !Array.isArray(d.keys) || !d.keys.length) return null;

    var map = {};
    Store.activeQuestions().forEach(function (q) { map[Store.seenKey(q)] = q; });
    Store.activeCases().forEach(function (c) {
      c.questions.forEach(function (q) { map[Store.seenKey(q)] = q; });
    });

    var qs = d.keys.map(function (k) { return map[k] || null; });
    if (qs.indexOf(null) >= 0) return null;      // 题库变了，放弃恢复
    d.questions = qs;
    if (!Array.isArray(d.answers) || d.answers.length !== qs.length) {
      d.answers = qs.map(function () { return []; });
    }
    return d;
  }

  function refreshResumeBar() {
    var d = loadResume();
    var bar = $('resume-bar');
    if (!d) { bar.hidden = true; return; }
    var answered = d.answers.filter(function (a) { return a.length; }).length;
    var name = (d.paper && d.paper.name) || MODE_LABEL[d.mode] || '练习';
    var timeTxt = (d.paper && d.paper.limit > 0)
      ? ('剩余 ' + fmtTime(Math.max(0, d.paper.limit * 60 - (d.elapsed || 0))))
      : ('用时 ' + fmtTime(d.elapsed));
    $('resume-meta').textContent =
      name + ' · 已答 ' + answered + '/' + d.questions.length + ' · ' + timeTxt;
    bar.hidden = false;
  }

  function resumeQuiz() {
    var d = loadResume();
    if (!d) { refreshResumeBar(); return; }
    state.mode = d.mode;
    state.paper = d.paper || null;
    state.questions = d.questions;
    state.answers = d.answers;
    state.current = Math.min(d.current || 0, d.questions.length - 1);
    state.elapsed = d.elapsed || 0;
    state.finished = false;
    state.timeUp = false;

    $('quiz-title').textContent = state.paper ? state.paper.name : (MODE_LABEL[state.mode] || '练习');
    $('quiz-timer').textContent = fmtTime(state.elapsed);
    renderQuiz();
    showScreen('quiz');
    startTimer();
  }

  /* ---------------- 抽题 ---------------- */

  /** 把案例数组展开成「小题列表」。 */
  function flattenCases(cases) {
    var out = [];
    cases.forEach(function (c) {
      c.questions.forEach(function (q) { out.push(q); });
    });
    return out;
  }

  function poolOf(mode) {
    if (mode === 'case') return flattenCases(Store.activeCases());
    if (mode === 'wrong') {
      var wrongKeys = Store.wrong();
      var pool = Store.activeQuestions().concat(flattenCases(Store.activeCases()));
      return pool.filter(function (q) {
        return wrongKeys.indexOf(Store.seenKey(q)) >= 0;
      });
    }
    if (mode === 'favorite') {
      var favKeys = Store.favorites();
      var favPool = Store.activeQuestions().concat(flattenCases(Store.activeCases()));
      return favPool.filter(function (q) {
        return favKeys.indexOf(Store.seenKey(q)) >= 0;
      });
    }
    var all = Store.activeQuestions();
    if (mode === 'random') return all;
    return all.filter(function (q) { return q.type === mode; });
  }

  /** 案例抽题：count 表示抽几个案例，返回展开后的小题列表。 */
  function pickCases(count) {
    var cases = Store.activeCases();
    if (!cases.length) return [];

    var correctMap = Store.correct();
    var seenMap = Store.seen();
    var fresh = [], missed = [], mastered = [];

    cases.forEach(function (c) {
      var allCorrect = true, anySeen = false;
      c.questions.forEach(function (q) {
        var k = Store.seenKey(q);
        if (!correctMap[k]) allCorrect = false;
        if (seenMap[k]) anySeen = true;
      });
      if (allCorrect) mastered.push(c);
      else if (anySeen) missed.push(c);
      else fresh.push(c);
    });

    var ordered = shuffle(fresh).concat(shuffle(missed)).concat(shuffle(mastered));
    var picked = [];
    while (picked.length < count) {
      for (var i = 0; i < ordered.length && picked.length < count; i++) picked.push(ordered[i]);
    }
    return flattenCases(picked);
  }

  function pickQuestions(mode, count) {
    if (mode === 'case') return pickCases(count);

    var pool = poolOf(mode);
    if (!pool.length) return [];
    /* 错题本 / 收藏：全部做完，不受首页题量影响 */
    if (mode === 'wrong' || mode === 'favorite') return shuffle(pool);

    var correctMap = Store.correct();
    var seenMap = Store.seen();
    var fresh = [], missed = [], mastered = [];

    pool.forEach(function (q) {
      var k = Store.seenKey(q);
      if (correctMap[k]) mastered.push(q);        // 已答对过
      else if (seenMap[k]) missed.push(q);        // 做过但还没答对
      else fresh.push(q);                         // 完全没做过
    });

    /* 抽题优先级：没做过 > 做过但没答对 > 已答对过
       当全部题目都答对过至少一次时，前两组为空，退回纯随机顺序 */
    var ordered = shuffle(fresh).concat(shuffle(missed)).concat(shuffle(mastered));
    var out = [];
    while (out.length < count) {
      for (var i = 0; i < ordered.length && out.length < count; i++) out.push(ordered[i]);
    }
    return out;
  }

  /* ---------------- 答题 ---------------- */

  function startQuiz() {
    state.paper = null;
    if (state.mode === 'wrong' && !poolOf('wrong').length) {
      alert('错题本还是空的，先做几道题吧。');
      return;
    }
    if (state.mode === 'favorite' && !poolOf('favorite').length) {
      alert('还没有收藏任何题目，答题时点右上角的星标就能收藏。');
      return;
    }
    var qs = pickQuestions(state.mode, state.count);
    if (!qs.length) {
      alert('当前练习范围内没有该题型的题目，去设置里换一个题库试试。');
      return;
    }
    launch(qs, state.mode);
  }

  function launch(qs, mode, elapsed) {
    state.questions = qs;
    state.answers = qs.map(function () { return []; });
    state.current = 0;
    state.elapsed = elapsed || 0;
    state.finished = false;
    state.timeUp = false;
    state.limitSec = 0;
    state.mode = mode;
    _renderedIndex = -1;
    state.revealed = {};
    state.excluded = {};
    /* 错题本强制背题；其余按设置里的开关 */
    state.recite = (mode === 'wrong') ? true : !!Store.settings().recite;

    $('screen-quiz').classList.remove('is-browse');
    $('btn-submit').hidden = false;
    $('quiz-title').textContent = state.paper ? state.paper.name : (MODE_LABEL[mode] || '练习');
    $('quiz-timer').textContent = fmtTime(state.elapsed);
    renderQuiz();
    showScreen('quiz');
    startTimer();
  }

  /* ---------------- 套题模考 ---------------- */

  /** 内置套卷定义。counts 是题型题量，cases 是案例个数（每个案例展开成 3–4 小题）。limit 是限时分钟数。 */
  var PAPERS = [
    {
      id: 'zjsft',
      name: '行政执法资格模拟卷',
      bankId: 'builtin-zjsft',
      desc: '判断 28 · 单选 28 · 多选 24 · 案例 5（20 小题）',
      meta: '共 100 题 · 限时 60 分钟',
      counts: { judge: 28, single: 28, multiple: 24, cases: 5 },
      limit: 60
    }
  ];

  function paperTotal(counts) {
    return (counts.judge || 0) + (counts.single || 0) + (counts.multiple || 0) +
           (counts.cases || 0) * 4;
  }

  function openPaperScreen() {
    renderPaperList();
    renderMyPapers();
    renderPaperBanks();
    showScreen('paper');
  }

  function renderPaperList() {
    var box = $('paper-list');
    box.innerHTML = '';
    PAPERS.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'paper-card';
      b.dataset.paper = p.id;
      b.innerHTML =
        '<span class="paper-name"></span>' +
        '<span class="paper-desc"></span>' +
        '<span class="paper-meta"></span>';
      b.querySelector('.paper-name').textContent = p.name;
      b.querySelector('.paper-desc').textContent = p.desc;
      b.querySelector('.paper-meta').textContent = p.meta;
      b.addEventListener('click', function () { startPaper(p); });
      box.appendChild(b);
    });
  }

  /* ---------------- 我的套卷：把自定义配比存下来 ---------------- */

  var PAPER_TYPE_CN = { judge: '判断', single: '单选', multiple: '多选', cases: '案例' };

  function paperDescOf(p) {
    var parts = [];
    ['judge', 'single', 'multiple', 'cases'].forEach(function (t) {
      var n = (p && p.counts && p.counts[t]) || 0;
      if (n) parts.push(PAPER_TYPE_CN[t] + ' ' + n);
    });
    return parts.join(' · ') || '未配置题型';
  }

  function paperMetaOf(p) {
    var n = paperTotal(p.counts || {});
    var lim = p.limit || 0;
    var bank = Store.banks().filter(function (b) { return b.id === p.bankId; })[0];
    return '共 ' + n + ' 题 · ' + (lim > 0 ? '限时 ' + lim + ' 分钟' : '不限时') +
      (bank ? ' · ' + bank.name : ' · 题库已删除');
  }

  function renderMyPapers() {
    var box = $('my-paper-list');
    if (!box) return;
    var list = Store.customPapers();
    box.innerHTML = '';
    if (!list.length) {
      var tip = document.createElement('div');
      tip.className = 'empty-tip';
      tip.textContent = '还没有保存的套卷：配好题型题量后点「保存这套」';
      box.appendChild(tip);
      return;
    }
    list.forEach(function (p) {
      var card = document.createElement('div');
      card.className = 'paper-card paper-card--mine';
      card.dataset.paper = p.id;
      card.innerHTML =
        '<span class="paper-name"></span>' +
        '<span class="paper-desc"></span>' +
        '<span class="paper-meta"></span>' +
        '<button class="paper-del" type="button" aria-label="删除这套卷">✕</button>';
      card.querySelector('.paper-name').textContent = p.name;
      card.querySelector('.paper-desc').textContent = paperDescOf(p);
      card.querySelector('.paper-meta').textContent = paperMetaOf(p);
      card.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('.paper-del')) return;
        startPaper(p);
      });
      card.querySelector('.paper-del').addEventListener('click', function (e) {
        e.stopPropagation();
        if (!window.confirm('删除套卷「' + p.name + '」？')) return;
        Store.removeCustomPaper(p.id);
        renderMyPapers();
      });
      box.appendChild(card);
    });
  }

  /** 把当前表单里的题型配比存成一套自定义套卷。 */
  function saveCustomPaperFromForm() {
    var counts = paperCountsFromInputs();
    var total = counts.judge + counts.single + counts.multiple + counts.cases;
    if (!total) { alert('至少给一种题型配置题量，再保存。'); return; }

    var bankId = $('paper-bank').value;
    var def = '我的套卷 · ' + paperDescOf({ counts: counts });
    var name = window.prompt('给这套卷起个名字', def);
    if (name === null) return;
    name = String(name).trim().slice(0, 40) || def;

    var limit = Math.max(0, Math.round(Number($('paper-limit').value) || 0));
    Store.saveCustomPaper({ name: name, bankId: bankId, counts: counts, limit: limit });
    renderMyPapers();
    alert('已保存「' + name + '」，可在「我的套卷」里随时再考。');
  }

  function renderPaperBanks() {
    var sel = $('paper-bank');
    sel.innerHTML = '';
    Store.banks().forEach(function (b) {
      var o = document.createElement('option');
      o.value = b.id;
      o.textContent = b.name + '（' + b.questions.length + ' 题' +
        ((b.cases || []).length ? ' · ' + b.cases.length + ' 案例' : ' · 无案例') + '）';
      sel.appendChild(o);
    });
    updatePaperHint();
  }

  function paperCountsFromInputs() {
    return {
      judge: Math.max(0, Math.round(Number($('paper-judge').value) || 0)),
      single: Math.max(0, Math.round(Number($('paper-single').value) || 0)),
      multiple: Math.max(0, Math.round(Number($('paper-multiple').value) || 0)),
      cases: Math.max(0, Math.round(Number($('paper-case').value) || 0))
    };
  }

  function updatePaperHint() {
    var c = paperCountsFromInputs();
    var n = (c.judge || 0) + (c.single || 0) + (c.multiple || 0) + (c.cases || 0) * 4;
    var bankId = $('paper-bank').value;
    var bank = Store.banks().filter(function (b) { return b.id === bankId; })[0];
    var hasCase = bank && (bank.cases || []).length > 0;
    var tip = n ? ('共 ' + n + ' 小题') : '还没配置题目';
    if (c.cases > 0 && !hasCase) tip += ' · 该题库没有案例题';
    var lim = Math.max(0, Math.round(Number($('paper-limit').value) || 0));
    tip += lim > 0 ? (' · 限时 ' + lim + ' 分钟') : ' · 不限时';
    $('paper-hint').textContent = tip;
  }

  /** 按套卷配置抽题：判断 → 单选 → 多选 → 案例，顺序拼接。 */
  function buildPaper(counts, bankId, name) {
    var bank = Store.banks().filter(function (b) { return b.id === bankId; })[0];
    if (!bank) return null;

    var byType = { judge: [], single: [], multiple: [] };
    bank.questions.forEach(function (q) {
      if (byType[q.type]) byType[q.type].push(q);
    });
    Object.keys(byType).forEach(function (t) {
      byType[t].forEach(function (q) { q._bank = bankId; });
    });

    var picked = [];
    var short = [];

    ['judge', 'single', 'multiple'].forEach(function (t) {
      var want = counts[t] || 0;
      if (!want) return;
      var pool = shuffle(byType[t]);
      if (pool.length < want) short.push(t);
      picked = picked.concat(pool.slice(0, want));
    });

    var wantCases = counts.cases || 0;
    if (wantCases) {
      var cases = (bank.cases || []).slice();
      if (cases.length < wantCases) short.push('case');
      var chosen = shuffle(cases).slice(0, wantCases);
      chosen.forEach(function (c) {
        c.questions.forEach(function (q) { picked.push(q); });
      });
    }

    if (!picked.length) return null;
    return { questions: picked, short: short };
  }

  function startPaper(paper) {
    var r = buildPaper(paper.counts, paper.bankId, paper.name);
    if (!r) { alert('套卷抽题失败，题库可能已变更。'); return; }
    if (r.short.length) {
      var names = { judge: '判断题', single: '单选题', multiple: '多选题', case: '案例题' };
      alert('题库里 ' + r.short.map(function (t) { return names[t]; }).join('、') +
            ' 数量不足，已按实际可用数量出题。');
    }
    state.paper = { name: paper.name, plan: paper.counts, bankId: paper.bankId, limit: paper.limit || 0 };
    launch(r.questions, 'paper');
  }

  function startCustomPaper() {
    var counts = paperCountsFromInputs();
    var bankId = $('paper-bank').value;
    var total = (counts.judge || 0) + (counts.single || 0) + (counts.multiple || 0) + (counts.cases || 0);
    if (!total) { alert('至少给一种题型配置题量。'); return; }

    var r = buildPaper(counts, bankId, '自定义套卷');
    if (!r) { alert('抽题失败，题库可能没有对应题型。'); return; }
    if (r.short.length) {
      var names = { judge: '判断题', single: '单选题', multiple: '多选题', case: '案例题' };
      alert('题库里 ' + r.short.map(function (t) { return names[t]; }).join('、') +
            ' 数量不足，已按实际可用数量出题。');
    }
    var bank = Store.banks().filter(function (b) { return b.id === bankId; })[0];
    state.paper = {
      name: '自定义套卷（' + (bank ? bank.name : '题库') + '）',
      plan: counts,
      bankId: bankId,
      limit: Math.max(0, Math.round(Number($('paper-limit').value) || 0))
    };
    launch(r.questions, 'paper');
  }

  /* 倒计时：模考（state.paper.limit > 0）从 limit 往下走，归零自动交卷；
   * 普通练习与不限时套卷仍是从 0 往上累计。 */
  function startTimer() {
    stopTimer();
    state.limitSec = (state.paper && state.paper.limit > 0) ? state.paper.limit * 60 : 0;
    paintTimer();
    state.timer = setInterval(function () {
      state.elapsed++;
      if (state.limitSec && state.elapsed >= state.limitSec) {
        state.elapsed = state.limitSec;
        paintTimer();
        stopTimer();
        timeUp();
        return;
      }
      paintTimer();
    }, 1000);
  }

  function paintTimer() {
    var el = $('quiz-timer');
    if (!state.limitSec) {
      el.textContent = fmtTime(state.elapsed);
      el.classList.remove('is-warn', 'is-over');
      return;
    }
    var left = Math.max(0, state.limitSec - state.elapsed);
    el.textContent = fmtTime(left);
    el.classList.toggle('is-warn', left > 0 && left <= 300);
    el.classList.toggle('is-over', left === 0);
  }

  function timeUp() {
    if (state.finished) return;
    state.timeUp = true;
    submit();
  }

  function stopTimer() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
  }

  /* 记住上一次渲染的题号：同一题内重绘（如点选项）不要把滚动位置打回顶部 */
  var _renderedIndex = -1;

  function renderQuiz(fx) {
    var i = state.current;
    var q = state.questions[i];
    var total = state.questions.length;

    $('quiz-index').textContent = (i + 1) + '/' + total;
    $('quiz-progress-fill').style.width = ((i + 1) / total * 100) + '%';

    var tag = $('q-type-tag');
    tag.textContent = TYPE_LABEL[q.type] || '单选题';
    tag.className = 'q-type-tag' +
      (q.type === 'multiple' ? ' is-multiple' : q.type === 'judge' ? ' is-judge' : '');

    /* 案例材料块：只有案例小题才显示 */
    var caseBox = $('case-box');
    if (q.caseBody) {
      caseBox.hidden = false;
      caseBox.classList.toggle('is-collapsed', !state.caseOpen);
      $('case-body').textContent = q.caseBody;
      $('case-head').querySelector('.case-label').textContent =
        '案例材料 · 第 ' + q.caseIndex + '/' + q.caseTotal + ' 小题';
      $('case-toggle').textContent = state.caseOpen ? '收起' : '展开';
    } else {
      caseBox.hidden = true;
    }

    $('q-stem').textContent = q.stem;

    var picked = state.answers[i];
    var revealed = !!state.revealed[i];
    var ex = state.excluded[i] || {};
    var box = $('q-options');
    box.innerHTML = '';

    q.options.forEach(function (opt) {
      var el = document.createElement('div');
      var cls = 'opt';
      if (ex[opt.key]) cls += ' is-excluded';
      if (picked.indexOf(opt.key) >= 0) cls += ' is-picked';
      if (revealed) {
        if ((q.answer || []).indexOf(opt.key) >= 0) cls += ' is-right';
        else if (picked.indexOf(opt.key) >= 0) cls += ' is-wrong';
      }
      el.className = cls;
      el.dataset.key = opt.key;
      el.innerHTML = '<span class="opt-key"></span><span class="opt-text"></span>';
      el.querySelector('.opt-key').textContent = opt.key;
      el.querySelector('.opt-text').textContent = opt.text;
      el.addEventListener('click', function () { choose(opt.key); });
      bindExclude(el, opt.key, i);
      box.appendChild(el);
    });

    /* 背题模式亮答案后，题目下方给出正确答案与解析 */
    var anaBox = $('q-analysis');
    if (revealed) {
      var mine = picked.length ? picked.join('') : '未作答';
      var right = (q.answer || []).join('');
      anaBox.hidden = false;
      anaBox.innerHTML = '';
      var line = document.createElement('div');
      line.className = 'q-analysis-head';
      line.innerHTML = '正确答案 <b class="is-right"></b>　你的答案 <b class="is-mine"></b>';
      line.querySelector('.is-right').textContent = right;
      line.querySelector('.is-mine').textContent = mine;
      anaBox.appendChild(line);
      if (q.analysis) {
        var body = document.createElement('div');
        body.className = 'q-analysis-body';
        body.textContent = q.analysis;
        anaBox.appendChild(body);
      }
    } else {
      anaBox.hidden = true;
      anaBox.innerHTML = '';
    }

    /* 多选题：给一个「确定」按钮 */
    var hint = $('q-hint');
    hint.innerHTML = '';
    var reciting = state.recite || state.mode === 'wrong';
    if (q.type === 'multiple') {
      var ok = document.createElement('button');
      ok.className = 'btn btn--primary btn--sm';
      var last = (i === total - 1);
      ok.textContent = (reciting && !revealed) ? '确定' : (last ? '交卷' : '下一题');
      ok.disabled = picked.length === 0 && !revealed;
      ok.addEventListener('click', confirmMultiple);
      hint.appendChild(ok);
      var tip = document.createElement('span');
      tip.className = 'q-hint-text';
      tip.textContent = (reciting && !revealed)
        ? '多选题选完后点「确定」查看答案'
        : '多选题选完后点「' + ok.textContent + '」';
      hint.appendChild(tip);
    }

    $('btn-prev').disabled = (i === 0);
    if (state.browse) {
      /* 解析浏览：只有上一题 / 下一题，没有交卷 */
      $('btn-next').textContent = '下一题';
      $('btn-next').disabled = (i === total - 1);
    } else {
      $('btn-next').textContent = (i === total - 1) ? '交卷' : '下一题';
      $('btn-next').disabled = false;
    }
    var favBtn = $('btn-fav');
    if (favBtn) favBtn.classList.toggle('is-on', Store.isFavorite(q));

    if (fx) slideFx(fx);
    if (_renderedIndex !== i) {
      $('quiz-scroll').scrollTop = 0;
      _renderedIndex = i;
    }
    renderSheet();
  }

  function slideFx(dir) {
    var el = $('quiz-scroll');
    el.classList.remove('slide-next', 'slide-prev');
    void el.offsetWidth;
    el.classList.add(dir > 0 ? 'slide-next' : 'slide-prev');
  }

  function choose(key) {
    var i = state.current;
    var q = state.questions[i];
    var reciting = state.recite || state.mode === 'wrong';
    var ex = state.excluded[i];

    /* 被长按排除的选项：再点一下恢复可选 */
    if (ex && ex[key]) {
      delete ex[key];
      renderQuiz();
      saveResume();
      return;
    }

    /* 背题模式已亮答案：不再接受改选，避免答案与解析对不上 */
    if (state.revealed[i]) return;

    if (q.type === 'multiple') {
      var arr = state.answers[i];
      var at = arr.indexOf(key);
      if (at >= 0) arr.splice(at, 1); else arr.push(key);
      if (arr.length) Store.markSeen([q]);
      renderQuiz();
      saveResume();
      return;
    }

    state.answers[i] = [key];
    Store.markSeen([q]);

    if (reciting) {
      state.revealed[i] = true;
      if (state.mode === 'wrong' && isCorrect(q, [key])) dropFromWrong(q);
      renderQuiz();
      saveResume();
      return;
    }

    renderQuiz();
    saveResume();
    scheduleAutoNext();
  }

  /* 答对即从错题本移出（背题模式下不交卷也要生效） */
  function dropFromWrong(q) {
    var wk = Store.wrong();
    var at = wk.indexOf(Store.seenKey(q));
    if (at >= 0) { wk.splice(at, 1); Store.setWrong(wk); }
  }

  /* 长按选项 450ms 标记为排除（变灰），再点一下恢复 */
  function bindExclude(el, key, idx) {
    var timer = null;
    var longPressed = false;

    function start() {
      longPressed = false;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        longPressed = true;
        if (!state.excluded[idx]) state.excluded[idx] = {};
        if (state.excluded[idx][key]) delete state.excluded[idx][key];
        else state.excluded[idx][key] = true;
        renderQuiz();
        saveResume();
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
      }, 450);
    }

    function stop() {
      if (timer) { clearTimeout(timer); timer = null; }
    }

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', stop);
    el.addEventListener('touchmove', stop);
    el.addEventListener('touchcancel', stop);
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', stop);
    el.addEventListener('mouseleave', stop);

    /* 长按后浏览器还会补发一个 click，这里拦掉，避免顺手把选项选中 */
    el.addEventListener('click', function (e) {
      if (longPressed) {
        longPressed = false;
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
  }

  /* 多选题在背题模式下：第一次点「确定」亮答案，第二次才翻页 */
  function confirmMultiple() {
    var i = state.current;
    var q = state.questions[i];
    var reciting = state.recite || state.mode === 'wrong';
    if (reciting && !state.revealed[i]) {
      state.revealed[i] = true;
      if (state.mode === 'wrong' && isCorrect(q, state.answers[i])) dropFromWrong(q);
      renderQuiz();
      saveResume();
      return;
    }
    next();
  }

  function scheduleAutoNext() {
    clearAutoNext();
    if (state.browse) return;
    var s = Store.settings();
    if (!s.autoNext) return;
    if (state.current >= state.questions.length - 1) return;   // 最后一题停住
    var q = state.questions[state.current];
    if (q.type === 'multiple') return;                          // 多选手动确定
    state.autoTimer = setTimeout(function () {
      state.autoTimer = null;
      if (state.current < state.questions.length - 1) goTo(state.current + 1, 1);
    }, s.autoNextDelay);
  }

  function clearAutoNext() {
    if (state.autoTimer) { clearTimeout(state.autoTimer); state.autoTimer = null; }
  }

  function goTo(i, fx) {
    clearAutoNext();
    if (i < 0 || i >= state.questions.length) return;
    var dir = fx !== undefined ? fx : (i > state.current ? 1 : -1);
    state.current = i;
    renderQuiz(dir);
    saveResume();
  }

  function next() {
    clearAutoNext();
    if (state.browse) {
      /* 解析浏览：只能往后翻，绝不触发交卷 */
      goTo(Math.min(state.current + 1, state.questions.length - 1), 1);
      return;
    }
    if (state.current === state.questions.length - 1) { confirmSubmit(); return; }
    goTo(state.current + 1, 1);
  }

  function confirmSubmit() {
    if (state.browse || state.finished) return;
    var blank = state.answers.filter(function (a) { return a.length === 0; }).length;
    var msg = blank > 0 ? ('还有 ' + blank + ' 题未作答，确定交卷吗？') : '确定交卷吗？';
    if (window.confirm(msg)) submit();
  }

  /* ---------------- 滑动切换 ---------------- */

  function bindSwipe() {
    var el = $('quiz-scroll');
    var sx = 0, sy = 0, tracking = false, decided = false, horizontal = false;

    el.addEventListener('touchstart', function (e) {
      if (!Store.settings().swipe) return;
      var t = e.touches[0];
      sx = t.clientX; sy = t.clientY;
      tracking = true; decided = false; horizontal = false;
    }, { passive: true });

    el.addEventListener('touchmove', function (e) {
      if (!tracking) return;
      var t = e.touches[0];
      var dx = t.clientX - sx, dy = t.clientY - sy;
      if (!decided && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        decided = true;
        horizontal = Math.abs(dx) > Math.abs(dy);
      }
      if (decided && horizontal && e.cancelable) e.preventDefault();
    }, { passive: false });

    el.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      if (!horizontal) return;
      var t = e.changedTouches[0];
      var dx = t.clientX - sx;
      if (Math.abs(dx) < 50) return;
      if (dx < 0) next();                    // 左滑 → 下一题
      else goTo(state.current - 1, -1);      // 右滑 → 上一题
    }, { passive: true });

    document.addEventListener('keydown', function (e) {
      if (!$('screen-quiz').classList.contains('active')) return;
      if (e.key === 'ArrowRight') { next(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { goTo(state.current - 1, -1); e.preventDefault(); }
    });
  }

  /* ---------------- 答题卡 ---------------- */

  function renderSheet() {
    var grid = $('sheet-grid');
    grid.innerHTML = '';

    var answered = 0;
    state.questions.forEach(function (q, i) {
      if (state.answers[i].length) answered++;
      var b = document.createElement('button');
      b.textContent = i + 1;
      b.className = (state.answers[i].length ? 'done ' : '') + (i === state.current ? 'now' : '');
      b.addEventListener('click', function () { goTo(i); closeSheet(); });
      grid.appendChild(b);
    });

    var total = state.questions.length;
    var stat = $('sheet-stat');
    stat.innerHTML = '已答 <b>' + answered + '</b> / ' + total +
      '　未答 <b>' + (total - answered) + '</b>';
    stat.className = 'sheet-stat' + (answered === total ? ' is-complete' : '');
  }

  function openSheet()  { $('sheet').classList.add('show'); $('sheet-mask').classList.add('show'); }
  function closeSheet() { $('sheet').classList.remove('show'); $('sheet-mask').classList.remove('show'); }

  /* ---------------- 交卷与结果 ---------------- */

  function submit() {
    if (state.finished || state.browse) return;
    clearAutoNext();
    stopTimer();
    state.finished = true;
    state.resultFrom = 'home';
    closeSheet();
    Store.clearResume();

    var correct = 0;
    var records = [];
    var wrongKeys = Store.wrong();
    var items = [];

    state.questions.forEach(function (q, i) {
      var ok = isCorrect(q, state.answers[i]);
      if (ok) correct++;
      records.push({ type: q.type, right: ok });
      items.push({ bank: q._bank || 'builtin', id: q.id, mine: state.answers[i].slice() });

      var key = Store.seenKey(q);
      var at = wrongKeys.indexOf(key);
      if (ok) { if (at >= 0) wrongKeys.splice(at, 1); }
      else    { if (at < 0) wrongKeys.push(key); }
    });

    Store.setWrong(wrongKeys);
    Store.markSeen(state.questions);
    Store.addStats(records);
    Store.addTime(state.elapsed);
    Store.markCorrect(state.questions.filter(function (q, i) {
      return isCorrect(q, state.answers[i]);
    }));

    var total = state.questions.length;
    var wrongCount = total - correct;

    var scopeNames = Store.banks()
      .filter(function (b) { return Store.selectedIds().indexOf(b.id) >= 0; })
      .map(function (b) { return b.name; }).join(' + ');

    Store.addHistory({
      id: Store.uid(),
      at: Date.now(),
      mode: state.mode,
      title: (state.paper ? state.paper.name : (MODE_LABEL[state.mode] || '练习')) +
             '（' + scopeNames + '）',
      total: total,
      right: correct,
      elapsed: state.elapsed,
      types: countByType(state.questions),
      paper: state.paper ? state.paper.plan : null,
      items: items
    });

    var noteText;
    if (state.paper) {
      /* 套题：按题型给分段成绩 */
      var buckets = { judge: [0, 0], single: [0, 0], multiple: [0, 0], case: [0, 0] };
      var tnames = { judge: '判断', single: '单选', multiple: '多选', case: '案例' };
      state.questions.forEach(function (q, i) {
        var t = q.caseBody ? 'case' : q.type;
        if (!buckets[t]) return;
        buckets[t][1]++;
        if (isCorrect(q, state.answers[i])) buckets[t][0]++;
      });
      var parts = [];
      ['judge', 'single', 'multiple', 'case'].forEach(function (t) {
        if (!buckets[t][1]) return;
        parts.push(tnames[t] + ' ' + buckets[t][0] + '/' + buckets[t][1]);
      });
      noteText = parts.join(' · ') +
        '　总分 ' + Math.round(correct / total * 100) + ' 分' +
        (state.paper.limit > 0
          ? (state.timeUp
              ? '　限时 ' + state.paper.limit + ' 分钟 · 时间到自动交卷'
              : '　限时 ' + state.paper.limit + ' 分钟 · 用时 ' + fmtTime(state.elapsed))
          : '');
    } else {
      noteText = wrongCount > 0
        ? ('本次 ' + wrongCount + ' 道错题已收录错题本（当前共 ' + wrongKeys.length + ' 题）')
        : '全部答对，错题本已同步更新';
    }

    renderReport(state.questions, state.answers, {
      elapsed: state.elapsed,
      note: noteText
    });

    refreshHome();
    showScreen('result');
  }

  /* ---------------- 练习报告 ---------------- */

  /**
   * 把一轮练习渲染成报告卡片：成绩圆环 + 考试情况 + 题型分布 + 答题卡。
   * 逐题解析不在这里展开，点底部「全部解析 / 错题解析」或答题卡格子才进。
   */
  function renderReport(questions, answers, meta) {
    meta = meta || {};
    var list = $('result-list');
    list.innerHTML = '';

    var total = questions.length;
    var correct = 0;
    var buckets = {};
    var okFlags = [];

    questions.forEach(function (q, i) {
      var ok = isCorrect(q, answers[i] || []);
      if (ok) correct++;
      okFlags.push(ok);
      var t = q.caseBody ? 'case' : q.type;
      if (!buckets[t]) buckets[t] = [0, 0];
      buckets[t][1]++;
      if (ok) buckets[t][0]++;
    });

    var rate = total ? correct / total : 0;

    /* 1. 成绩圆环 */
    var hero = document.createElement('div');
    hero.className = 'report-card report-hero';

    var R = 54;
    var C = 2 * Math.PI * R;

    hero.innerHTML =
      '<div class="report-ring">' +
        '<svg viewBox="0 0 128 128" width="128" height="128">' +
          '<circle cx="64" cy="64" r="' + R + '" fill="none" stroke="#e8eefc" stroke-width="10"/>' +
          '<circle cx="64" cy="64" r="' + R + '" fill="none" stroke="#3b7ef0" stroke-width="10" ' +
            'stroke-linecap="round" stroke-dasharray="' + C.toFixed(1) + '" ' +
            'stroke-dashoffset="' + (C * (1 - rate)).toFixed(1) + '" ' +
            'transform="rotate(-90 64 64)"/>' +
        '</svg>' +
        '<div class="report-ring-text">' +
          '<span class="report-ring-label">答对</span>' +
          '<span class="report-ring-num">' + correct + '</span>' +
          '<span class="report-ring-sub">/ ' + total + '</span>' +
        '</div>' +
      '</div>';

    if (meta.note) {
      var noteEl = document.createElement('div');
      noteEl.className = 'report-note';
      noteEl.textContent = meta.note;
      hero.appendChild(noteEl);
    }
    list.appendChild(hero);

    /* 2. 考试情况 */
    var stat = document.createElement('div');
    stat.className = 'report-card';
    stat.innerHTML =
      '<div class="report-h">考试情况</div>' +
      '<div class="report-grid">' +
        '<div class="rg-cell"><span class="rg-label">一共</span><span class="rg-val">' + total + ' 题</span></div>' +
        '<div class="rg-cell"><span class="rg-label">答对</span><span class="rg-val is-ok">' + correct + ' 题</span></div>' +
        '<div class="rg-cell"><span class="rg-label">答错</span><span class="rg-val is-bad">' + (total - correct) + ' 题</span></div>' +
        '<div class="rg-cell"><span class="rg-label">总用时</span><span class="rg-val">' + fmtTime(meta.elapsed || 0) + '</span></div>' +
      '</div>' +
      '<div class="report-rate">正确率 <b>' + Math.round(rate * 100) + '%</b></div>';
    list.appendChild(stat);

    /* 3. 题型分布 */
    var tnames = { judge: '判断题', single: '单选题', multiple: '多选题', case: '案例题' };
    var segHtml = '';
    ['judge', 'single', 'multiple', 'case'].forEach(function (t) {
      if (!buckets[t] || !buckets[t][1]) return;
      var r = buckets[t][0], n = buckets[t][1];
      var pct = Math.round(r / n * 100);
      segHtml +=
        '<div class="report-seg">' +
          '<span class="report-seg-name">' + tnames[t] + '</span>' +
          '<span class="report-seg-bar"><i style="width:' + pct + '%"></i></span>' +
          '<span class="report-seg-val">' + r + '/' + n + '</span>' +
        '</div>';
    });
    if (segHtml) {
      var seg = document.createElement('div');
      seg.className = 'report-card';
      seg.innerHTML = '<div class="report-h">题型分布</div>' + segHtml;
      list.appendChild(seg);
    }

    /* 4. 答题卡 */
    var sheet = document.createElement('div');
    sheet.className = 'report-card';
    sheet.innerHTML =
      '<div class="report-h">答题卡' +
        '<span class="report-legend">' +
          '<i class="lg lg--todo"></i>未答' +
          '<i class="lg lg--ok"></i>答对' +
          '<i class="lg lg--bad"></i>答错' +
        '</span>' +
      '</div>' +
      '<div class="report-sheet" id="report-sheet"></div>';
    list.appendChild(sheet);

    var grid = sheet.querySelector('#report-sheet');
    questions.forEach(function (q, i) {
      var mine = answers[i] || [];
      var cls = !mine.length ? 'todo' : (okFlags[i] ? 'ok' : 'bad');
      var b = document.createElement('button');
      b.className = 'rs-dot rs-dot--' + cls;
      b.textContent = i + 1;
      b.addEventListener('click', function () {
        browseAnalysis(false, i);
      });
      grid.appendChild(b);
    });
  }

  function resultBack() {
    state.paper = null;
    if (state.resultFrom === 'settings') {
      renderSettings();
      showScreen('settings');
      return;
    }
    refreshHome();
    showScreen('home');
  }

  /**
   * 交卷后逐题看解析：只读浏览，复用答题页的排版。
   * onlyWrong = true 时只列本次做错/未作答的题。
   */
  function browseAnalysis(onlyWrong, startAt) {
    var qs = [], ans = [];
    state.questions.forEach(function (q, i) {
      var mine = state.answers[i] || [];
      if (onlyWrong && isCorrect(q, mine)) return;
      qs.push(q);
      ans.push(mine);
    });
    if (!qs.length) {
      alert(onlyWrong ? '本次没有错题，全部答对了。' : '本次没有题目。');
      return;
    }

    var prevQuestions = state.questions;
    var prevAnswers = state.answers;
    var prevMode = state.mode;

    state.paper = null;
    closeSheet();
    launch(qs, prevMode);
    state.questions = qs;
    state.answers = ans;
    state.revealed = {};
    qs.forEach(function (_, i) { state.revealed[i] = true; });
    state.recite = true;
    state.browse = true;
    state.prev = { questions: prevQuestions, answers: prevAnswers, mode: prevMode };
    $('quiz-title').textContent = onlyWrong ? '错题解析' : '全部解析';
    $('quiz-timer').textContent = fmtTime(state.elapsed);
    $('screen-quiz').classList.add('is-browse');
    $('btn-submit').hidden = true;
    renderQuiz();

    if (typeof startAt === 'number' && startAt >= 0 && startAt < qs.length) {
      goTo(startAt);
    }
  }

  function leaveBrowse() {
    var p = state.prev;
    state.browse = false;
    state.prev = null;
    state.revealed = {};
    state.excluded = {};
    state.recite = false;
    $('screen-quiz').classList.remove('is-browse');
    $('btn-submit').hidden = false;
    if (p) {
      state.questions = p.questions;
      state.answers = p.answers;
      state.mode = p.mode;
    }
    stopTimer();
    showScreen('result');
  }

  /** 从练习历史点进来，用结果页的样式回看这一轮的题目与解析。 */
  function showHistoryDetail(rec) {
    var qs = [], ans = [], missing = 0;

    (rec.items || []).forEach(function (it) {
      var q = Store.findQuestion(it.bank, it.id);
      if (!q) { missing++; return; }
      qs.push(q);
      ans.push(it.mine || []);
    });

    if (!qs.length) {
      window.alert('这一轮练习的题目已不在当前题库中，无法回看。');
      return;
    }

    state.resultFrom = 'settings';
    state.questions = qs;
    state.answers = ans;

    renderReport(qs, ans, {
      elapsed: rec.elapsed,
      note: fmtDate(new Date(rec.at)) + ' · ' + (rec.title || '练习') +
        (missing ? ('　（' + missing + ' 题已不在当前题库中）') : '')
    });
    showScreen('result');
  }

  function practiceWrongOnly() {
    var qs = state.questions.filter(function (q, i) {
      return !isCorrect(q, state.answers[i]);
    });
    if (!qs.length) return;
    launch(qs, 'wrong');
  }

  function renderCard(q, i, answers) {
    var mine = (answers || state.answers)[i] || [];
    var ok = isCorrect(q, mine);

    var card = document.createElement('div');
    card.className = 'rc';

    var head = document.createElement('div');
    head.className = 'rc-head';
    head.innerHTML = '<span class="rc-no"></span>' +
      '<span class="rc-badge ' + (ok ? 'ok' : 'bad') + '">' + (ok ? '正确' : '错误') + '</span>' +
      '<span class="rc-tag"></span>';
    head.querySelector('.rc-no').textContent = '第 ' + (i + 1) + ' 题';
    head.querySelector('.rc-tag').textContent = TYPE_LABEL[q.type] || '';
    card.appendChild(head);

    var stem = document.createElement('div');
    stem.className = 'rc-stem';
    stem.textContent = q.stem;
    card.appendChild(stem);

    var opts = document.createElement('div');
    opts.className = 'q-options';
    q.options.forEach(function (opt) {
      var el = document.createElement('div');
      var cls = 'opt';
      if (q.answer.indexOf(opt.key) >= 0) cls += ' is-right';
      else if (mine.indexOf(opt.key) >= 0) cls += ' is-wrong';
      el.className = cls;
      el.innerHTML = '<span class="opt-key"></span><span class="opt-text"></span>';
      el.querySelector('.opt-key').textContent = opt.key;
      el.querySelector('.opt-text').textContent = opt.text;
      opts.appendChild(el);
    });
    card.appendChild(opts);

    var cmp = document.createElement('div');
    cmp.className = 'rc-compare';
    cmp.innerHTML = '正确答案：<b class="ok"></b><span>你的答案：<b class="' + (ok ? 'ok' : 'bad') + '"></b></span>';
    var bs = cmp.querySelectorAll('b');
    bs[0].textContent = q.answer.join('');
    bs[1].textContent = mine.length ? mine.join('') : '未作答';
    card.appendChild(cmp);

    if (q.analysis) {
      var ana = document.createElement('div');
      ana.className = 'rc-analysis';
      var lab = document.createElement('span');
      lab.className = 'rc-analysis-label';
      lab.textContent = '解析';
      ana.appendChild(lab);
      ana.appendChild(document.createTextNode('\n' + q.analysis));
      card.appendChild(ana);
    }

    return card;
  }

  /* ---------------- 设置页 ---------------- */

  function renderStats() {
    var s = Store.stats();
    var done = 0, right = 0;
    ['single', 'multiple', 'judge'].forEach(function (t) {
      done += s[t].done;
      right += s[t].right;
    });

    var pct = done ? Math.round(right / done * 100) : null;
    $('stat-total-pct').textContent = pct === null ? '—' : pct + '%';
    $('stat-total-label').textContent = done
      ? ('总正确率 · 共做 ' + done + ' 题，做对 ' + right + ' 题')
      : '还没有练习记录';
    $('stat-total-sub').textContent = done
      ? '按题目累计，重复练习会重复计入'
      : '做完一套题后这里会显示统计';

    var rows = $('stat-rows');
    rows.innerHTML = '';
    ['single', 'multiple', 'judge'].forEach(function (t) {
      var d = s[t];
      var p = d.done ? Math.round(d.right / d.done * 100) : 0;
      var row = document.createElement('div');
      row.className = 'stat-row';
      row.innerHTML =
        '<span class="stat-row-name"></span>' +
        '<span class="stat-bar"><i></i></span>' +
        '<b class="stat-row-pct"></b>' +
        '<em class="stat-row-num"></em>';
      row.querySelector('.stat-row-name').textContent = TYPE_LABEL[t];
      row.querySelector('.stat-bar i').style.width = p + '%';
      row.querySelector('.stat-row-pct').textContent = d.done ? p + '%' : '—';
      row.querySelector('.stat-row-num').textContent = d.right + '/' + d.done;
      rows.appendChild(row);
    });

    var tt = Store.totalTime();
    $('stat-total-time').textContent = tt > 0 ? fmtDuration(tt) : '—';
    $('stat-time-sub').textContent = tt > 0
      ? ('累计 ' + Store.history().length + ' 次练习的用时')
      : '做完练习后这里会累计';
  }

  function renderBanks() {
    var banks = Store.banks();
    var sel = Store.selectedIds();
    var list = $('bank-list');
    list.innerHTML = '';

    banks.forEach(function (b) {
      var c = countBankAll(b);
      var on = sel.indexOf(b.id) >= 0;

      var row = document.createElement('div');
      row.className = 'bank-row' + (on ? ' is-on' : '');
      row.innerHTML =
        '<label class="bank-check"><input type="checkbox"><span class="bank-name"></span></label>' +
        '<span class="bank-meta"></span>' +
        (b.builtin ? '' : '<button class="bank-del" title="删除题库">✕</button>');

      var cb = row.querySelector('input');
      cb.checked = on;
      row.querySelector('.bank-name').textContent = b.name + (b.builtin ? '（内置）' : '');

      var parts = [
        '判' + c.judge,
        '单' + c.single,
        '多' + c.multiple
      ];
      if (c.caseCount) parts.push('案例 ' + c.caseCount + ' 组（' + c.case + ' 小题）');
      row.querySelector('.bank-meta').textContent =
        c.total + ' 题 · ' + parts.join(' · ');

      cb.addEventListener('change', function () {
        var nextSel = Store.selectedIds().slice();
        var at = nextSel.indexOf(b.id);
        if (this.checked) { if (at < 0) nextSel.push(b.id); }
        else if (at >= 0) { nextSel.splice(at, 1); }

        if (!nextSel.length) {
          this.checked = true;
          alert('至少要保留一个题库作为练习范围。');
          return;
        }
        Store.setSelected(nextSel);
        renderBanks();
        refreshHome();
      });

      var delBtn = row.querySelector('.bank-del');
      if (delBtn) delBtn.addEventListener('click', function () {
        if (banks.length <= 1) { alert('至少要保留一个题库。'); return; }
        if (!window.confirm('删除题库「' + b.name + '」？该题库的题目将不再出现在练习中。')) return;
        Store.removeBank(b.id);
        renderBanks();
        refreshHome();
      });

      list.appendChild(row);
    });
  }

  function renderHistory() {
    var h = Store.history();
    var list = $('history-list');
    list.innerHTML = '';

    if (!h.length) {
      list.innerHTML = '<div class="empty-tip">还没有练习记录</div>';
      return;
    }

    h.forEach(function (r) {
      var pct = r.total ? Math.round(r.right / r.total * 100) : 0;
      var row = document.createElement('div');
      row.className = 'history-row is-clickable';
      row.innerHTML =
        '<div class="history-main">' +
          '<div class="history-title"></div>' +
          '<div class="history-sub"></div>' +
        '</div>' +
        '<div class="history-pct"></div>' +
        '<span class="history-arrow">›</span>' +
        '<button class="history-del" title="删除这条记录">✕</button>';

      row.querySelector('.history-title').textContent = r.title;
      row.querySelector('.history-sub').textContent =
        fmtDate(new Date(r.at)) + ' · 共' + r.total + '道 · 做对' + r.right + '道 · 用时' + fmtTime(r.elapsed);
      row.querySelector('.history-pct').textContent = pct + '%';

      var delBtn = row.querySelector('.history-del');
      row.addEventListener('click', function (e) {
        if (e.target === delBtn) return;
        showHistoryDetail(r);
      });
      delBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        Store.removeHistory(r.id);
        renderHistory();
      });

      list.appendChild(row);
    });
  }

  function renderPrefs() {
    var s = Store.settings();
    $('opt-autonext').checked = s.autoNext;
    $('opt-swipe').checked = s.swipe;
  }

  /* 主页「做题模式 / 背题模式」分段控件 */
  function refreshReciteSeg() {
    var on = !!Store.settings().recite;
    $$('#recite-seg .seg-btn').forEach(function (b) {
      b.classList.toggle('is-active', (b.dataset.recite === '1') === on);
    });
  }

  function renderSettings() {
    renderStats();
    renderBanks();
    renderBackupStat();
    renderHistory();
    renderPrefs();
  }

  /* ---------------- 数据备份 / 跨设备同步 ----------------
   * 手机和电脑的数据各自存在本机 localStorage，浏览器之间不会自动同步。
   * 导出成一份 JSON 带到另一台设备，「合并导入」或「覆盖导入」即可。
   * -------------------------------------------------- */
  var backupMode = 'merge';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function backupFileName() {
    var d = new Date();
    return '刷题备份-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) +
      '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + '.json';
  }

  function backupText() { return JSON.stringify(Store.exportAll()); }

  function renderBackupStat() {
    var el = $('backup-stat');
    if (!el) return;
    var s = Store.backupStat();
    el.innerHTML = '本机：错题 <b>' + s.wrong + '</b> · 收藏 <b>' + s.favorites + '</b>' +
      ' · 历史 <b>' + s.history + '</b> 条 · 套卷 <b>' + s.papers + '</b> 套' +
      ' · 导入题库 <b>' + s.banks + '</b> 个 · 已做 <b>' + s.seen + '</b> 题' +
      ' · 用时 <b>' + fmtDuration(s.totalTime) + '</b>';
  }

  function showBackupText(text) {
    var ta = $('backup-text');
    if (!ta) return;
    ta.hidden = false;
    ta.value = text;
    var btn = $('btn-backup-paste');
    if (btn) btn.hidden = false;
  }

  function exportBackup() {
    var text = backupText();
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = backupFileName();
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 2000);
      alert('已导出 ' + backupFileName() + '\n（iPhone 上会存进「文件」App 的下载目录）');
    } catch (e) {
      showBackupText(text);
      alert('这台设备不支持直接下载，备份文本已填到下面，手动复制即可。');
    }
  }

  function copyBackup() {
    var text = backupText();
    showBackupText(text);
    var ta = $('backup-text');
    if (ta) { ta.focus(); ta.select(); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        alert('备份文本已复制，粘到微信/备忘录/邮件里发到另一台设备即可。');
      }, function () {
        alert('备份文本已选中，长按「拷贝」即可。');
      });
    } else {
      try { document.execCommand('copy'); alert('备份文本已复制。'); }
      catch (e) { alert('备份文本已选中，长按「拷贝」即可。'); }
    }
  }

  function applyBackup(text, mode) {
    var payload;
    try { payload = JSON.parse(String(text == null ? '' : text).trim()); }
    catch (e) { alert('这段内容不是合法的 JSON，确认复制完整了吗？'); return false; }
    var src = (payload && payload.data) ? payload.data : payload;
    if (!src || typeof src !== 'object') { alert('备份内容无法识别。'); return false; }

    var when = (payload && payload.exportedAt) ? fmtDate(new Date(payload.exportedAt)) : '未知时间';
    var msg = (mode === 'replace')
      ? '覆盖导入：用备份里的错题、收藏、历史、正确率、用时、套卷和导入题库替换本机。\n备份时间：' + when + '\n确定继续？'
      : '合并导入：把备份里的记录并进本机（错题/收藏/历史取并集，重复导入不会翻倍）。\n备份时间：' + when + '\n确定继续？';
    if (!window.confirm(msg)) return false;

    try { Store.importAll(payload, mode); }
    catch (e) { alert('导入失败：' + (e && e.message ? e.message : e)); return false; }

    resetScopeCache();
    refreshHome();
    renderSettings();

    var s = Store.backupStat();
    alert((mode === 'replace' ? '已覆盖导入。' : '已合并导入。') +
      '\n现在本机：错题 ' + s.wrong + ' 道、收藏 ' + s.favorites + ' 道、历史 ' + s.history +
      ' 条、套卷 ' + s.papers + ' 套、导入题库 ' + s.banks + ' 个。');
    return true;
  }

  function readBackupFile(file, mode) {
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () { applyBackup(fr.result, mode); };
    fr.onerror = function () { alert('读取文件失败，改用「复制备份文本」的方式试试。'); };
    fr.readAsText(file);
  }

  function bindBackup() {
    var ex = $('btn-backup-export');
    if (ex) ex.addEventListener('click', exportBackup);

    var cp = $('btn-backup-copy');
    if (cp) cp.addEventListener('click', copyBackup);

    var file = $('file-backup');
    var pick = function (mode) {
      backupMode = mode;
      if (file) file.click();
    };
    var mg = $('btn-backup-merge');
    if (mg) mg.addEventListener('click', function () { pick('merge'); });
    var rp = $('btn-backup-replace');
    if (rp) rp.addEventListener('click', function () { pick('replace'); });

    if (file) file.addEventListener('change', function () {
      readBackupFile(file.files && file.files[0], backupMode);
      file.value = '';
    });

    var paste = $('btn-backup-paste');
    if (paste) paste.addEventListener('click', function () {
      var ta = $('backup-text');
      applyBackup(ta ? ta.value : '', backupMode);
    });
  }

  /* ---------------- 题库导入 ---------------- */

  function splitCSVLine(line) {
    var out = [], cur = '', inQ = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (inQ) {
        if (c === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = false;
        } else cur += c;
      } else {
        if (c === '"') inQ = true;
        else if (c === ',' || c === '\t') { out.push(cur); cur = ''; }
        else cur += c;
      }
    }
    out.push(cur);
    return out;
  }

  function findCol(head, names) {
    for (var i = 0; i < head.length; i++) {
      var h = String(head[i]).trim().toLowerCase().replace(/\s/g, '');
      for (var j = 0; j < names.length; j++) {
        if (h === names[j].toLowerCase()) return i;
      }
    }
    return -1;
  }

  function parseCSV(text) {
    var lines = text.replace(/\r\n?/g, '\n').split('\n').filter(function (l) { return l.trim(); });
    if (lines.length < 2) return [];
    var rows = lines.map(splitCSVLine);
    var head = rows[0];

    var idx = {
      stem: findCol(head, ['题干', '题目', '问题', 'stem', 'question', 'title', 'content']),
      a: findCol(head, ['选项a', 'a', '选项1', 'optiona', '选项一']),
      b: findCol(head, ['选项b', 'b', '选项2', 'optionb', '选项二']),
      c: findCol(head, ['选项c', 'c', '选项3', 'optionc', '选项三']),
      d: findCol(head, ['选项d', 'd', '选项4', 'optiond', '选项四']),
      e: findCol(head, ['选项e', 'e', '选项5', 'optione', '选项五']),
      f: findCol(head, ['选项f', 'f', '选项6', 'optionf', '选项六']),
      answer: findCol(head, ['答案', '正确答案', 'answer', 'correct', 'key']),
      analysis: findCol(head, ['解析', '解释', 'analysis', 'explain', 'explanation']),
      type: findCol(head, ['题型', '类型', 'type'])
    };
    if (idx.stem < 0 || idx.answer < 0) throw new Error('CSV 至少需要「题干」和「答案」两列');

    var out = [];
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r || !r[idx.stem] || !String(r[idx.stem]).trim()) continue;

      var opts = [];
      ['a', 'b', 'c', 'd', 'e', 'f'].forEach(function (k, j) {
        var ci = idx[k];
        if (ci >= 0 && r[ci] !== undefined && String(r[ci]).trim()) {
          opts.push({ key: String.fromCharCode(65 + j), text: String(r[ci]).trim() });
        }
      });
      if (opts.length < 2) continue;

      out.push({
        type: idx.type >= 0 ? String(r[idx.type] || '').trim() : '',
        stem: String(r[idx.stem]).trim(),
        options: opts,
        answer: String(r[idx.answer] || '').trim(),
        analysis: idx.analysis >= 0 ? String(r[idx.analysis] || '').trim() : ''
      });
    }
    return out;
  }

  function extractQuestions(data, fileName) {
    var name = fileName.replace(/\.(json|csv|txt)$/i, '');

    if (Array.isArray(data)) return { name: name, list: data };

    if (data && typeof data === 'object') {
      if (Array.isArray(data.questions)) return { name: data.name || name, list: data.questions };
      if (Array.isArray(data.data))      return { name: data.name || name, list: data.data };
      if (Array.isArray(data.list))      return { name: data.name || name, list: data.list };
      if (Array.isArray(data.items))     return { name: data.name || name, list: data.items };

      // { "1": {...}, "2": {...} }
      var vals = Object.keys(data).map(function (k) { return data[k]; })
                       .filter(function (v) { return v && typeof v === 'object'; });
      if (vals.length) return { name: name, list: vals };
    }
    return null;
  }

  function bindImport() {
    $('file-import').addEventListener('change', function () {
      var f = this.files && this.files[0];
      this.value = '';
      if (!f) return;

      var reader = new FileReader();
      reader.onload = function () {
        try {
          var text = String(reader.result || '');
          var picked;

          if (/\.csv$/i.test(f.name)) {
            picked = { name: f.name.replace(/\.csv$/i, ''), list: parseCSV(text) };
          } else {
            picked = extractQuestions(JSON.parse(text), f.name);
          }
          if (!picked) throw new Error('无法识别的文件结构，请检查 JSON 是否包含题目数组');

          var norm = Store.normalizeQuestions(picked.list);
          if (!norm.length) throw new Error('没有解析出有效题目（检查题干、选项、答案字段是否齐全）');

          var b = Store.addBank(picked.name, norm);
          var sel = Store.selectedIds().slice();
          if (sel.indexOf(b.id) < 0) sel.push(b.id);
          Store.setSelected(sel);

          renderBanks();
          refreshHome();
          alert('导入成功：' + b.name + '，共 ' + norm.length + ' 题，已加入练习范围。');
        } catch (err) {
          alert('导入失败：' + (err && err.message ? err.message : err));
        }
      };
      reader.readAsText(f, 'utf-8');
    });
  }

  /* ---------------- 事件绑定 ---------------- */

  function bind() {
    $$('.mode-card').forEach(function (el) {
      el.addEventListener('click', function () { setMode(el.dataset.mode); });
    });

    $('count-range').addEventListener('input', function () { setCount(this.value); });
    $('count-input').addEventListener('input', function () {
      var v = this.value.replace(/\D/g, '');
      this.value = v;
      if (v !== '') setCount(v);
    });
    $('count-input').addEventListener('blur', function () { setCount(this.value || 10); });

    Array.prototype.forEach.call($('count-presets').children, function (el) {
      el.addEventListener('click', function () { setCount(el.dataset.count); });
    });

    $('btn-start').addEventListener('click', startQuiz);

    $('btn-resume-go').addEventListener('click', resumeQuiz);
    $('btn-resume-drop').addEventListener('click', function () {
      if (window.confirm('放弃这次未完成的练习？')) {
        Store.clearResume();
        refreshResumeBar();
      }
    });

    $('btn-quit').addEventListener('click', function () {
      if (state.browse) { leaveBrowse(); return; }
      if (window.confirm('退出本次练习？进度会保留，可从首页继续。')) {
        clearAutoNext();
        saveResume();
        stopTimer();
        closeSheet();
        refreshHome();
        showScreen('home');
      }
    });
    $('btn-prev').addEventListener('click', function () { goTo(state.current - 1, -1); });
    $('btn-next').addEventListener('click', next);
    $('btn-fav').addEventListener('click', function () {
      var q = state.questions[state.current];
      if (!q) return;
      var on = Store.toggleFavorite(q);
      $('btn-fav').classList.toggle('is-on', on);
      refreshFavCard();
    });
    $('btn-all-ana').addEventListener('click', function () { browseAnalysis(false); });
    $('btn-wrong-ana').addEventListener('click', function () { browseAnalysis(true); });
    $('btn-sheet').addEventListener('click', openSheet);
    $('btn-sheet-close').addEventListener('click', closeSheet);
    $('sheet-mask').addEventListener('click', closeSheet);
    $('btn-submit').addEventListener('click', confirmSubmit);

    $('btn-result-back').addEventListener('click', resultBack);

    /* 套题选择页 */
    $('btn-paper-back').addEventListener('click', function () {
      refreshHome();
      showScreen('home');
    });
    $('btn-paper-save').addEventListener('click', saveCustomPaperFromForm);
  $('btn-paper-start').addEventListener('click', startCustomPaper);
    $('paper-bank').addEventListener('change', updatePaperHint);
    ['paper-judge', 'paper-single', 'paper-multiple', 'paper-case', 'paper-limit'].forEach(function (id) {
      $(id).addEventListener('input', updatePaperHint);
      $(id).addEventListener('change', updatePaperHint);
    });

    /* 案例材料展开 / 收起 */
    $('case-toggle').addEventListener('click', function () {
      state.caseOpen = !state.caseOpen;
      var box = $('case-box');
      box.classList.toggle('is-collapsed', !state.caseOpen);
      this.textContent = state.caseOpen ? '收起' : '展开';
    });

    /* 设置页 */
    $('btn-settings').addEventListener('click', function () { renderSettings(); showScreen('settings'); });
    $('btn-settings-back').addEventListener('click', function () { refreshHome(); showScreen('home'); });
    $('btn-clear-history').addEventListener('click', function () {
      if (!Store.history().length) return;
      if (window.confirm('清空全部练习历史？正确率统计不受影响。')) {
        Store.clearHistory();
        renderHistory();
      }
    });
    $('opt-autonext').addEventListener('change', function () { Store.setSetting('autoNext', this.checked); });
    $('opt-swipe').addEventListener('change', function () { Store.setSetting('swipe', this.checked); });

    $$('#recite-seg .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        Store.setSetting('recite', b.dataset.recite === '1');
        refreshReciteSeg();
      });
    });

    bindImport();
    bindBackup();
    bindSwipe();

    window.addEventListener('pagehide', saveResume);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') saveResume();
    });
  }

  /* ---------------- 版本号 ----------------
   * APK 里 MainActivity 通过 addJavascriptInterface 注入了 window.QuizApp，
   * 网页版（浏览器直开）没有这个对象，那一行就不显示。
   * -------------------------------------------- */
  function paintVersion() {
    var el = $('app-version');
    if (!el) return;
    var txt = '';
    try {
      if (window.QuizApp && typeof window.QuizApp.version === 'function') {
        txt = '版本 ' + window.QuizApp.version();
      }
    } catch (e) { txt = ''; }
    el.textContent = txt;
    el.hidden = !txt;
  }

  /* ---------------- 启动 ---------------- */

  document.addEventListener('DOMContentLoaded', function () {
    Store.banks();          // 首次运行时落地内置题库
    refreshHome();          // 内部会按当前题库隐藏空题型，并把 state.mode 修正到可用题型
    setMode(state.mode);
    setCount(state.count || 10);
    bind();
    paintVersion();
  });
})();
