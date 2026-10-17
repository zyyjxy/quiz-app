/* ============================================================
 * 数据层 —— 题库 / 做过记录 / 正确率统计 / 练习历史 / 设置
 * 所有持久化都走 localStorage，键名统一带 v2 后缀
 * ============================================================ */
(function (global) {
  'use strict';

  var K = {
    banks:    'quiz.banks.v2',
    sel:      'quiz.bankSel.v2',
    seen:     'quiz.seen.v2',
    correct:  'quiz.correct.v2',
    totalTime:'quiz.totalTime.v2',
    stats:    'quiz.stats.v2',
    history:  'quiz.history.v2',
    settings: 'quiz.settings.v2',
    wrong:    'quiz.wrong.v2',
    resume:   'quiz.resume.v2'
  };

  var MAX_HISTORY = 200;

  /* ---------------- 基础读写 ---------------- */

  function read(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return (v === null || v === undefined) ? fallback : v;
    } catch (e) { return fallback; }
  }

  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------------- 题目规范化 ----------------
   * 兼容多种导入格式：
   *   type:   single | multiple | judge（缺失时按答案个数推断）
   *   options: [{key,text}] | ['a','b'] | {A:'a',B:'b'}
   *   answer:  ['B'] | 'B' | 'B,C' | 'BC' | 1/0（判断题）
   *   中文键名：题干/题目/问题、选项、答案、解析/解释
   * -------------------------------------------- */
  function normalizeQuestions(list) {
    var out = [];

    (list || []).forEach(function (raw, i) {
      if (!raw || typeof raw !== 'object') return;

      /* --- 选项 --- */
      var src = raw.options !== undefined ? raw.options
              : raw.opts !== undefined ? raw.opts
              : raw.choices !== undefined ? raw.choices
              : raw['选项'] !== undefined ? raw['选项'] : [];
      var opts = [];
      if (Array.isArray(src)) {
        opts = src.map(function (o, j) {
          var dk = String.fromCharCode(65 + j);
          if (typeof o === 'string') return { key: dk, text: o };
          if (!o || typeof o !== 'object') return { key: dk, text: String(o == null ? '' : o) };
          return {
            key: String(o.key || o.k || o.label || o['键'] || dk).toUpperCase(),
            text: String(o.text || o.t || o.value || o.content || o['内容'] || '')
          };
        });
      } else if (src && typeof src === 'object') {
        opts = Object.keys(src).map(function (k) {
          return { key: String(k).toUpperCase(), text: String(src[k]) };
        });
      }

      /* --- 答案 --- */
      var a = raw.answer !== undefined ? raw.answer
            : raw.answers !== undefined ? raw.answers
            : raw.correct !== undefined ? raw.correct
            : raw['答案'] !== undefined ? raw['答案'] : '';
      var ans;
      if (Array.isArray(a)) {
        ans = a.map(String);
      } else if (typeof a === 'number') {
        ans = [a === 1 ? 'A' : 'B'];
      } else {
        var s = String(a).trim();
        // 'BC' / 'B,C' / 'B C' / 'B、C' 都能拆
        ans = /^[A-Za-z]{2,}$/.test(s) ? s.split('') : s.split(/[,，、\s|/]+/);
      }
      ans = ans.map(function (x) {
        var t = String(x).trim();
        var u = t.toUpperCase();
        // 中文 / 符号形式的判断答案先归一，否则会被下面的字符集过滤掉
        if (t === '对' || t === '正确' || t === '是' || t === '√' ||
            u === 'T' || u === 'TRUE' || u === 'Y') return 'A';
        if (t === '错' || t === '错误' || t === '否' || t === '×' ||
            u === 'F' || u === 'FALSE' || u === 'N') return 'B';
        return u;
      }).filter(function (x) { return x && /^[A-Z0-9]+$/.test(x); });

      /* --- 题型 --- */
      var type = String(raw.type || raw['题型'] || '').toLowerCase();
      if (type !== 'single' && type !== 'multiple' && type !== 'judge') {
        var rawType = String(raw.type || raw['题型'] || '');
        if (/判断|对错/.test(rawType)) type = 'judge';
        else if (/多选|多项/.test(rawType)) type = 'multiple';
        else if (/单选|单项/.test(rawType)) type = 'single';
        else type = ans.length > 1 ? 'multiple' : 'single';
      }

      /* --- 判断题规范化 --- */
      if (type === 'judge') {
        if (opts.length !== 2) opts = [{ key: 'A', text: '正确' }, { key: 'B', text: '错误' }];
        ans = ans.map(function (x) {
          if (x === 'T' || x === 'TRUE' || x === '对' || x === '正确' || x === 'Y' || x === 'A') return 'A';
          if (x === 'F' || x === 'FALSE' || x === '错' || x === '错误' || x === 'N' || x === 'B') return 'B';
          return x;
        });
      }

      var stem = String(raw.stem || raw.question || raw.title || raw.content ||
                        raw.q || raw['题干'] || raw['题目'] || raw['问题'] || '').trim();
      if (!stem || opts.length < 2 || !ans.length) return;

      out.push({
        id: String(raw.id || raw.qid || raw['编号'] || ('q' + (i + 1))),
        type: type,
        stem: stem,
        options: opts,
        answer: ans,
        analysis: String(raw.analysis || raw.explain || raw.explanation ||
                         raw['解析'] || raw['解释'] || '').trim(),
        tag: String(raw.tag || raw.category || raw['分类'] || '')
      });
    });

    return out;
  }

  /* ---------------- 题库 ----------------
   * 内置题库直接取自 bank.js 的 window.QUESTION_BANK，常驻内存、不写 localStorage；
   * localStorage 只保存用户自己导入的题库。
   * -------------------------------------------- */
  var BUILTIN_ID = 'builtin';
  var BUILTIN_NAME = '内置示例题库';
  var BUILTIN_STAMP = '示例';
  var _builtinCache = null;

  function builtinBank() {
    if (_builtinCache) return _builtinCache;
    var src = global.QUESTION_BANK || [];
    if (!src.length) return null;
    _builtinCache = {
      id: BUILTIN_ID,
      name: BUILTIN_NAME,
      builtin: true,
      stamp: BUILTIN_STAMP,
      importedAt: 0,
      questions: normalizeQuestions(src)
    };
    return _builtinCache;
  }

  /* 清理指向「已不存在的题库 / 已不存在的题目」的记录。
   * 题库更新（例如把 20 题示例题库换成 1000 题正式题库）后，
   * 旧的 seen / correct / wrong 里会留下永远匹配不上的 key，
   * 表现为「错题本显示 N 条却点不进去」。
   */
  function pruneOrphans(allBanks) {
    var bankMap = {};
    allBanks.forEach(function (x) {
      if (!x || !x.id) return;
      var set = {};
      (x.questions || []).forEach(function (q) { if (q && q.id) set[q.id] = 1; });
      bankMap[x.id] = set;
    });

    function alive(k) {
      var s = String(k);
      var i = s.indexOf('::');
      if (i < 0) return false;
      return !!(bankMap[s.slice(0, i)] && bankMap[s.slice(0, i)][s.slice(i + 2)]);
    }

    ['seen', 'correct'].forEach(function (name) {
      var m = read(K[name], null);
      if (!m || typeof m !== 'object') return;
      var dirty = false;
      Object.keys(m).forEach(function (k) {
        if (!alive(k)) { delete m[k]; dirty = true; }
      });
      if (dirty) write(K[name], m);
    });

    var w = read(K.wrong, null);
    if (Array.isArray(w) && w.length) {
      var w2 = w.filter(alive);
      if (w2.length !== w.length) write(K.wrong, w2);
    }
  }

  var _pruned = false;

  function seedBuiltin() {
    var list = read(K.banks, []);
    if (!Array.isArray(list)) list = [];

    var b = builtinBank();

    /* 清掉历史遗留：
     *   1) 旧版把内置题库也落了盘（id 相同）
     *   2) 用户装过 20 题示例题库
     *   3) 用户之前手工导入过同一份 1000 题，与内置题库重复
     */
    var idSet = null;
    if (b && b.questions.length) {
      idSet = {};
      b.questions.forEach(function (q) { idSet[q.id] = 1; });
    }

    var kept = list.filter(function (x) {
      if (!x || x.id === BUILTIN_ID || x.name === '示例题库') return false;
      if (idSet && Array.isArray(x.questions) &&
          x.questions.length === b.questions.length &&
          x.questions.every(function (q) { return idSet[q.id]; })) {
        return false;
      }
      return true;
    });
    if (kept.length !== list.length) write(K.banks, kept);

    var all = b ? [b].concat(kept) : kept;

    if (!_pruned) {
      _pruned = true;
      pruneOrphans(all);
    }

    return all;
  }

  function selectedIds() {
    var banks = seedBuiltin();
    var sel = read(K.sel, null);
    if (!Array.isArray(sel)) sel = [];
    sel = sel.filter(function (id) {
      return banks.some(function (b) { return b.id === id; });
    });
    if (!sel.length && banks.length) {
      sel = [banks[0].id];
      write(K.sel, sel);
    }
    return sel;
  }

  /* ---------------- 做过记录 ----------------
   * seen: { 'bankId::qid': timestamp }
   * -------------------------------------------- */
  function seen() { return read(K.seen, {}) || {}; }

  function markSeen(questions) {
    var s = seen();
    var now = Date.now();
    questions.forEach(function (q) {
      s[(q._bank || 'builtin') + '::' + q.id] = now;
    });
    write(K.seen, s);
  }

  /* ---------------- 答对记录 ----------------
   * correct: { 'bankId::qid': timestamp } —— 至少答对过一次
   * -------------------------------------------- */
  function correct() { return read(K.correct, {}) || {}; }

  function markCorrect(questions) {
    var c = correct();
    var now = Date.now();
    questions.forEach(function (q) {
      c[(q._bank || 'builtin') + '::' + q.id] = now;
    });
    write(K.correct, c);
    return c;
  }

  /* ---------------- 累计做题用时 ---------------- */
  function totalTime() {
    var t = read(K.totalTime, 0);
    return (typeof t === 'number' && isFinite(t) && t > 0) ? t : 0;
  }

  function addTime(sec) {
    var t = totalTime() + Math.max(0, Math.round(sec || 0));
    write(K.totalTime, t);
    return t;
  }

  /* ---------------- 正确率统计 ----------------
   * stats: { single:{done,right}, multiple:{...}, judge:{...} }
   * -------------------------------------------- */
  function stats() {
    var s = read(K.stats, null);
    if (!s || typeof s !== 'object') s = {};
    ['single', 'multiple', 'judge'].forEach(function (t) {
      if (!s[t]) s[t] = { done: 0, right: 0 };
    });
    return s;
  }

  function addStats(records) {
    var s = stats();
    records.forEach(function (r) {
      if (!s[r.type]) s[r.type] = { done: 0, right: 0 };
      s[r.type].done++;
      if (r.right) s[r.type].right++;
    });
    write(K.stats, s);
    return s;
  }

  /* ---------------- 练习历史 ---------------- */
  function history() {
    var h = read(K.history, []);
    return Array.isArray(h) ? h : [];
  }

  function addHistory(rec) {
    var h = history();
    h.unshift(rec);
    if (h.length > MAX_HISTORY) h = h.slice(0, MAX_HISTORY);
    write(K.history, h);
    return h;
  }

  function removeHistory(id) {
    var h = history().filter(function (r) { return r.id !== id; });
    write(K.history, h);
    return h;
  }

  function clearHistory() {
    write(K.history, []);
    return [];
  }

  /* ---------------- 设置 ---------------- */
  var DEFAULT_SETTINGS = { autoNext: true, swipe: true, autoNextDelay: 120 };

  function settings() {
    var s = read(K.settings, null);
    if (!s || typeof s !== 'object') s = {};
    var delay = typeof s.autoNextDelay === 'number' ? s.autoNextDelay : DEFAULT_SETTINGS.autoNextDelay;
    if (delay > 200) delay = DEFAULT_SETTINGS.autoNextDelay;   // 旧版本默认 350，归一到新默认
    return {
      autoNext: s.autoNext !== false,
      swipe: s.swipe !== false,
      autoNextDelay: delay
    };
  }

  function setSetting(k, v) {
    var s = settings();
    s[k] = v;
    write(K.settings, s);
    return s;
  }

  /* ---------------- 错题本 ---------------- */
  function wrong() {
    var w = read(K.wrong, []);
    return Array.isArray(w) ? w : [];
  }
  function setWrong(arr) { write(K.wrong, arr); return arr; }

  /* ---------------- 断点续做 ---------------- */
  function resume() { return read(K.resume, null); }
  function saveResume(d) { write(K.resume, d); }
  function clearResume() {
    try { localStorage.removeItem(K.resume); } catch (e) {}
  }

  /* ---------------- 导出 ---------------- */
  global.Store = {
    KEYS: K,
    normalizeQuestions: normalizeQuestions,
    uid: uid,

    banks: seedBuiltin,
    BUILTIN_ID: BUILTIN_ID,
    addBank: function (name, questions) {
      var banks = read(K.banks, []);
      if (!Array.isArray(banks)) banks = [];
      var b = {
        id: uid(),
        name: name || ('题库 ' + (banks.length + 2)),
        builtin: false,
        importedAt: Date.now(),
        questions: questions
      };
      banks.push(b);
      write(K.banks, banks);
      return b;
    },
    removeBank: function (id) {
      if (id === BUILTIN_ID) return seedBuiltin();
      var banks = read(K.banks, []);
      if (!Array.isArray(banks)) banks = [];
      banks = banks.filter(function (b) { return b.id !== id; });
      write(K.banks, banks);
      var sel = selectedIds().filter(function (x) { return x !== id; });
      if (!sel.length) sel = [BUILTIN_ID];
      write(K.sel, sel);
      return seedBuiltin();
    },
    renameBank: function (id, name) {
      if (id === BUILTIN_ID) return seedBuiltin();
      var banks = read(K.banks, []);
      if (!Array.isArray(banks)) banks = [];
      banks.forEach(function (b) { if (b.id === id) b.name = name; });
      write(K.banks, banks);
      return seedBuiltin();
    },

    selectedIds: selectedIds,
    setSelected: function (ids) { write(K.sel, ids); return ids; },
    activeQuestions: function () {
      var sel = selectedIds();
      var out = [];
      seedBuiltin().forEach(function (b) {
        if (sel.indexOf(b.id) < 0) return;
        b.questions.forEach(function (q) {
          var copy = {};
          for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) copy[k] = q[k];
          copy._bank = b.id;
          out.push(copy);
        });
      });
      return out;
    },

    /** 按题库 id + 题目 id 找回题目（练习历史回看用）；找不到返回 null。 */
    findQuestion: function (bankId, qid) {
      var hit = null;
      seedBuiltin().forEach(function (b) {
        if (hit || b.id !== bankId) return;
        b.questions.forEach(function (q) {
          if (!hit && q.id === qid) {
            var copy = {};
            for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) copy[k] = q[k];
            copy._bank = b.id;
            hit = copy;
          }
        });
      });
      return hit;
    },

    seen: seen,
    markSeen: markSeen,
    seenKey: function (q) { return (q._bank || 'builtin') + '::' + q.id; },

    correct: correct,
    markCorrect: markCorrect,

    totalTime: totalTime,
    addTime: addTime,

    stats: stats,
    addStats: addStats,

    history: history,
    addHistory: addHistory,
    removeHistory: removeHistory,
    clearHistory: clearHistory,

    settings: settings,
    setSetting: setSetting,

    wrong: wrong,
    setWrong: setWrong,

    resume: resume,
    saveResume: saveResume,
    clearResume: clearResume
  };
})(window);
