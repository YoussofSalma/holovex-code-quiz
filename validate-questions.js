/* Code Quiz Party - question bank checker.
 *
 * One checker, two users:
 *   1. index.html runs it on questions.json before the game will start.
 *   2. check-questions.html runs it on any file you pick.
 * Change a rule here and both of them get it.
 *
 * In a page:  CQPValidate(bank, 'questions.json')        -> [] or [problem, ...]
 *             CQPValidate.report(problems)               -> ["questions.json · question 3 ...", ...]
 * In node:    const validate = require('./validate-questions.js')
 *
 * A problem looks like {q: 12, id: 'py-fn-012', msg: 'answer is 4, but the options run 0 to 3'}
 * q is the 1-based question number, or null when the problem is with the file itself.
 */
(function (root) {
  'use strict';

  var DEFAULTS = {
    langs: ['py', 'js', 'java', 'cpp', 'c', 'sql', 'html', 'ard', 'esp', 'cs'],
    cats: ['out', 'fn', 'lib', 'con', 'ds', 'alg', 'hw', 'bin'],
    imgKeys: ['stack', 'queue', 'tree'],
    optionCount: 4
  };
  var TOP_FIELDS = ['format', 'version', 'readme', 'questions'];
  var Q_FIELDS = ['id', 'lang', 'cat', 'q', 'code', 'img', 'options', 'answer', 'why', 'fix', 'difficulty'];
  var FIX_FIELDS = ['ask', 'answer'];
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function isStr(v) { return typeof v === 'string'; }
  function filled(v) { return isStr(v) && v.trim() !== ''; }
  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }
  function list(v) { return v.join(', '); }
  function short(v) {
    var s = String(v);
    return s.length > 40 ? s.slice(0, 37) + '...' : s;
  }

  function validate(bank, fileName, opts) {
    var o = {
      langs: (opts && opts.langs) || DEFAULTS.langs,
      cats: (opts && opts.cats) || DEFAULTS.cats,
      imgKeys: (opts && opts.imgKeys) || DEFAULTS.imgKeys,
      optionCount: (opts && opts.optionCount) || DEFAULTS.optionCount
    };
    var out = [];
    var add = function (q, id, msg) { out.push({ q: q, id: id || null, msg: msg }); };

    if (!isObj(bank)) {
      add(null, null, 'the file must hold one JSON object with a "questions" list in it');
      return out;
    }
    Object.keys(bank).forEach(function (k) {
      if (TOP_FIELDS.indexOf(k) < 0) add(null, null, 'unknown top level field "' + k + '" (allowed: ' + list(TOP_FIELDS) + ')');
    });
    if (!Array.isArray(bank.questions)) {
      add(null, null, bank.questions === undefined
        ? 'there is no "questions" list in the file'
        : '"questions" must be a list of questions, it is ' + (typeof bank.questions));
      return out;
    }
    if (!bank.questions.length) {
      add(null, null, '"questions" is empty, so the game would have nothing to ask');
      return out;
    }
    if (bank.readme !== undefined && !(Array.isArray(bank.readme) && bank.readme.every(isStr))) {
      add(null, null, '"readme" must be a list of text lines, or left out');
    }

    var ids = {};      // id -> question number
    var texts = {};    // lang|cat|q|code -> question number

    bank.questions.forEach(function (q, i) {
      var n = i + 1;
      if (!isObj(q)) { add(n, null, 'this entry is not a question object'); return; }
      var id = filled(q.id) ? q.id : null;

      Object.keys(q).forEach(function (k) {
        if (Q_FIELDS.indexOf(k) < 0) add(n, id, 'unknown field "' + k + '" (allowed: ' + list(Q_FIELDS) + '), the game would ignore it');
      });

      // id
      if (q.id === undefined) add(n, null, 'has no id, and every question needs one so it can be found and reported');
      else if (!isStr(q.id)) add(n, null, 'id must be text');
      else if (!filled(q.id)) add(n, null, 'id is empty');
      else if (!ID_RE.test(q.id)) add(n, id, 'id "' + q.id + '" may only use letters, digits, dots, dashes and underscores');
      else if (ids[q.id]) add(n, id, 'id "' + q.id + '" is already used by question ' + ids[q.id]);
      else ids[q.id] = n;

      // lang and cat
      if (q.lang === undefined) add(n, id, 'has no lang (which language it belongs to)');
      else if (!isStr(q.lang)) add(n, id, 'lang must be text');
      else if (o.langs.indexOf(q.lang) < 0) add(n, id, 'lang "' + short(q.lang) + '" is not one the game knows: ' + list(o.langs));

      if (q.cat === undefined) add(n, id, 'has no cat (which part of the language it trains)');
      else if (!isStr(q.cat)) add(n, id, 'cat must be text');
      else if (o.cats.indexOf(q.cat) < 0) add(n, id, 'cat "' + short(q.cat) + '" is not one the game knows: ' + list(o.cats));

      // the question itself
      if (!filled(q.q)) add(n, id, q.q === undefined ? 'has no q (the question text)' : 'q is empty, so the game would show a blank question');
      else if (!isStr(q.q)) add(n, id, 'q must be text');

      if (q.code !== undefined && q.code !== null && !isStr(q.code)) add(n, id, 'code must be text, or left out when the question has no code');

      if (q.img !== undefined && q.img !== null) {
        if (!isStr(q.img)) add(n, id, 'img must be text, or left out');
        else if (o.imgKeys.indexOf(q.img) < 0) add(n, id, 'img "' + q.img + '" is not one of the pictures the game has: ' + list(o.imgKeys));
      }

      // options and answer
      var opts_ = q.options;
      if (opts_ === undefined) add(n, id, 'has no options list');
      else if (!Array.isArray(opts_)) add(n, id, 'options must be a list of ' + o.optionCount + ' answers');
      else {
        if (opts_.length !== o.optionCount) add(n, id, 'options has ' + opts_.length + ' ' + (opts_.length === 1 ? 'entry' : 'entries') + ', it needs exactly ' + o.optionCount);
        opts_.forEach(function (t, k) {
          if (!filled(t)) add(n, id, 'option ' + (k + 1) + ' is ' + (t === undefined ? 'missing' : 'empty') + ', every option needs text');
          else if (!isStr(t)) add(n, id, 'option ' + (k + 1) + ' must be text');
        });
        var seen = {};
        opts_.forEach(function (t, k) {
          if (!isStr(t)) return;
          var key = t.trim();
          if (seen[key] !== undefined) add(n, id, 'options ' + (seen[key] + 1) + ' and ' + (k + 1) + ' are the same ("' + short(t) + '"), so two of the four answers would be right or both wrong');
          else seen[key] = k;
        });
      }
      if (q.answer === undefined) add(n, id, 'has no answer, so the game cannot tell which option is right');
      else if (!isInt(q.answer)) add(n, id, 'answer must be a whole number, the position of the right option (0 is the first one)');
      else if (Array.isArray(opts_) && opts_.length && (q.answer < 0 || q.answer >= opts_.length)) {
        add(n, id, 'answer is ' + q.answer + ', but the options run 0 to ' + (opts_.length - 1));
      }

      // explanation
      if (q.why === undefined) add(n, id, 'has no why, and the explanation is what the player reads after answering');
      else if (!isStr(q.why)) add(n, id, 'why must be text');
      else if (!filled(q.why)) add(n, id, 'why is empty');

      // optional fix step
      if (q.fix !== undefined && q.fix !== null) {
        if (!isObj(q.fix)) add(n, id, 'fix must be an object with "ask" and "answer", or left out');
        else {
          Object.keys(q.fix).forEach(function (k) {
            if (FIX_FIELDS.indexOf(k) < 0) add(n, id, 'unknown field "fix.' + k + '" (allowed: ' + list(FIX_FIELDS) + ')');
          });
          if (!filled(q.fix.ask)) add(n, id, 'fix has no ask, so the player would not know what to type');
          else if (!isStr(q.fix.ask)) add(n, id, 'fix.ask must be text');
          if (!filled(q.fix.answer)) add(n, id, 'fix has no answer, so the fix step could never be marked right');
          else if (!isStr(q.fix.answer)) add(n, id, 'fix.answer must be text');
        }
      }

      // difficulty
      if (q.difficulty !== undefined && q.difficulty !== null) {
        if (!isInt(q.difficulty) || q.difficulty < 1 || q.difficulty > 5) {
          add(n, id, 'difficulty must be a whole number from 1 to 5, or left out so the game works it out');
        }
      }

      // the same question twice
      if (filled(q.q)) {
        var tkey = [q.lang, q.cat, String(q.q).replace(/\s+/g, ' ').trim(), q.code == null ? '' : String(q.code).replace(/\s+/g, ' ').trim()].join('|');
        if (texts[tkey]) add(n, id, 'repeats question ' + texts[tkey] + ': same language, part, question and code, so it would be asked twice');
        else texts[tkey] = n;
      }
    });

    return out;
  }

  validate.report = function (problems, fileName) {
    var f = fileName || 'questions.json';
    return (problems || []).map(function (p) {
      if (p.q === null || p.q === undefined) return f + ' \u00b7 ' + p.msg;
      return f + ' \u00b7 question ' + p.q + (p.id ? ' (' + p.id + ')' : '') + ' \u00b7 ' + p.msg;
    });
  };
  validate.DEFAULTS = DEFAULTS;

  root.CQPValidate = validate;
  if (typeof module !== 'undefined' && module.exports) module.exports = validate;
})(typeof globalThis !== 'undefined' ? globalThis : this);
