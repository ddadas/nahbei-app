'use strict';
/* Nahbei — Frontend für den echten Chat (Kapitel 1, 15 Gratis-Nachrichten). */
(function () {
  var body = document.getElementById('chatBody');
  var form = document.getElementById('chatForm');
  var input = document.getElementById('chatInput');
  var sendBtn = document.getElementById('chatSend');
  var gateArea = document.getElementById('gateArea');
  var memList = document.getElementById('memoryList');
  var memToggle = document.getElementById('memoryToggle');
  var demoWrap = document.getElementById('demoWrap');
  var voiceBtn = document.getElementById('voiceBtn');

  var CONFIG = null;
  var CHAR = 'jonas';
  var STATE = null; // letzter /api/state- bzw. /api/session-Stand
  var STATES = {}; // pro Charakter zwischengespeichert
  var sending = false;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function now() {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function scrollDown() { body.scrollTop = body.scrollHeight; }
  function portrait(id) { return (window.NAHBEI_PORTRAITS || {})[id] || ''; }
  function charById(id) { return (CONFIG.characters || []).find(function (c) { return c.id === id; }); }

  function addMsg(role, text) {
    var d = document.createElement('div');
    d.className = 'msg ' + (role === 'user' ? 'me' : 'them');
    d.innerHTML = esc(text) + '<span class="time">' + now() + '</span>';
    body.appendChild(d);
    scrollDown();
    return d;
  }
  function showTyping() {
    var d = document.createElement('div');
    d.className = 'msg them typing';
    d.id = 'typingBubble';
    d.innerHTML = '<i></i><i></i><i></i>';
    body.appendChild(d);
    scrollDown();
  }
  function hideTyping() {
    var t = document.getElementById('typingBubble');
    if (t) t.remove();
  }

  function renderMemory() {
    var items = (STATE && STATE.memory) || [];
    var count = document.getElementById('memoryCount');
    if (count) count.textContent = items.length ? '(' + items.length + ')' : '';
    if (!items.length) {
      memList.innerHTML = '<li class="empty">Noch nichts — schreib ihm, und er merkt es sich.</li>';
      return;
    }
    memList.innerHTML = items.map(function (it) {
      return '<li><b>' + esc(it.label) + ':</b> ' + esc(it.value) + '</li>';
    }).join('');
  }

  function renderTime() {
    var el = document.getElementById('chatTime');
    var tc = STATE && STATE.timeContext;
    if (!tc || !tc.dateStr) { el.style.display = 'none'; return; }
    var txt = 'Es ist ' + tc.dateStr + ', ' + tc.timeStr + ' Uhr bei dir';
    if (tc.ort) txt += ' in ' + tc.ort;
    txt += '.';
    if (tc.todayHoliday) txt += ' Heute ist ' + tc.todayHoliday + '.';
    else if (tc.tomorrowHoliday) txt += ' Morgen ist ' + tc.tomorrowHoliday + '.';
    el.textContent = txt;
    el.style.display = 'block';
  }

  function renderHead() {
    var c = charById(CHAR);
    if (!c) return;
    var av = document.getElementById('chatAvatar');
    av.src = portrait(CHAR);
    av.alt = c.full;
    document.getElementById('chatName').textContent = c.full;
    document.getElementById('chatRole').textContent = c.role + ' · fiktive KI-Figur';
    document.getElementById('memorySub').textContent = 'Alles, was ' + c.name + ' in diesem Gespräch über dich erfährt — sichtbar für dich.';
    input.placeholder = 'Schreib ' + c.name + ' …';
    document.querySelectorAll('#charPicker .char-pick').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-char') === CHAR);
    });
    document.querySelectorAll('#charGrid .char-card').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-char') === CHAR);
    });
  }

  function renderCount() {
    var n = STATE ? STATE.userTurns : 0;
    var limit = (CONFIG && CONFIG.freeLimit) || 15;
    document.getElementById('chatCount').textContent = 'Kapitel 1 · ' + n + '/' + limit + ' Nachrichten';
    var done = STATE && STATE.chapterDone;
    input.disabled = !!done || sending;
    sendBtn.disabled = !!done || sending;
    if (done) input.placeholder = 'Kapitel 1 ist zu Ende.';
  }

  function renderVoice() {
    var ok = STATE && STATE.voiceAvailable;
    voiceBtn.style.display = ok ? '' : 'none';
  }

  function renderMessages() {
    body.innerHTML = '';
    (STATE.messages || []).forEach(function (m) {
      addMsg(m.role, m.content);
    });
  }

  // ---- Tor (Gate) / Warteliste / Endkarte ----
  function renderGate() {
    gateArea.innerHTML = '';
    if (!STATE || !STATE.chapterDone) return;
    var c = charById(CHAR);
    var wrap = document.createElement('div');
    wrap.className = 'gate';
    if (STATE.waitlisted) {
      var choice = (CONFIG.gateOptions || []).find(function (o) { return o.id === STATE.gateChoice; });
      wrap.innerHTML = '<div class="endcard"><b>Kapitel 1 ist zu Ende — du bist auf der Warteliste</b>'
        + 'Wir melden uns bei dir, sobald du bezahlen kannst.'
        + (choice ? ' Deine Auswahl: ' + esc(choice.title) + ' (' + esc(choice.price) + ').' : '')
        + '</div>';
      gateArea.appendChild(wrap);
      return;
    }
    wrap.innerHTML = '<h3>Kapitel 1 ist zu Ende — für heute.</h3>'
      + '<p>Du hast 15 Nachrichten mit ' + esc(c.name) + ' gechattet. So geht es weiter — such dir aus, wie:</p>'
      + '<div class="gate-opts" id="gateOpts"></div>'
      + '<div id="gateStep2"></div>';
    gateArea.appendChild(wrap);
    var optsEl = wrap.querySelector('#gateOpts');
    (CONFIG.gateOptions || []).forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'gate-opt' + (STATE.gateChoice === o.id ? ' sel' : '');
      b.innerHTML = '<span class="price">' + esc(o.price) + '</span>'
        + '<b>' + esc(o.title) + '</b> <span class="per">' + esc(o.per) + '</span>'
        + '<ul>' + o.bullets.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
        + (o.savings ? '<div class="save">' + esc(o.savings) + '</div>' : '');
      b.onclick = function () { chooseOption(o.id); };
      optsEl.appendChild(b);
    });
    if (STATE.gateChoice) showWaitlistStep(wrap.querySelector('#gateStep2'));
  }

  function showWaitlistStep(el) {
    var choice = (CONFIG.gateOptions || []).find(function (o) { return o.id === STATE.gateChoice; });
    el.innerHTML = '<div class="gate-note"><b>Bezahlen kannst du noch nicht.</b><br>'
      + 'Trag dich hier ein, und wir melden uns, sobald du bezahlen kannst'
      + (choice ? ' — deine Auswahl (' + esc(choice.title) + ', ' + esc(choice.price) + ') ist gespeichert.' : '.')
      + '</div>'
      + '<form id="waitForm"><div class="field"><label for="wlEmail">E-Mail-Adresse</label>'
      + '<input id="wlEmail" type="email" required placeholder="deine@email.de"></div>'
      + '<div class="field"><label for="wlName">Vorname (optional)</label>'
      + '<input id="wlName" type="text" maxlength="50" placeholder="Wie sollen wir dich nennen?"></div>'
      + '<div class="form-error" id="wlError"></div>'
      + '<button class="btn" type="submit">Auf die Warteliste eintragen</button></form>';
    el.querySelector('#waitForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = el.querySelector('#wlEmail').value.trim();
      var vorname = el.querySelector('#wlName').value.trim();
      var errEl = el.querySelector('#wlError');
      fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ character: CHAR, email: email, vorname: vorname }),
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok) {
            errEl.style.display = 'block';
            errEl.textContent = res.j.error === 'invalid_email' ? 'Bitte gib eine gültige E-Mail-Adresse ein.' : 'Das hat leider nicht geklappt. Versuch es gleich nochmal.';
            return;
          }
          STATE.waitlisted = true;
          renderGate();
        })
        .catch(function () {
          errEl.style.display = 'block';
          errEl.textContent = 'Das hat leider nicht geklappt. Versuch es gleich nochmal.';
        });
    });
  }

  function chooseOption(choiceId) {
    fetch('/api/gate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ character: CHAR, choice: choiceId }),
    }).then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.ok) {
          STATE.gateChoice = choiceId;
          renderGate();
          var step2 = document.getElementById('gateStep2');
          if (step2) step2.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
  }

  // ---- Chat-Ablauf ----
  function renderAll() {
    renderHead();
    renderMessages();
    renderMemory();
    renderTime();
    renderCount();
    renderVoice();
    renderGate();
  }

  function loadState(character, create) {
    var url = create ? '/api/session' : '/api/state?character=' + encodeURIComponent(character);
    var opts = create
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ character: character }) }
      : {};
    return fetch(url, opts).then(function (r) { return r.json(); }).then(function (state) {
      STATE = state;
      STATES[character] = state;
      renderAll();
      return state;
    });
  }

  function selectChar(id) {
    if (!charById(id)) return;
    CHAR = id;
    if (STATES[id]) {
      STATE = STATES[id];
      renderAll();
      return;
    }
    loadState(id, true);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || sending || (STATE && STATE.chapterDone)) return;
    input.value = '';
    sending = true;
    renderCount();
    addMsg('user', text);
    showTyping();
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ character: CHAR, message: text }),
    }).then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (res) {
        hideTyping();
        sending = false;
        if (res.j.blocked) {
          STATE.chapterDone = true;
          STATE.userTurns = res.j.userTurns;
          renderCount();
          renderGate();
          return;
        }
        if (res.status !== 200 || !res.j.reply) {
          addMsg('assistant', 'Einen Moment — ich bin gleich wieder da. Versuch es gleich nochmal.');
          renderCount();
          return;
        }
        addMsg('assistant', res.j.reply);
        // Frischer Stand (Gedächtnis, Zähler, Tor) vom Server holen.
        loadState(CHAR, false).then(function () {
          // Nachrichten nicht doppelt rendern: loadState rendert alles neu.
        });
        renderCount();
      })
      .catch(function () {
        hideTyping();
        sending = false;
        addMsg('assistant', 'Einen Moment — ich bin gleich wieder da. Versuch es gleich nochmal.');
        renderCount();
      });
  });

  voiceBtn.addEventListener('click', function () {
    voiceBtn.disabled = true;
    voiceBtn.textContent = '🎙 Wird aufgenommen …';
    fetch('/api/voicenote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ character: CHAR }),
    }).then(function (r) { return r.json(); })
      .then(function (j) {
        voiceBtn.disabled = false;
        voiceBtn.textContent = '🎙 Sprachnachricht von ihm';
        if (!j.available || !j.audioBase64) { voiceBtn.style.display = 'none'; return; }
        var audio = new Audio('data:audio/mpeg;base64,' + j.audioBase64);
        var c = charById(CHAR);
        var bubble = document.createElement('div');
        bubble.className = 'voice-bubble';
        bubble.innerHTML = '<button class="play" type="button">▶</button><div style="flex:1"><div class="waves">' + '<i style="height:8px"></i><i style="height:18px"></i><i style="height:12px"></i><i style="height:22px"></i><i style="height:10px"></i><i style="height:16px"></i><i style="height:8px"></i><i style="height:20px"></i><i style="height:12px"></i><i style="height:16px"></i>' + '</div><div class="tr">' + esc(j.transcript || '') + '</div></div>';
        body.appendChild(bubble);
        scrollDown();
        bubble.querySelector('.play').addEventListener('click', function () { audio.play(); });
        audio.play();
      })
      .catch(function () {
        voiceBtn.disabled = false;
        voiceBtn.textContent = '🎙 Sprachnachricht von ihm';
      });
  });

  memToggle.addEventListener('click', function () {
    var open = !demoWrap.classList.contains('memory-open');
    demoWrap.classList.toggle('memory-open', open);
    memToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    var ch = memToggle.querySelector('.chev');
    if (ch) ch.textContent = open ? '▴' : '▾';
  });

  // ---- Charakter-Karten / Picker / Preise ----
  function renderConfig() {
    var grid = document.getElementById('charGrid');
    grid.innerHTML = '';
    CONFIG.characters.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'char-card';
      b.setAttribute('data-char', c.id);
      b.innerHTML = '<img src="' + portrait(c.id) + '" alt="' + esc(c.full) + '">'
        + '<div class="body"><h3>' + esc(c.full) + ', ' + c.age + '</h3>'
        + '<div class="role">' + esc(c.role) + '</div>'
        + '<blockquote>„' + esc(c.quote.replace(/^„|“$/g, '')) + '“</blockquote></div>';
      b.addEventListener('click', function () {
        selectChar(c.id);
        document.getElementById('chat').scrollIntoView({ behavior: 'smooth' });
      });
      grid.appendChild(b);
    });

    var picker = document.getElementById('charPicker');
    picker.innerHTML = '';
    CONFIG.characters.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'char-pick';
      b.setAttribute('data-char', c.id);
      b.innerHTML = '<img src="' + portrait(c.id) + '" alt="' + esc(c.name) + '"><span>' + esc(c.name) + '</span>';
      b.addEventListener('click', function () { selectChar(c.id); });
      picker.appendChild(b);
    });

    var pg = document.getElementById('priceGrid');
    pg.innerHTML = '';
    var cards = [
      { tag: 'Kapitel 1', amount: 'Gratis', per: 'für immer', text: 'Das erste Kapitel komplett — chatte mit ihm, lerne ihn kennen, ganz ohne Anmeldung.', hot: false },
      { tag: 'Pro Kapitel', amount: '€ 9,99', per: 'einmalig, pro Kapitel', text: 'Wie ein E-Book: du zahlst nur für das nächste Kapitel, wenn du wissen willst, wie es weitergeht.', hot: true },
      { tag: 'Nahbei Pass', amount: '€ 19,99', per: '/Monat · jederzeit kündbar', text: 'Alle Kapitel, sobald sie erscheinen, plus Sprachnachrichten von ihm. Monatlich kündbar.', hot: false },
      { tag: '4-Kapitel-Paket', amount: '€ 14,99', per: 'einmalig, Kapitel 2–5', text: 'Kapitel 2 bis 5 komplett auf einmal — du sparst € 24,97 gegenüber dem Einzelkauf.', hot: false },
    ];
    cards.forEach(function (card) {
      var d = document.createElement('div');
      d.className = 'price' + (card.hot ? ' hot' : '');
      d.innerHTML = '<div class="tag">' + esc(card.tag) + '</div><div class="amount">' + esc(card.amount) + '</div><div class="per">' + esc(card.per) + '</div><p>' + esc(card.text) + '</p>';
      pg.appendChild(d);
    });

    var heroImg = document.getElementById('heroImg');
    heroImg.src = portrait('jonas');
    var heroProofImg = document.getElementById('heroProofImg');
    heroProofImg.src = portrait('jonas');
  }

  // ---- Quiz (gleiche Fragen/Scoring wie auf der Landingpage) ----
  function initQuiz() {
    var Q = [
      { q: 'Was suchst du gerade?', opts: [
        { t: 'Eine Geschichte, in die ich eintauchen kann', s: { jonas: 2, noah: 1 } },
        { t: 'Jemanden, der sich an mich erinnert', s: { jonas: 2, elias: 1 } },
        { t: 'Einen, der mir schreibt, wenn ich allein bin', s: { leo: 2, jonas: 1 } },
        { t: 'Einfach mal schauen, was passiert', s: { jonas: 1, leo: 1, elias: 1, noah: 1 } }] },
      { q: 'Wie soll deine Geschichte sich anfühlen?', opts: [
        { t: 'Slow Burn — langsam, aber richtig', s: { jonas: 3 } },
        { t: 'Frech, direkt, mit Humor', s: { leo: 3 } },
        { t: 'Warm und fürsorglich — mit gutem Essen', s: { elias: 3 } },
        { t: 'Leise, tief und ein bisschen geheimnisvoll', s: { noah: 3 } }] },
      { q: 'Was soll er sich als Erstes merken?', opts: [
        { t: 'Meinen Kaffee — wie ich ihn trinke', s: { elias: 2, jonas: 1 } },
        { t: 'Meinen Geburtstag und die wichtigen Tage', s: { jonas: 2, noah: 1 } },
        { t: 'Meinen schlechtesten Witz', s: { leo: 2, elias: 1 } },
        { t: 'Meinen Lieblingsort in der Stadt', s: { noah: 2, jonas: 1 } }] },
      { q: 'Wann liest du am liebsten?', opts: [
        { t: 'Abends im Bett, kurz vorm Schlafen', s: { jonas: 1, noah: 1 } },
        { t: 'Nachts, wenn ich nicht schlafen kann', s: { jonas: 2, leo: 1 } },
        { t: 'In der Bahn, zwischendurch', s: { leo: 1, elias: 1 } },
        { t: 'Am Wochenende, stundenlang', s: { noah: 1, elias: 1 } }] },
      { q: 'Was darf er auf keinen Fall sein?', opts: [
        { t: 'Langweilig', s: { leo: 2, noah: 1 } },
        { t: 'Oberflächlich', s: { noah: 2, jonas: 1 } },
        { t: 'Vergesslich', s: { jonas: 2, elias: 1 } },
        { t: 'Kalt', s: { elias: 2, leo: 1 } }] },
    ];
    var stepEl = document.getElementById('quizStep'), bar = document.getElementById('quizBar'),
      qEl = document.getElementById('quizQ'), oEl = document.getElementById('quizOpts'),
      back = document.getElementById('quizBack'), qbody = document.getElementById('quizBody'),
      res = document.getElementById('quizResult');
    if (!qEl) return;
    var i = 0, scores = { jonas: 0, leo: 0, elias: 0, noah: 0 }, picks = [], tie = null;
    function render() {
      var q = Q[i];
      stepEl.textContent = 'Frage ' + (i + 1) + ' von ' + Q.length;
      bar.style.width = Math.round(i / Q.length * 100) + '%';
      qEl.textContent = q.q;
      oEl.innerHTML = '';
      q.opts.forEach(function (o, idx) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'quiz-opt'; b.textContent = o.t;
        b.onclick = function () { answer(idx); };
        oEl.appendChild(b);
      });
      back.style.display = i > 0 ? 'inline' : 'none';
    }
    function answer(idx) {
      var o = Q[i].opts[idx];
      picks[i] = o;
      if (i === 1) tie = Object.keys(o.s)[0];
      Object.keys(o.s).forEach(function (k) { scores[k] += o.s[k]; });
      i++;
      if (i < Q.length) render(); else showResult();
    }
    function showResult() {
      var best = null, bestScore = -1;
      Object.keys(scores).forEach(function (k) {
        if (scores[k] > bestScore || (scores[k] === bestScore && tie === k)) { best = k; bestScore = scores[k]; }
      });
      var r = charById(best);
      bar.style.width = '100%';
      qbody.style.display = 'none';
      res.style.display = 'block';
      res.innerHTML = '<div class="quiz-result-img"><img src="' + portrait(best) + '" alt="' + esc(r.full) + '"></div>'
        + '<p class="eyebrow">Dein Mann ist</p>'
        + '<h3>' + esc(r.full) + ', ' + r.age + '</h3>'
        + '<p class="role">' + esc(r.role) + '</p>'
        + '<blockquote>„' + esc(r.quote.replace(/^„|“$/g, '')) + '“</blockquote>'
        + '<p style="margin-bottom:18px">' + esc(r.why) + '</p>'
        + '<ul>'
        + '<li>Kapitel 1 gratis — 15 Nachrichten, er merkt sich alles, was du ihm erzählst.</li>'
        + '<li>Sprachnachricht mit seiner Stimme — er schreibt dir zuerst.</li>'
        + '<li>Danach entscheidest du: nächstes Kapitel einzeln oder alle Kapitel mit dem Nahbei Pass.</li>'
        + '</ul>'
        + '<div class="hero-ctas"><a class="btn" href="#chat" id="quizCta">Chatte gratis mit ' + esc(r.name) + '.</a></div>'
        + '<button class="quiz-back" type="button" id="quizAgain" style="display:inline">Nochmal spielen</button>';
      document.getElementById('quizCta').addEventListener('click', function () { selectChar(best); });
      document.getElementById('quizAgain').onclick = function () {
        i = 0; scores = { jonas: 0, leo: 0, elias: 0, noah: 0 }; picks = []; tie = null;
        res.style.display = 'none'; qbody.style.display = 'block'; render();
      };
      res.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    back.onclick = function () {
      if (i > 0) {
        var o = picks[i - 1];
        if (o) Object.keys(o.s).forEach(function (k) { scores[k] -= o.s[k]; });
        i--; render();
      }
    };
    render();
  }

  // ---- Start ----
  fetch('/api/config').then(function (r) { return r.json(); }).then(function (cfg) {
    CONFIG = cfg;
    renderConfig();
    initQuiz();
    return loadState('jonas', true);
  }).catch(function (err) {
    body.innerHTML = '<div class="msg them">Einen Moment — die Seite lädt noch. Wenn das so bleibt, lade sie bitte neu.</div>';
    console.error(err);
  });
})();
