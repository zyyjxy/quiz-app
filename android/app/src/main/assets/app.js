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
    wrong: '错题重练'
  };
  var MODES = ['single', 'multiple', 'judge', 'random'];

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
    resultFrom: 'home'        // 'home' = 交卷后 | 'settings' = 从练习历史点进来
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
    var done = { single: 0, multiple: 0, judge: 0, random: 0 };
    var total = { single: 0, multiple: 0, judge: 0, random: 0 };

    qs.forEach(function (q) {
      if (total[q.type] === undefined) return;
      total[q.type]++;
      total.random++;
      if (correctMap[Store.seenKey(q)]) {
        done[q.type]++;
        done.random++;
      }
    });

    MODES.forEach(function (m) {
      var el = document.querySelector('[data-progress="' + m + '"]');
      if (!el) return;
      el.innerHTML = '<b>' + done[m] + '</b>/' + total[m];
    });
  }

  function refreshWrongCard() {
    var n = Store.wrong().length;
    var card = $('mode-wrong');
    $('wrong-count').textContent = n;
    card.classList.toggle('is-empty', n === 0);
    $('wrong-desc').textContent = n
      ? '答错的题会自动收录，可专项重练'
      : '暂无错题，答错的题会自动收录';
  }

  function refreshHome() {
    refreshBankStat();
    refreshProgress();
    refreshWrongCard();
    refreshResumeBar();
  }

  function setMode(mode) {
    state.mode = mode;
    $$('.mode-card').forEach(function (c) {
      c.classList.toggle('selected', c.dataset.mode === mode);
    });
  }

  function setCount(n) {
    n = Math.round(Number(n));
    if (!isFinite(n)) n = 10;
    n = Math.min(100, Math.max(1, n));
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
      savedAt: Date.now()
    });
  }

  function loadResume() {
    var d = Store.resume();
    if (!d || !Array.isArray(d.keys) || !d.keys.length) return null;

    var map = {};
    Store.activeQuestions().forEach(function (q) { map[Store.seenKey(q)] = q; });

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
    $('resume-meta').textContent =
      (MODE_LABEL[d.mode] || '练习') + ' · 已答 ' + answered + '/' + d.questions.length +
      ' · 用时 ' + fmtTime(d.elapsed);
    bar.hidden = false;
  }

  function resumeQuiz() {
    var d = loadResume();
    if (!d) { refreshResumeBar(); return; }
    state.mode = d.mode;
    state.questions = d.questions;
    state.answers = d.answers;
    state.current = Math.min(d.current || 0, d.questions.length - 1);
    state.elapsed = d.elapsed || 0;
    state.finished = false;

    $('quiz-title').textContent = MODE_LABEL[state.mode] || '练习';
    $('quiz-timer').textContent = fmtTime(state.elapsed);
    renderQuiz();
    showScreen('quiz');
    startTimer();
  }

  /* ---------------- 抽题 ---------------- */

  function poolOf(mode) {
    if (mode === 'wrong') {
      var wrongKeys = Store.wrong();
      return Store.activeQuestions().filter(function (q) {
        return wrongKeys.indexOf(Store.seenKey(q)) >= 0;
      });
    }
    var all = Store.activeQuestions();
    if (mode === 'random') return all;
    return all.filter(function (q) { return q.type === mode; });
  }

  function pickQuestions(mode, count) {
    var pool = poolOf(mode);
    if (!pool.length) return [];
    if (mode === 'wrong') return shuffle(pool).slice(0, count);   // 错题本有多少练多少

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
    if (state.mode === 'wrong' && !poolOf('wrong').length) {
      alert('错题本还是空的，先做几道题吧。');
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
    state.mode = mode;

    $('quiz-title').textContent = MODE_LABEL[mode] || '练习';
    $('quiz-timer').textContent = fmtTime(state.elapsed);
    renderQuiz();
    showScreen('quiz');
    startTimer();
  }

  function startTimer() {
    stopTimer();
    state.timer = setInterval(function () {
      state.elapsed++;
      $('quiz-timer').textContent = fmtTime(state.elapsed);
    }, 1000);
  }

  function stopTimer() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
  }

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

    $('q-stem').textContent = q.stem;

    var picked = state.answers[i];
    var box = $('q-options');
    box.innerHTML = '';

    q.options.forEach(function (opt) {
      var el = document.createElement('div');
      el.className = 'opt' + (picked.indexOf(opt.key) >= 0 ? ' is-picked' : '');
      el.dataset.key = opt.key;
      el.innerHTML = '<span class="opt-key"></span><span class="opt-text"></span>';
      el.querySelector('.opt-key').textContent = opt.key;
      el.querySelector('.opt-text').textContent = opt.text;
      el.addEventListener('click', function () { choose(opt.key); });
      box.appendChild(el);
    });

    /* 多选题：给一个「确定」按钮 */
    var hint = $('q-hint');
    hint.innerHTML = '';
    if (q.type === 'multiple') {
      var ok = document.createElement('button');
      ok.className = 'btn btn--primary btn--sm';
      ok.textContent = (i === total - 1) ? '交卷' : '确定';
      ok.disabled = picked.length === 0;
      ok.addEventListener('click', next);
      hint.appendChild(ok);
      var tip = document.createElement('span');
      tip.className = 'q-hint-text';
      tip.textContent = '多选题选完后点「' + ok.textContent + '」';
      hint.appendChild(tip);
    }

    $('btn-prev').disabled = (i === 0);
    $('btn-next').textContent = (i === total - 1) ? '交卷' : '下一题';

    if (fx) slideFx(fx);
    $('quiz-scroll').scrollTop = 0;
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
    renderQuiz();
    saveResume();
    scheduleAutoNext();
  }

  function scheduleAutoNext() {
    clearAutoNext();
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
    if (state.current === state.questions.length - 1) { confirmSubmit(); return; }
    goTo(state.current + 1, 1);
  }

  function confirmSubmit() {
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
      title: (MODE_LABEL[state.mode] || '练习') + '（' + scopeNames + '）',
      total: total,
      right: correct,
      elapsed: state.elapsed,
      types: countByType(state.questions),
      items: items
    });

    $('result-correct').textContent = correct;
    $('result-total').textContent = total;
    $('result-rate').textContent = Math.round(correct / total * 100) + '%';
    $('result-time').textContent = fmtTime(state.elapsed);

    var note = $('result-wrong-note');
    note.textContent = wrongCount > 0
      ? ('本次 ' + wrongCount + ' 道错题已收录错题本（当前共 ' + wrongKeys.length + ' 题）')
      : '全部答对，错题本已同步更新';
    note.hidden = false;

    renderResultList(state.questions, state.answers);

    refreshHome();
    showScreen('result');
  }

  /** 把题目 + 用户答案渲染进结果页列表。 */
  function renderResultList(questions, answers) {
    var list = $('result-list');
    list.innerHTML = '';
    questions.forEach(function (q, i) {
      list.appendChild(renderCard(q, i, answers));
    });
  }

  function resultBack() {
    if (state.resultFrom === 'settings') {
      renderSettings();
      showScreen('settings');
      return;
    }
    refreshHome();
    showScreen('home');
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

    var correct = 0;
    qs.forEach(function (q, i) { if (isCorrect(q, ans[i])) correct++; });

    state.resultFrom = 'settings';
    state.questions = qs;
    state.answers = ans;

    $('result-correct').textContent = correct;
    $('result-total').textContent = qs.length;
    $('result-rate').textContent = Math.round(correct / qs.length * 100) + '%';
    $('result-time').textContent = fmtTime(rec.elapsed);

    var note = $('result-wrong-note');
    note.textContent = fmtDate(new Date(rec.at)) + ' · ' + (rec.title || '练习') +
      (missing ? ('　（' + missing + ' 题已不在当前题库中）') : '');
    note.hidden = false;

    renderResultList(qs, ans);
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
      var c = countByType(b.questions);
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
      row.querySelector('.bank-meta').textContent =
        b.questions.length + ' 题 · 单' + c.single + ' 多' + c.multiple + ' 判' + c.judge;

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

  function renderSettings() {
    renderStats();
    renderBanks();
    renderHistory();
    renderPrefs();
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
      if (window.confirm('退出本次练习？进度会保留，可从首页继续。')) {
        clearAutoNext();
        saveResume();
        stopTimer();
        refreshHome();
        showScreen('home');
      }
    });
    $('btn-prev').addEventListener('click', function () { goTo(state.current - 1, -1); });
    $('btn-next').addEventListener('click', next);
    $('btn-sheet').addEventListener('click', openSheet);
    $('btn-sheet-close').addEventListener('click', closeSheet);
    $('sheet-mask').addEventListener('click', closeSheet);
    $('btn-submit').addEventListener('click', confirmSubmit);

    $('btn-result-back').addEventListener('click', resultBack);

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

    bindImport();
    bindSwipe();

    window.addEventListener('pagehide', saveResume);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') saveResume();
    });
  }

  /* ---------------- 启动 ---------------- */

  document.addEventListener('DOMContentLoaded', function () {
    Store.banks();          // 首次运行时落地内置题库
    refreshHome();
    setMode('single');
    setCount(10);
    bind();
  });
})();
