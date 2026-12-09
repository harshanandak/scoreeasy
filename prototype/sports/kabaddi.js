/* Kabaddi sport def: raid points, 30s raid clock (display-only), football-style half clock.
   Scorer/spectator are 1:1 ports of reference fragments 5e/6e (clean instrument). */
(function () {
  'use strict';
  var h = SE.h;
  var MAT_SIZE = 7;
  var RAID_SECS = 30;

  function copySnap(snap) {
    return {
      points: snap.points.slice(),
      onMat: snap.onMat.slice(),
      half: snap.half,
      running: snap.running,
      clockStartTs: snap.clockStartTs,
      elapsedMs: snap.elapsedMs,
      raidingTeam: snap.raidingTeam,
      raidStartedTs: snap.raidStartedTs,
      empties: (snap.empties || [0, 0]).slice(), // consecutive empty raids per team
    };
  }

  function endRaid(s) { s.raidStartedTs = null; s.raidingTeam = 1 - s.raidingTeam; }
  function teamTag(i) { return i === 0 ? 'Team 1' : 'Team 2'; }

  // Rules (all derived here, inside the one action that resolves a raid, so undo
  // = replay stays exact):
  //  - do-or-die: the raiding team's 3rd raid after 2 consecutive empty raids.
  //  - super tackle: a tackle made with <=3 defenders on the mat is worth 2.
  //  - all-out: a side left with 0 on the mat gives the other side +2 and is
  //    revived to the full 7, in the same event.
  function isDoOrDie(snap) { return (snap.empties || [0, 0])[snap.raidingTeam] >= 2; }
  function isSuperTackle(snap) { return snap.onMat[1 - snap.raidingTeam] <= 3; }
  //  - bonus: only available when the defending side has 6 or more on the mat.
  var BONUS_MIN_DEFENDERS = 6;
  function bonusAvailable(snap) { return snap.onMat[1 - snap.raidingTeam] >= BONUS_MIN_DEFENDERS; }

  // put `n` players of `team` out; the other side revives one per player out (cap 7).
  function putOut(s, team, n) {
    var outs = Math.min(n, s.onMat[team]);
    s.onMat[team] -= outs;
    s.onMat[1 - team] = Math.min(MAT_SIZE, s.onMat[1 - team] + outs);
    return outs;
  }
  // all-out check: returns a label suffix ('' when nothing fired).
  function applyAllOut(s) {
    var suffix = '';
    for (var t = 0; t < 2; t++) {
      if (s.onMat[t] === 0) {
        s.points[1 - t] += 2;
        s.onMat[t] = MAT_SIZE;
        suffix += ' · ' + teamTag(t) + ' all out · ' + teamTag(1 - t) + ' +2';
      }
    }
    return suffix;
  }
  // shared by Tackle and Super Tackle: the value comes from the mat, never the button.
  function resolveTackle(snap) {
    var s = copySnap(snap);
    var raider = s.raidingTeam, def = 1 - raider;
    var sup = isSuperTackle(s);
    s.points[def] += sup ? 2 : 1;
    putOut(s, raider, 1);
    s.empties[raider] = 0;
    var label = teamTag(def) + (sup ? ' super tackle +2' : ' tackle +1') + applyAllOut(s);
    endRaid(s);
    return { snap: s, label: label };
  }

  function elapsedSecs(s) {
    var ms = s.elapsedMs + (s.running ? Date.now() - s.clockStartTs : 0);
    return ms / 1000;
  }
  function raidRemaining(s) {
    if (!s.raidStartedTs) return RAID_SECS;
    return Math.max(0, RAID_SECS - Math.floor((Date.now() - s.raidStartedTs) / 1000));
  }
  function computeResult(snap, teams) {
    var a = snap.points[0], b = snap.points[1];
    if (a === b) return { summary: teams[0].name + ' drew with ' + teams[1].name + ' ' + a + '–' + b, winnerIndex: null };
    var w = a > b ? 0 : 1, l = 1 - w;
    return { summary: teams[w].name + ' won ' + snap.points[w] + '–' + snap.points[l], winnerIndex: w };
  }

  // 32px white rounded icon button (exemplar's header chrome — see volleyball.js renderScorer)
  function iconBtn(content, onclick, size) {
    return h('div', {
      style: 'width:32px;height:32px;border-radius:11px;background:#fff;box-shadow:0 1px 2px rgba(20,40,30,.08);display:flex;align-items:center;justify-content:center;font-size:' + (size || 16) + 'px;cursor:pointer',
      onclick: onclick,
    }, content);
  }

  // actions that end a raid and flip who's raiding — used to reconstruct raider
  // identity per past event for the spectator's raid log/dots (nothing in the
  // event itself records who was raiding when it happened).
  var RAID_END_ACTIONS = { raidPoint: 1, bonus: 1, tackle: 1, superTackle: 1, emptyRaid: 1, resolveRaid: 1 };
  // Replays this module's own reducers so a no-op event (e.g. a rejected bonus) never
  // counts as a raid.
  function raidHistory(match) {
    var snap = initSnap();
    var log = [];
    match.events.forEach(function (ev) {
      var fn = ACTIONS[ev.action];
      if (!fn) return;
      var next = fn(snap, match.config, ev.payload).snap;
      if (RAID_END_ACTIONS[ev.action] && next !== snap) {
        log.push({ action: ev.action, label: ev.label, ts: ev.ts, raider: snap.raidingTeam });
      }
      snap = next;
    });
    return log;
  }

  // Normalizes raid payloads: legacy raidPoint carried a bare touch count
  // (number, default 1); resolveRaid carries { touches, bonus } built up in the
  // scorer UI and resolved as ONE event (bonus availability is judged on the
  // mat as it stood before the touches are applied).
  function raidParts(payload, defaultTouches) {
    if (typeof payload === 'number') return { touches: Math.max(0, Math.floor(payload) || 0), bonus: false };
    if (payload && typeof payload === 'object') {
      var t = Math.floor(Number(payload.touches));
      return { touches: isNaN(t) || t < 0 ? defaultTouches : t, bonus: !!payload.bonus };
    }
    return { touches: defaultTouches, bonus: false };
  }
  function resolveRaidSnap(snap, touches, bonusWanted) {
    var s = copySnap(snap);
    var raider = s.raidingTeam, def = 1 - raider;
    var bonusOk = !!bonusWanted && bonusAvailable(snap);
    var outs = putOut(s, def, touches);
    var bonusPts = bonusOk ? 1 : 0;
    s.points[raider] += outs + bonusPts;
    var parts = [];
    if (bonusWanted) parts.push(bonusOk ? 'bonus +1' : 'bonus unavailable');
    if (touches > 0) parts.push('raid +' + outs);
    if (outs + bonusPts > 0) {
      s.empties[raider] = 0;
    } else if (isDoOrDie(snap)) {
      s.points[def] += 1;
      putOut(s, raider, 1);
      s.empties[raider] = 0;
      parts = ['do-or-die fail · ' + teamTag(def) + ' +1'];
    } else {
      s.empties[raider] += 1;
      if (!parts.length) parts.push('empty raid');
    }
    var label = teamTag(raider) + ' ' + parts.join(' · ') + applyAllOut(s);
    endRaid(s);
    return { snap: s, label: label };
  }

  // Scorer-only raid build-up (bonus toggled + touch count picked before the
  // raid is resolved): UI state, never snapshot/event state, so undo/replay only
  // ever see the single resolveRaid event. Keyed by match; discarded when the
  // raiding team has moved on.
  var pendingRaidByMatch = {};
  function pendingRaidFor(matchId, snap) {
    var p = pendingRaidByMatch[matchId];
    if (!p || p.raidingTeam !== snap.raidingTeam) {
      p = { raidingTeam: snap.raidingTeam, touches: 0, bonus: false };
      pendingRaidByMatch[matchId] = p;
    }
    return p;
  }
  function clearPendingRaid(matchId) { delete pendingRaidByMatch[matchId]; }

  function initSnap() {
    return {
      points: [0, 0],
      onMat: [MAT_SIZE, MAT_SIZE],
      half: 1,
      running: false,
      clockStartTs: null,
      elapsedMs: 0,
      raidingTeam: 0,
      raidStartedTs: null,
      empties: [0, 0],
    };
  }

  var ACTIONS = {
    startRaid: function (snap, cfg, payload) {
      var s = copySnap(snap);
      s.raidStartedTs = payload || Date.now();
      return { snap: s, label: 'Raid on' };
    },
    raidPoint: function (snap, cfg, payload) {
      var parts = raidParts(payload, 1);
      return resolveRaidSnap(snap, parts.touches, parts.bonus);
    },
    // Built-up raid resolution: bonus + touches in one atomic, undoable event.
    // A 0-touch/+no-bonus resolution is an empty raid (do-or-die rules apply).
    resolveRaid: function (snap, cfg, payload) {
      var parts = raidParts(payload, 0);
      return resolveRaidSnap(snap, parts.touches, parts.bonus);
    },
    bonus: function (snap, cfg, payload) {
      // engine owns the 6-on-mat rule: an ineligible bonus awards nothing and leaves the
      // raid live (snap returned unchanged).
      if (!bonusAvailable(snap)) return { snap: snap, label: 'No bonus · needs 6 on mat' };
      var s = copySnap(snap);
      var raider = s.raidingTeam;
      s.points[raider] += 1;
      s.empties[raider] = 0;
      var label = teamTag(raider) + ' bonus +1';
      endRaid(s);
      return { snap: s, label: label };
    },
    tackle: function (snap, cfg, payload) { return resolveTackle(snap); },
    // kept for the fragment's button; same rule as tackle (+2 only when <=3 defenders).
    superTackle: function (snap, cfg, payload) { return resolveTackle(snap); },
    // manual correction only: normal all-outs fire inside the raid/tackle that caused
    // them. Does not touch possession (the raid that caused it already flipped it).
    allOut: function (snap, cfg, payload) {
      var s = copySnap(snap);
      var raider = s.raidingTeam, def = 1 - raider;
      // whichever side is more depleted is the side that's "out"; ties default to the defense.
      var outTeam = s.onMat[def] <= s.onMat[raider] ? def : raider;
      var winner = 1 - outTeam;
      s.points[winner] += 2;
      s.onMat[outTeam] = MAT_SIZE;
      return { snap: s, label: teamTag(winner) + ' all out +2 (manual)' };
    },
    emptyRaid: function (snap, cfg, payload) {
      var s = copySnap(snap);
      var raider = s.raidingTeam, def = 1 - raider;
      var label;
      if (isDoOrDie(s)) {
        // empty do-or-die raid: raider out, defending side +1, counter resets.
        s.points[def] += 1;
        putOut(s, raider, 1);
        s.empties[raider] = 0;
        label = teamTag(raider) + ' do-or-die fail · ' + teamTag(def) + ' +1' + applyAllOut(s);
      } else {
        s.empties[raider] += 1;
        label = teamTag(raider) + ' empty raid';
      }
      endRaid(s);
      return { snap: s, label: label };
    },
    clockToggle: function (snap, cfg, payload) {
      var s = copySnap(snap);
      var now = payload || Date.now();
      if (s.running) { s.elapsedMs += now - s.clockStartTs; s.running = false; s.clockStartTs = null; }
      else { s.running = true; s.clockStartTs = now; }
      return { snap: s, label: s.running ? 'Clock started' : 'Clock paused' };
    },
    // payload: now (ms). Full-time freeze, dispatched by SE.endMatch; no-op when paused.
    stopClock: function (snap, cfg, payload) {
      if (!snap.running) return { snap: snap, label: 'Full time' };
      var s = copySnap(snap);
      s.elapsedMs += payload - s.clockStartTs; s.running = false; s.clockStartTs = null;
      return { snap: s, label: 'Full time' };
    },
    nextHalf: function (snap, cfg, payload) {
      var s = copySnap(snap);
      var now = payload || Date.now();
      if (s.running) { s.elapsedMs += now - s.clockStartTs; s.running = false; s.clockStartTs = null; }
      if (s.half < 2) { s.half += 1; s.elapsedMs = 0; s.empties = [0, 0]; }
      return { snap: s, label: 'Half-time' };
    },
    // referee-style manual correction: hand the raid to the other side without scoring.
    switchRaid: function (snap, cfg, payload) {
      var s = copySnap(snap);
      var label = 'Switch raid to ' + teamTag(1 - s.raidingTeam);
      s.raidStartedTs = null;
      s.raidingTeam = 1 - s.raidingTeam;
      return { snap: s, label: label };
    },
    // soft action — no state change, just lands in the event feed.
    timeout: function (snap, cfg, payload) {
      var s = copySnap(snap);
      return { snap: s, label: 'Timeout' };
    },
  };

  SE.registerSport({
    key: 'kabaddi', label: 'Kabaddi', icon: '🤼', priority: 5,
    tagline: 'raid & tackle',
    sampleTeams: ['Panthers', 'Tigers'],
    defaultConfig: { halfMinutes: 20 },
    setupFields: [
      { key: 'halfMinutes', label: 'Half length', type: 'choice', options: [
        { label: '10 min', value: 10 }, { label: '15 min', value: 15 }, { label: '20 min', value: 20 }
      ] },
    ],

    init: function (config) { return initSnap(); },

    actions: ACTIONS,

    isOver: function (snap, cfg) { return null; }, // manual end only

    headline: function (m) {
      var s = m.snapshot;
      return s.points[0] + '–' + s.points[1] + ' · ' + (s.half === 1 ? '1st' : '2nd') + ' half';
    },

    /* ---------- scorer: 1:1 port of fragment 5e ---------- */
    renderScorer: function (el, match, api) {
      var snap = match.snapshot, cfg = match.config, teams = match.teams;
      var raider = snap.raidingTeam;

      var header = h('div', { style: 'flex:none;display:flex;align-items:center;justify-content:space-between;padding:2px 13px 8px' },
        iconBtn('‹', function () { api.nav('#/home'); }),
        h('div', { style: 'text-align:center' },
          h('div', { style: 'font-size:13px;font-weight:700' }, teams[0].name + ' vs ' + teams[1].name),
          (function () {
            var clockSpan = h('span', null, SE.fmtClock(elapsedSecs(snap)));
            SE.interval(function () { clockSpan.textContent = SE.fmtClock(elapsedSecs(snap)); }, 1000);
            return h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:9px;letter-spacing:.08em;color:#6b7a72;margin-top:1px' },
              (snap.half === 1 ? '1ST HALF' : '2ND HALF') + ' · ', clockSpan, ' · ' + cfg.halfMinutes + '-MIN HALVES'
            );
          })()
        ),
        iconBtn('≣', function () { api.nav('#/watch/' + match.id); }, 13)
      );

      function teamPanel(i) {
        var isRaiding = raider === i;
        var dots = [];
        for (var d = 0; d < MAT_SIZE; d++) {
          dots.push(h('span', { style: 'width:6px;height:6px;border-radius:50%;' +
            (d < snap.onMat[i] ? 'background:#12936a' : 'border:1px solid #b3bdb6') }));
        }
        return h('div', { style: 'text-align:center' },
          h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:10px;letter-spacing:.12em;color:#6b7a72' }, teams[i].name.toUpperCase()),
          h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:42px;font-weight:500;line-height:1.1;font-variant-numeric:tabular-nums;' + (isRaiding ? '' : 'color:#6b7a72') }, String(snap.points[i])),
          h('div', { style: 'display:flex;gap:3px;justify-content:center;margin-top:4px' }, dots),
          h('div', { style: 'font-size:9px;color:#9aa8a0;margin-top:3px' }, snap.onMat[i] + ' on mat')
        );
      }

      var remaining0 = snap.raidStartedTs ? raidRemaining(snap) : RAID_SECS;
      var pct0 = Math.round((remaining0 / RAID_SECS) * 100);
      var raidNumEl = h('span', { style: 'font-family:\'DM Mono\',monospace;font-size:22px;font-weight:500;line-height:1' }, String(remaining0));
      var raidLabelEl = h('span', { style: 'font-size:8px;font-weight:700;letter-spacing:.1em;color:#12936a' },
        snap.raidStartedTs ? 'RAID ON' : 'TAP TO RAID');
      var raidCircle = h('div', {
        style: 'width:80px;height:80px;flex-shrink:0;border-radius:50%;background:conic-gradient(#12936a 0 ' + pct0 + '%, #e7ece8 ' + pct0 + '% 100%);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 16px -10px rgba(18,147,106,.5);cursor:pointer',
        onclick: function () { if (!snap.raidStartedTs) api.dispatch('startRaid', Date.now()); },
      }, h('div', { style: 'width:64px;height:64px;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center' }, raidNumEl, raidLabelEl));
      if (snap.raidStartedTs) {
        SE.interval(function () {
          var remaining = raidRemaining(snap);
          raidNumEl.textContent = String(remaining);
          raidCircle.style.background = 'conic-gradient(#12936a 0 ' + Math.round((remaining / RAID_SECS) * 100) + '%, #e7ece8 ' + Math.round((remaining / RAID_SECS) * 100) + '% 100%)';
        }, 250);
      }

      var defIdx = 1 - raider;
      var doOrDie = isDoOrDie(snap);
      var superArmed = isSuperTackle(snap);
      var banner = h('div', { style: 'flex:none;text-align:center;font-size:11px;font-weight:700;color:#12936a;padding:0 0 4px' },
        teams[raider].name + ' is raiding → ' + teams[defIdx].name + "'s half",
        doOrDie ? h('span', { style: 'color:#6b7a72;font-weight:600' }, ' · do-or-die') : null
      );

      function gridCell(bg, color, boxShadow, big, small, onclick, extraAttrs) {
        var attrs = {
          style: 'border-radius:14px;background:' + bg + ';' + (color ? 'color:' + color + ';' : '') +
            (boxShadow ? 'box-shadow:' + boxShadow + ';' : '') + 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:pointer',
          onclick: onclick,
        };
        if (extraAttrs) Object.keys(extraAttrs).forEach(function (k) { attrs[k] = extraAttrs[k]; });
        return h('div', attrs,
          h('span', { style: 'font-family:\'DM Mono\',monospace;font-size:20px;font-weight:600' }, big),
          h('span', { style: 'font-size:8px;font-weight:700;letter-spacing:.12em' }, small)
        );
      }
      var superCell = gridCell('#fff', null, '0 1px 2px rgba(20,40,30,.08)', '+2', 'SUPER TACKLE', function () { clearPendingRaid(match.id); api.dispatch('superTackle'); });
      if (!superArmed) superCell.style.opacity = '.4'; // only worth 2 with <=3 defenders
      var bonusOk = bonusAvailable(snap);
      // Build-up state for this raid (UI-only): BONUS toggles, TOUCH/count picker
      // set the touch count; nothing dispatches until End raid resolves it all.
      var pending = pendingRaidFor(match.id, snap);
      var maxTouches = snap.onMat[defIdx];
      if (pending.touches > maxTouches) pending.touches = maxTouches;
      if (!bonusOk) pending.bonus = false;
      function setPending(patch) {
        Object.keys(patch).forEach(function (k) { pending[k] = patch[k]; });
        SE.render();
      }
      var bonusCell = gridCell(pending.bonus ? '#e7f4ee' : '#fff', pending.bonus ? '#12936a' : null, '0 1px 2px rgba(20,40,30,.08)', '+1', bonusOk ? (pending.bonus ? 'BONUS ✓' : 'BONUS') : 'BONUS · NEEDS 6 ON MAT',
        bonusOk ? function () { setPending({ bonus: !pending.bonus }); } : null, { 'data-raid-bonus': '1' });
      if (!bonusOk) {
        bonusCell.style.opacity = '.4';
        bonusCell.style.cursor = 'not-allowed';
        bonusCell.setAttribute('aria-disabled', 'true');
        bonusCell.setAttribute('data-disabled', 'bonus');
      }
      var grid = h('div', { style: 'flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;gap:7px;padding:4px 13px 0' },
        gridCell('#e7f4ee', '#12936a', null, pending.touches > 0 ? '+' + pending.touches : '+1', pending.touches > 0 ? 'TOUCH ×' + pending.touches : 'TOUCH',
          function () { setPending({ touches: Math.min(maxTouches, pending.touches + 1) }); }, { 'data-raid-touch': '1' }),
        gridCell('#fff', null, '0 1px 2px rgba(20,40,30,.08)', superArmed ? '+2' : '+1', 'TACKLE', function () { clearPendingRaid(match.id); api.dispatch('tackle'); }),
        bonusCell,
        superCell
      );

      // Inline touch-count picker + the single explicit action that resolves the
      // built raid (bonus + touches together) as one event.
      var countChips = [0, 1, 2, 3, 4].map(function (n) {
        var on = pending.touches === n;
        var enabled = n <= maxTouches;
        return h('div', {
          'data-raid-count': String(n),
          style: 'flex:1;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;cursor:pointer;' +
            (on ? 'background:#12936a;color:#fff' : 'background:#fff;border:1.5px solid #e4e9e5;color:#46554d') +
            (enabled ? '' : ';opacity:.4;cursor:not-allowed'),
          onclick: enabled ? function () { setPending({ touches: n }); } : null,
        }, String(n));
      });
      var pickerRow = h('div', { style: 'flex:none;display:flex;align-items:center;gap:7px;padding:8px 13px 0' },
        h('span', { style: 'font-size:9px;font-weight:700;letter-spacing:.1em;color:#6b7a72;flex:none' }, 'TOUCHES'),
        countChips
      );
      var builtParts = [];
      if (pending.bonus && bonusOk) builtParts.push('bonus +1');
      else if (pending.bonus) builtParts.push('bonus unavailable');
      if (pending.touches > 0) builtParts.push(pending.touches + (pending.touches === 1 ? ' touch' : ' touches'));
      var resolveBtn = h('div', {
        'data-resolve-raid': '1',
        style: 'flex:none;height:40px;margin:7px 13px 0;border-radius:13px;background:#12936a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 10px 18px -10px rgba(18,147,106,.7)',
        onclick: function () {
          var payload = { touches: pending.touches, bonus: pending.bonus };
          clearPendingRaid(match.id);
          api.dispatch('resolveRaid', payload);
        },
      }, builtParts.length ? 'End raid · ' + builtParts.join(' · ') : 'End raid');

      var row2 = h('div', { style: 'flex:none;display:flex;gap:7px;padding:8px 13px 0' },
        h('div', { style: 'flex:1;height:38px;border-radius:13px;background:#fdeceb;color:#d64f43;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;cursor:pointer',
          onclick: function () { clearPendingRaid(match.id); api.dispatch('allOut'); } }, 'All out +2'),
        h('div', { style: 'flex:1;height:38px;border-radius:13px;border:1.5px solid #e4e9e5;background:#fff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;color:#46554d;cursor:pointer',
          onclick: function () { clearPendingRaid(match.id); api.dispatch('emptyRaid'); } }, 'Empty raid')
      );

      function pill3(label, onclick) {
        return h('div', {
          style: 'flex:1;height:36px;border-radius:12px;border:1.5px solid #e4e9e5;background:#fff;display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:600;color:#46554d;cursor:pointer',
          onclick: onclick,
        }, label);
      }
      var row3 = h('div', { style: 'flex:none;display:flex;gap:7px;padding:8px 13px 0' },
        pill3('⇄ Switch raid', function () { clearPendingRaid(match.id); api.dispatch('switchRaid'); }),
        pill3(snap.running ? '⏸ Pause' : '▶ Resume', function () { api.dispatch('clockToggle', Date.now()); }),
        pill3('Time out', function () { api.dispatch('timeout'); })
      );

      var primaryBtn = snap.half === 1
        ? h('div', { style: 'flex:1;height:44px;border-radius:14px;background:#12936a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;box-shadow:0 10px 18px -10px rgba(18,147,106,.7);cursor:pointer',
            onclick: function () { clearPendingRaid(match.id); api.dispatch('nextHalf', Date.now()); } }, 'Half-time ✓')
        : h('div', { style: 'flex:1;height:44px;border-radius:14px;background:#12936a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;box-shadow:0 10px 18px -10px rgba(18,147,106,.7);cursor:pointer',
            onclick: function () { clearPendingRaid(match.id); api.end(computeResult(snap, teams)); } }, 'End match');
      var bottomRow = h('div', { style: 'flex:none;display:flex;gap:7px;padding:8px 13px 0' },
        h('div', { style: 'width:64px;height:44px;border-radius:14px;background:#eef1ee;display:flex;align-items:center;justify-content:center;font-size:16px;color:#46554d;cursor:pointer',
          onclick: function () { clearPendingRaid(match.id); api.undo(); } }, '↩'),
        primaryBtn
      );

      var footer = h('div', { style: 'flex:none;display:flex;align-items:center;justify-content:space-between;padding:7px 15px calc(10px + env(safe-area-inset-bottom));font-size:11px;font-weight:700;color:#12936a' },
        h('span', { style: 'cursor:pointer', onclick: function () { api.nav('#/watch/' + match.id); } }, 'Raid log ›'),
        h('span', { style: 'color:#6b7a72;font-weight:600;cursor:pointer', onclick: function () { api.nav('#/watch/' + match.id); } },
          '👁 ' + (12 + match.events.length % 9) + ' · Share live ', h('span', { style: 'color:#12936a' }, '↗'))
      );

      el.appendChild(h('div', { style: 'flex:1;display:flex;flex-direction:column;background:#f4f6f3;color:#14201a' },
        header,
        h('div', { style: 'flex:none;display:flex;align-items:center;justify-content:space-between;padding:8px 22px 4px' },
          teamPanel(0), raidCircle, teamPanel(1)),
        banner,
        grid,
        pickerRow,
        resolveBtn,
        row2,
        row3,
        bottomRow,
        footer
      ));
    },

    /* ---------- spectator: 1:1 port of fragment 6e ---------- */
    renderSpectator: function (el, match) {
      var snap = match.snapshot, teams = match.teams;
      var raider = snap.raidingTeam;
      var isLive = match.status === 'live';

      var kf = h('style', { html:
        '@keyframes geP{0%,100%{opacity:1}50%{opacity:.35}}' +
        '@keyframes geGlow{0%,100%{box-shadow:0 8px 16px -10px rgba(18,147,106,.7)}50%{box-shadow:0 8px 22px -8px rgba(18,147,106,.95)}}'
      });

      var header = h('div', { style: 'flex:none;display:flex;align-items:center;justify-content:space-between;padding:2px 13px 8px' },
        h('a', { href: '#/home', style: 'width:32px;height:32px;border-radius:11px;background:#fff;box-shadow:0 1px 2px rgba(20,40,30,.08);display:flex;align-items:center;justify-content:center;font-size:16px;text-decoration:none;color:#14201a' }, '‹'),
        h('div', { style: 'display:flex;align-items:center;gap:7px' },
          h('span', { style: 'font-size:13px;font-weight:700' }, teams[0].name + ' vs ' + teams[1].name),
          isLive
            ? h('span', { style: 'display:inline-flex;align-items:center;gap:4px;font-size:9px;font-weight:700;color:#d64f43' },
                h('span', { style: 'width:5px;height:5px;border-radius:50%;background:#d64f43;animation:geP 1.4s infinite' }), 'LIVE')
            : h('span', { style: 'font-size:9px;font-weight:700;color:#9aa8a0' }, 'FINAL')
        ),
        h('div', { style: 'width:32px;height:32px;border-radius:11px;background:#fff;box-shadow:0 1px 2px rgba(20,40,30,.08);display:flex;align-items:center;justify-content:center;font-size:13px;color:#12936a' }, '↗')
      );

      var tabs = h('div', { style: 'flex:none;display:flex;background:#e7ece8;border-radius:12px;padding:2px;margin:0 13px' },
        h('span', { style: 'flex:1;text-align:center;padding:6px 0;border-radius:10px;background:#fff;font-size:11.5px;font-weight:700;box-shadow:0 1px 2px rgba(20,40,30,.08)' }, 'Live'),
        h('span', { style: 'flex:1;text-align:center;padding:6px 0;font-size:11.5px;font-weight:600;color:#9aa8a0' }, 'Scorecard'),
        h('span', { style: 'flex:1;text-align:center;padding:6px 0;font-size:11.5px;font-weight:600;color:#9aa8a0' }, 'Graphs')
      );

      var clockLine = h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:10px;color:rgba(255,255,255,.5)' },
        (snap.half === 1 ? '1ST HALF' : '2ND HALF') + ' · ' + SE.fmtClock(elapsedSecs(snap)));
      SE.interval(function () {
        clockLine.textContent = (snap.half === 1 ? '1ST HALF' : '2ND HALF') + ' · ' + SE.fmtClock(elapsedSecs(snap));
      }, 1000);
      var raidLine = h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:9px;color:#3fd598;margin-top:3px;' + (snap.raidStartedTs ? 'animation:geGlow 1.4s infinite' : '') },
        snap.raidStartedTs ? ('RAID ON · ' + raidRemaining(snap) + 's') : 'between raids');
      if (snap.raidStartedTs) {
        SE.interval(function () { raidLine.textContent = 'RAID ON · ' + raidRemaining(snap) + 's'; }, 1000);
      }

      var summaryCard = h('div', { style: 'background:#14201a;color:#fff;border-radius:18px;padding:12px 14px' },
        h('div', { style: 'display:flex;align-items:center;justify-content:space-between' },
          h('div', null,
            h('div', { style: 'font-size:10px;color:rgba(255,255,255,.6);font-weight:600' }, teams[0].name.toUpperCase()),
            h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:28px;font-weight:500;color:' + (raider === 0 ? '#3fd598' : '#fff') }, String(snap.points[0])),
            h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:8px;color:rgba(255,255,255,.5);margin-top:2px' }, snap.onMat[0] + ' ON MAT')
          ),
          h('div', { style: 'text-align:center' }, clockLine, raidLine),
          h('div', { style: 'text-align:right' },
            h('div', { style: 'font-size:10px;color:rgba(255,255,255,.6);font-weight:600' }, teams[1].name.toUpperCase()),
            h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:28px;font-weight:500;color:' + (raider === 1 ? '#3fd598' : '#fff') }, String(snap.points[1])),
            h('div', { style: 'font-family:\'DM Mono\',monospace;font-size:8px;color:rgba(255,255,255,.5);margin-top:2px' }, snap.onMat[1] + ' ON MAT')
          )
        )
      );

      var hist = raidHistory(match);
      var last10 = hist.slice(-10);
      var scoreCounts = [0, 0];
      last10.forEach(function (r) {
        if (r.action === 'raidPoint' || r.action === 'bonus') scoreCounts[r.raider] += 1;
        else if (r.action === 'resolveRaid' && /raid \+|bonus \+1/.test(String(r.label || ''))) scoreCounts[r.raider] += 1;
      });
      var lead = scoreCounts[0] === scoreCounts[1] ? -1 : (scoreCounts[0] > scoreCounts[1] ? 0 : 1);

      var raidsHeader = h('div', { style: 'display:flex;align-items:center;justify-content:space-between' },
        h('span', { style: 'font-size:11px;font-weight:700;letter-spacing:.06em;color:#9aa8a0;text-transform:uppercase' }, 'Last 10 raids'),
        lead >= 0 ? h('span', { style: 'font-family:\'DM Mono\',monospace;font-size:10px;color:#12936a' }, teams[lead].name.toUpperCase() + ' ' + scoreCounts[lead] + ' SCORED') : null
      );

      function raidDot(r, isLast) {
        var style, content = null;
        var lbl = String(r.label || '').toLowerCase();
        if (lbl.indexOf('super tackle') >= 0) { style = 'background:#12936a;color:#fff;font-family:\'DM Mono\',monospace;font-size:8px;display:inline-flex;align-items:center;justify-content:center'; content = 'S'; }
        else if (lbl.indexOf('do-or-die fail') >= 0) style = 'background:#b8862e';
        else if (r.action === 'emptyRaid') style = 'background:#eef1ee;border:1px solid #d7ded9';
        else if (r.action === 'tackle' || r.action === 'superTackle') style = 'background:#b8862e';
        else style = 'background:#12936a';
        return h('span', { style: 'width:19px;height:19px;border-radius:50%;' + style + (isLast && isLive ? ';animation:geP 1.4s infinite' : '') }, content);
      }
      var dotsRow = last10.length
        ? h('div', { style: 'display:flex;gap:5px' }, last10.map(function (r, i) { return raidDot(r, i === last10.length - 1); }))
        : h('div', { style: 'font-size:12px;color:#9aa8a0' }, 'No raids yet');

      var legend = h('div', { style: 'display:flex;justify-content:space-between;font-family:\'DM Mono\',monospace;font-size:8px;color:#b3bdb6' },
        h('span', { style: 'color:#12936a' }, '● RAID PT'),
        h('span', null, 'S = SUPER TACKLE'),
        h('span', { style: 'color:#b8862e' }, '● DEFENDED')
      );

      var keyHeader = h('div', null,
        h('span', { style: 'font-size:11px;font-weight:700;letter-spacing:.06em;color:#9aa8a0;text-transform:uppercase' }, 'Key moments'));
      var keyEvents = match.events.filter(function (ev) { var l = String(ev.label || '').toLowerCase(); return l.indexOf('super tackle') >= 0 || l.indexOf('all out') >= 0; }).slice(-2);
      function momentCard(ev, i) {
        var tag = String(ev.label || '').toLowerCase().indexOf('super tackle') >= 0 ? h('b', { style: 'color:#12936a' }, 'SUPER TACKLE! ') : h('b', { style: 'color:#d64f43' }, 'ALL OUT ');
        var t = SE.fmtClock(Math.max(0, (ev.ts - match.startedAt) / 1000));
        return h('div', { style: 'background:#fff;border-radius:13px;padding:9px 12px;box-shadow:0 1px 3px rgba(20,40,30,.06);display:flex;gap:9px;align-items:center;' + (i > 0 ? 'opacity:.65' : '') },
          h('span', { style: 'font-family:\'DM Mono\',monospace;font-size:9px;color:#9aa8a0;width:30px;flex:none' }, t),
          h('span', { style: 'font-size:12px' }, tag, ev.label)
        );
      }

      var footer = h('div', { style: 'flex:none;display:flex;align-items:center;gap:8px;padding:8px 13px 14px' },
        h('span', { style: 'font-size:10px;color:#9aa8a0;font-weight:600;flex:none' }, '👁 ' + (12 + match.events.length % 20)),
        h('div', { style: 'flex:1;display:flex;gap:6px' },
          h('span', { style: 'background:#fff;border-radius:99px;padding:6px 12px;font-size:12px;box-shadow:0 1px 3px rgba(20,40,30,.08)' },
            '🔥 ', h('span', { style: 'font-family:\'DM Mono\',monospace;font-size:10px;color:#6b7a72' }, String(Math.floor(match.events.length / 2)))),
          h('span', { style: 'background:#fff;border-radius:99px;padding:6px 12px;font-size:12px;box-shadow:0 1px 3px rgba(20,40,30,.08)' },
            '👏 ', h('span', { style: 'font-family:\'DM Mono\',monospace;font-size:10px;color:#6b7a72' }, String(Math.floor(match.events.length / 3))))
        ),
        h('span', { style: 'background:#12936a;color:#fff;border-radius:99px;padding:6px 14px;font-size:11px;font-weight:700;flex:none' }, 'Following ✓')
      );

      el.appendChild(h('div', { style: 'flex:1;display:flex;flex-direction:column;background:#f4f6f3;color:#14201a' },
        kf,
        header,
        tabs,
        h('div', { style: 'flex:1;min-height:0;display:flex;flex-direction:column;padding:8px 13px 0;gap:8px;overflow:hidden' },
          summaryCard,
          raidsHeader,
          dotsRow,
          legend,
          keyHeader,
          keyEvents.length ? keyEvents.map(momentCard) : h('div', { style: 'font-size:12px;color:#9aa8a0' }, 'No key moments yet'),
          h('div', { style: 'flex:1' })
        ),
        footer
      ));
    },
  });
})();
