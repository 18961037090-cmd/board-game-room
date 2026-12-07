(() => {
  const main = document.querySelector("#main");
  const $ = selector => main.querySelector(selector);
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem("qiyuan/" + key)) ?? fallback; }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("qiyuan/" + key, JSON.stringify(value)); }
      catch { /* Storage may be disabled. */ }
    }
  };
  const names = ["入门", "简单", "普通", "困难", "专家"];
  const pieceNames = { K: "帥", A: "仕", B: "相", N: "馬", R: "車", C: "炮", P: "兵",
    k: "將", a: "士", b: "象", n: "馬", r: "車", c: "砲", p: "卒" };
  const sideName = side => side === 1 ? "红方" : "黑方";
  const button = (id, label, primary = false) => `<button class="action ${primary ? "primary" : ""}" id="${id}">${label}</button>`;
  const options = (labels, values) => labels.map((label, i) => `<option value="${values?.[i] ?? i}">${label}</option>`).join("");
  const select = (id, label, labels, values) => `<label class="setting">${label}<select id="${id}">${options(labels, values)}</select></label>`;
  const time = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const active = (element, value) => element.setAttribute("aria-pressed", String(value));
  const matching = (a, b) => a?.[0] === b?.[0] && a?.[1] === b?.[1];
  const xGame = {
    ai: store.get("xiangqi", null), puzzle: null, index: store.get("puzzleIndex", 0),
    solved: new Set(store.get("solved", [])), mode: store.get("xiangqiMode", "ai"), selection: null, hint: null,
    working: false, message: "", worker: null, timer: null
  };
  const gGame = { board: Array(225).fill(0), turn: 1, mode: 0, level: 1, history: [], chain: null, timer: null };
  const mGame = { level: 0, running: false, flagMode: false };
  let page = "", tick;

  function grid(xiangqi, flip = false) {
    const cols = xiangqi ? 9 : 15, rows = xiangqi ? 10 : 15;
    const x0 = xiangqi ? 6.5 : 5, y0 = xiangqi ? 6 : 5;
    const x = col => x0 + col * (100 - 2 * x0) / (cols - 1);
    const y = row => y0 + row * (100 - 2 * y0) / (rows - 1);
    const lines = [];
    const line = (a, b, c, d) => lines.push(`<line x1="${x(a)}" y1="${y(b)}" x2="${x(c)}" y2="${y(d)}"/>`);
    for (let row = 0; row < rows; row++) line(0, row, cols - 1, row);
    for (let col = 0; col < cols; col++) {
      if (xiangqi && col > 0 && col < 8) { line(col, 0, col, 4); line(col, 5, col, 9); }
      else line(col, 0, col, rows - 1);
    }
    if (xiangqi) {
      for (const row of [0, 7]) { line(3, row, 5, row + 2); line(5, row, 3, row + 2); }
    }
    const stars = xiangqi
      ? `<text x="29" y="51.3">楚 河</text><text x="71" y="51.3">漢 界</text>`
      : [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]].map(([col, row]) => `<circle cx="${x(col)}" cy="${y(row)}" r=".65"/>`).join("");
    let html = `<svg aria-hidden="true" class="board-grid" viewBox="0 0 100 100" preserveAspectRatio="none">
      <g stroke="#704d2a" stroke-width=".24">${lines.join("")}</g>
      <g text-anchor="middle" fill="#674621" font-size="5" font-family="KaiTi, serif">${stars}</g></svg>`;
    for (let square = 0; square < cols * rows; square++) {
      const logical = flip ? cols * rows - 1 - square : square;
      html += `<button class="point" data-square="${logical}" style="left:${x(square % cols)}%;top:${y(Math.floor(square / cols))}%"></button>`;
    }
    return html;
  }
  function heading(title) {
    return `<div class="page-title"><h1>${title}</h1><a href="#home">返回大厅 ↗</a></div>`;
  }
  function home() {
    const entry = (href, artClass, art, title, summary) => `<a class="card" href="#${href}">
      <div class="card-art ${artClass}" aria-hidden="true">${art}</div>
      <div class="card-text"><h2>${title}</h2><p>${summary}</p><strong>开始游戏 →</strong></div></a>`;
    main.innerHTML = `<section class="hero"><h1>棋苑</h1><p>下象棋、连五子、扫地雷。</p></section><div class="cards">
      ${entry("xiangqi", "art-x", '<span class="disc red">車</span>', "中国象棋", "五档人机 · 20 关残局")}
      ${entry("gomoku", "art-g", '<div class="stones"><i></i><i></i></div>', "五子棋", "人机对弈 · 同屏双人")}
      ${entry("mines", "art-m", '<div class="mini"><b>1</b><b></b><b>2</b><b></b><b>⚑</b><b></b><b>1</b><b>2</b><b></b></div>', "扫雷", "三档难度 · 最佳用时")}
      </div>`;
  }
  function newX(settings = {}) {
    const { level = 2, human = 1, minutes = 0 } = settings;
    return { level, human, minutes, board: Chess.parse(Chess.START), side: 1,
      clocks: [minutes * 60, minutes * 60], turns: [], trace: [], result: "" };
  }
  const currentX = () => xGame.mode === "ai" ? xGame.ai : xGame.puzzle;
  function saveX() {
    if (xGame.mode === "ai") store.set("xiangqi", xGame.ai);
    else store.set("puzzle", xGame.puzzle);
  }
  function stopX() {
    clearTimeout(xGame.timer);
    xGame.worker?.terminate();
    xGame.worker = null;
    xGame.working = false;
  }
  function startPuzzle(index, resume) {
    stopX();
    const saved = resume && store.get("puzzle", null);
    xGame.index = index;
    store.set("puzzleIndex", index);
    xGame.puzzle = saved && saved.index === index ? saved : {
      index, board: Chess.parse(PUZZLES[index].fen), side: 1, turns: [], trace: [], result: "", left: PUZZLES[index].turns
    };
    xGame.selection = xGame.hint = null;
    saveX();
  }
  function xiangqi() {
    xGame.ai ??= newX();
    if (!xGame.puzzle) {
      const mode = xGame.mode;
      xGame.mode = "puzzle";
      startPuzzle(xGame.index, true);
      xGame.mode = mode;
    }
    main.innerHTML = `${heading("中国象棋")}
      <div class="switch">${button("human", "人机对弈")}${button("puzzle", "残局挑战")}</div>
      <div class="layout" style="margin-top:14px">
        <div class="table"><div id="x-board" class="wood x-board" role="group" aria-label="中国象棋棋盘"></div></div>
        <section class="panel" id="x-panel"></section>
      </div>`;
    $("#human").onclick = () => switchX("ai");
    $("#puzzle").onclick = () => switchX("puzzle");
    renderX();
  }
  function switchX(mode) {
    if (xGame.mode === mode) return;
    stopX();
    xGame.mode = mode;
    store.set("xiangqiMode", mode);
    xGame.selection = xGame.hint = null;
    xGame.message = "";
    renderX();
  }
  function renderX() {
    const ai = xGame.mode === "ai", game = currentX();
    active($("#human"), ai);
    active($("#puzzle"), !ai);
    $("#x-board").innerHTML = grid(true, ai && game.human === -1);
    $("#x-board").onclick = event => {
      const point = event.target.closest("[data-square]");
      if (point) clickX(+point.dataset.square);
    };
    $("#x-panel").innerHTML = ai
      ? `<h2>人机对弈</h2><div id="x-status" class="status" role="status"></div>
        <div class="clocks"><span id="red-clock" class="clock"></span><span id="black-clock" class="clock"></span></div>
        ${select("x-level", "AI 难度", names)}${select("x-side", "执棋", ["执红 · 先行", "执黑 · 后行"], [1, -1])}
        ${select("x-time", "每方时间", ["不限时", "5 分钟", "10 分钟", "20 分钟"], [0, 5, 10, 20])}
        <div class="controls">${button("x-new", "新开一局", true)}${button("x-undo", "悔棋")}</div>
        <small>选择棋子即可查看合法落点。更改设置后，点「新开一局」生效。</small>`
      : `<h2>${PUZZLES[xGame.index].name}</h2><p>${PUZZLES[xGame.index].type} · 红先，${PUZZLES[xGame.index].turns} 步内取胜</p>
        <div id="x-status" class="status" role="status"></div>
        <div class="controls">${button("x-hint", "提示", true)}${button("x-new", "重来")}${button("x-next", "下一关")}</div>
        <small>通关 ${xGame.solved.size} / ${PUZZLES.length}</small>
        <div class="puzzles">${PUZZLES.map((p, i) => `<button class="action ${xGame.solved.has(i) ? "won" : ""}" data-puzzle="${i}" aria-label="第 ${i + 1} 关，${p.name}${xGame.solved.has(i) ? "，已通关" : ""}">${i + 1}</button>`).join("")}</div>`;
    if (ai) {
      $("#x-level").value = game.level;
      $("#x-side").value = game.human;
      $("#x-time").value = game.minutes;
      $("#x-undo").onclick = undoX;
    } else {
      for (const el of main.querySelectorAll("[data-puzzle]")) {
        active(el, +el.dataset.puzzle === xGame.index);
        el.onclick = () => { startPuzzle(+el.dataset.puzzle); xGame.message = ""; renderX(); };
      }
      $("#x-next").disabled = xGame.index === PUZZLES.length - 1;
      $("#x-next").onclick = () => { startPuzzle(xGame.index + 1); xGame.message = ""; renderX(); };
      $("#x-hint").onclick = () => {
        if (game.result || xGame.working || game.side !== 1) return;
        const move = (!game.trace.length && PUZZLES[game.index].hint) || Chess.mateMoves(game.board, 1, game.left * 2 - 1)[0];
        xGame.hint = move ?? null;
        xGame.selection = move?.[0] ?? null;
        xGame.message = move ? "按高亮提示走子" : "剩余步数内无必胜着，试试重来。";
        updateX();
      };
    }
    $("#x-new").onclick = () => {
      if (ai) {
        const settings = { level: +$("#x-level").value, human: +$("#x-side").value, minutes: +$("#x-time").value };
        stopX();
        xGame.ai = newX(settings);
        saveX();
      } else startPuzzle(xGame.index);
      xGame.selection = xGame.hint = null;
      xGame.message = "";
      renderX();
    };
    updateX();
    scheduleX();
  }
  function updateX() {
    const game = currentX(), ai = xGame.mode === "ai";
    const legal = xGame.selection === null ? [] : Chess.legal(game.board, game.side, xGame.selection).map(move => move[1]);
    const check = Chess.inCheck(game.board, game.side);
    const last = game.trace.at(-1)?.move ?? [];
    for (const el of main.querySelectorAll("#x-board .point")) {
      const square = +el.dataset.square, piece = game.board[square], side = Chess.color(piece);
      el.className = "point";
      if (side === 1) el.classList.add("red");
      if (last.includes(square)) el.classList.add("last");
      if (square === xGame.selection) el.classList.add("selected");
      if (legal.includes(square)) el.classList.add("target");
      if (xGame.hint?.includes(square)) el.classList.add("hint");
      if (check && piece === (game.side === 1 ? "K" : "k")) el.classList.add("checked");
      el.innerHTML = piece ? `<span class="disc">${pieceNames[piece]}</span>` : "";
      el.setAttribute("aria-label", `${square % 9 + 1} 列 ${Math.floor(square / 9) + 1} 行 ${piece ? sideName(side) + pieceNames[piece] : "空位"}`);
    }
    const status = game.result || xGame.message || (xGame.working ? "AI 正在思考…" : `${sideName(game.side)}走棋`);
    $("#x-status").textContent = status + (!game.result && check ? " · 将军" : "");
    if (ai) {
      $("#x-undo").disabled = !game.turns.some(entry => entry.side === game.human);
      for (const [side, id] of [[1, "red"], [-1, "black"]]) {
        const el = $(`#${id}-clock`);
        const clock = game.clocks[side === 1 ? 0 : 1];
        el.textContent = sideName(side) + " " + (game.minutes ? time(clock) : "不限时");
        el.classList.toggle("active", game.side === side && !game.result);
      }
    } else $("#x-hint").disabled = Boolean(game.result || xGame.working);
  }
  function clickX(square) {
    const game = currentX(), human = xGame.mode === "ai" ? game.human : 1;
    if (game.result || xGame.working || game.side !== human) return;
    const move = xGame.selection === null ? undefined : Chess.legal(game.board, game.side, xGame.selection)
      .find(([, to]) => to === square);
    if (move) {
      commitX(move);
      scheduleX();
      return;
    }
    xGame.selection = Chess.color(game.board[square]) === human && xGame.selection !== square ? square : null;
    xGame.hint = null;
    xGame.message = "";
    updateX();
  }
  function commitX(move) {
    const game = currentX(), ai = xGame.mode === "ai", turn = game.side;
    if (ai) game.turns.push({ side: turn, board: game.board, clocks: game.clocks.slice() });
    if (!ai && turn === 1) game.left--;
    const capture = game.board[move[1]];
    game.board = Chess.play(game.board, move);
    game.side = -turn;
    const check = Chess.inCheck(game.board, game.side), ended = !Chess.legal(game.board, game.side).length;
    game.trace.push({ move, side: turn, check, irreversible: Boolean(capture) || game.board[move[1]]?.toLowerCase() === "p", key: Chess.fen(game.board, game.side).split(" ").slice(0, 2).join(" ") });
    xGame.selection = xGame.hint = null;
    xGame.message = "";
    if (!ai) {
      if (ended && turn === 1) {
        game.result = "挑战成功！";
        xGame.solved.add(xGame.index);
        store.set("solved", [...xGame.solved]);
      } else if (ended || (turn === 1 && game.left <= 0)) game.result = "挑战未通过，试试重来。";
    } else if (ended) game.result = `${sideName(turn)}胜 · ${check ? "将死" : "困毙"}`;
    else {
      const key = game.trace.at(-1).key;
      const repeats = game.trace.flatMap((entry, index) => entry.key === key ? [index] : []);
      if (repeats.length >= 3) {
        const cycle = game.trace.slice(repeats.at(-3) + 1);
        const perpetual = [1, -1].filter(side => cycle.filter(entry => entry.side === side).every(entry => entry.check));
        game.result = perpetual.length === 1 ? `${sideName(-perpetual[0])}胜 · 对方长将` : "和棋 · 局面重复";
      } else if (game.trace.length >= 120 && game.trace.slice(-120).every(entry => !entry.irreversible)) {
        game.result = "和棋 · 连续 60 回合未吃子或走兵";
      }
    }
    saveX();
    if (!ai && game.result === "挑战成功！") renderX();
    else updateX();
  }
  function undoX() {
    const game = xGame.ai;
    const index = game.turns.findLastIndex(entry => entry.side === game.human);
    if (index === -1) return;
    stopX();
    const snapshot = game.turns[index];
    game.board = snapshot.board;
    game.clocks = snapshot.clocks;
    game.side = snapshot.side;
    game.turns.length = game.trace.length = index;
    game.result = xGame.message = "";
    xGame.selection = xGame.hint = null;
    saveX();
    updateX();
  }
  function scheduleX() {
    const game = currentX(), ai = xGame.mode === "ai";
    if (game.result || xGame.working || game.side === (ai ? game.human : 1)) return;
    xGame.working = true;
    updateX();
    const finish = (move, degraded) => {
      if (page !== "xiangqi" || game !== currentX() || game.result) return;
      stopX();
      if (move) commitX(move);
      if (degraded && !game.result) { xGame.message = "专家引擎未启动，本回合使用内置 AI。"; updateX(); }
    };
    const simple = (level, degraded = false) => {
      const local = () => finish(ai ? Chess.choose(game.board, game.side, level)
        : Chess.puzzleReply(game.board, game.side, game.left), degraded);
      try {
        const worker = new Worker("ai-worker.js");
        xGame.worker = worker;
        worker.onmessage = ({data}) => finish(data, degraded);
        worker.onerror = local;
        worker.postMessage({ board: game.board, side: game.side, level, puzzle: !ai, left: game.left });
      } catch {
        local();
      }
    };
    xGame.timer = setTimeout(() => {
      if (!ai || game.level < 4) { simple(game.level ?? 3); return; }
      const initialize = async () => {
        if (!crossOriginIsolated && navigator.serviceWorker && /^https?:$/.test(location.protocol)) {
          try {
            await navigator.serviceWorker.register("offline.js");
            if (!navigator.serviceWorker.controller) {
              await Promise.race([
                new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true })),
                new Promise(resolve => setTimeout(resolve, 3000))
              ]);
            }
            if (!crossOriginIsolated && navigator.serviceWorker.controller && !sessionStorage.getItem("qiyuan/expert-reload")
                && currentX() === game && page === "xiangqi" && xGame.working) {
              sessionStorage.setItem("qiyuan/expert-reload", "1");
              location.reload();
              return false;
            }
          } catch { /* Use the in-app engine when unavailable. */ }
        }
        return true;
      };
      initialize().then(proceed => {
        if (!proceed || currentX() !== game || page !== "xiangqi" || !xGame.working) return;
        if (!crossOriginIsolated) { simple(4, true); return; }
        try { sessionStorage.removeItem("qiyuan/expert-reload"); } catch { /* Storage may be disabled. */ }
        const fallback = () => {
          stopX();
          xGame.working = true;
          simple(4, true);
        };
        try {
          const worker = new Worker("engine/expert.js");
          xGame.worker = worker;
          worker.onerror = fallback;
          xGame.timer = setTimeout(fallback, 12000);
          worker.onmessage = ({data}) => {
            const move = Chess.legal(game.board, game.side).find(candidate => matching(candidate, data.move));
            if (move) finish(move, false);
            else fallback();
          };
          worker.postMessage({ fen: Chess.fen(game.board, game.side) });
        } catch { fallback(); }
      });
    }, 130);
  }
  function gomoku() {
    main.innerHTML = `${heading("五子棋")}
      <div class="layout">
        <div class="table"><div class="wood g-board" id="g-board" role="group" aria-label="五子棋棋盘">${grid(false)}</div></div>
        <section class="panel"><h2>对弈设置</h2><div id="g-status" class="status" role="status"></div>
          ${select("g-mode", "模式", ["人机对弈", "同屏双人"])}
          ${select("g-level", "AI 难度", ["简单", "普通", "困难"])}
          <div class="controls">${button("g-new", "新开一局", true)}${button("g-undo", "悔棋")}</div>
          <small>黑棋先行。横、竖或斜向连成五子或更多即可获胜，无禁手。</small>
        </section>
      </div>`;
    $("#g-mode").value = gGame.mode;
    $("#g-level").value = gGame.level;
    $("#g-level").disabled = gGame.mode === 1;
    $("#g-mode").onchange = () => { $("#g-level").disabled = +$("#g-mode").value === 1; };
    $("#g-new").onclick = () => {
      clearTimeout(gGame.timer);
      Object.assign(gGame, { board: Array(225).fill(0), turn: 1, mode: +$("#g-mode").value,
        level: +$("#g-level").value, history: [], chain: null });
      updateG();
    };
    $("#g-undo").onclick = () => {
      if (!gGame.history.length) return;
      clearTimeout(gGame.timer);
      const count = gGame.mode || gGame.history.at(-1).side === 1 ? 1 : 2;
      let removed;
      for (let i = 0; i < count && gGame.history.length; i++) {
        removed = gGame.history.pop();
        gGame.board[removed.square] = 0;
      }
      gGame.turn = removed.side;
      gGame.chain = null;
      updateG();
    };
    $("#g-board").onclick = event => {
      const point = event.target.closest("[data-square]");
      if (!point || (!gGame.mode && gGame.turn === 2)) return;
      placeG(+point.dataset.square);
      scheduleG();
    };
    updateG();
    scheduleG();
  }
  function updateG() {
    const { board, turn, chain, history } = gGame;
    for (const el of main.querySelectorAll("#g-board .point")) {
      const square = +el.dataset.square, side = board[square];
      el.className = "point";
      if (square === history.at(-1)?.square) el.classList.add("last");
      if (chain?.includes(square)) el.classList.add("winning");
      el.innerHTML = side ? `<span class="stone ${side === 1 ? "black" : "white"}"></span>` : "";
      el.setAttribute("aria-label", `${square % 15 + 1} 列 ${Math.floor(square / 15) + 1} 行 ${["空位", "黑棋", "白棋"][side]}`);
    }
    const side = turn === 1 ? "黑棋" : "白棋";
    $("#g-status").textContent = chain ? `${side}获胜` : history.length === 225 ? "和棋 · 棋盘已满"
      : !gGame.mode && turn === 2 ? "AI 正在思考…" : `${side}落子`;
    $("#g-undo").disabled = !history.length;
  }
  function placeG(square) {
    if (gGame.chain || gGame.board[square] !== 0) return;
    gGame.board[square] = gGame.turn;
    gGame.history.push({ square, side: gGame.turn });
    gGame.chain = Games.winning(gGame.board, square, gGame.turn);
    if (!gGame.chain) gGame.turn = 3 - gGame.turn;
    updateG();
  }
  function scheduleG() {
    clearTimeout(gGame.timer);
    if (gGame.mode || gGame.turn !== 2 || gGame.chain || gGame.history.length === 225) return;
    gGame.timer = setTimeout(() => placeG(Games.gomokuMove(gGame.board, 2, gGame.level)), 160);
  }
  function newMine(level) {
    Object.assign(mGame, { level, grid: null, open: new Set(), flags: new Set(), elapsed: 0,
      running: false, flagMode: false, result: "", exploded: -1 });
  }
  const mineSize = () => Games.mineLevels[mGame.level];
  function mines() {
    if (!mGame.open) newMine(0);
    main.innerHTML = `${heading("扫雷")}<div class="layout">
      <div class="table mine-wrap"><div class="field" id="field" role="group" aria-label="扫雷雷区"></div></div>
      <section class="panel"><h2>雷区设置</h2><div class="readout"><span id="m-left"></span><span id="m-time"></span></div>
        <div id="m-status" class="status" role="status"></div>
        ${select("m-level", "难度", ["初级 · 9 × 9 · 10 雷", "中级 · 16 × 16 · 40 雷", "高级 · 30 × 16 · 99 雷"])}
        <div class="controls">${button("m-new", "重新布雷", true)}${button("m-flag", "插旗模式")}</div>
        <small id="m-best"></small><small>点按翻格，右键或长按插旗。高级雷区可左右滑动。</small>
      </section></div>`;
    $("#m-level").value = mGame.level;
    const reset = () => { newMine(+$("#m-level").value); buildMine(); };
    $("#m-new").onclick = reset;
    $("#m-level").onchange = reset;
    $("#m-flag").onclick = () => { mGame.flagMode = !mGame.flagMode; updateMine(); };
    buildMine();
  }
  function buildMine() {
    const [cols, rows] = mineSize(), field = $("#field");
    field.style.setProperty("--cols", cols);
    field.style.setProperty("--field-width", cols * 35 + "px");
    field.classList.toggle("wide", cols === 30);
    field.innerHTML = Array.from({length: cols * rows}, (_, cell) => `<button class="cell" data-cell="${cell}"></button>`).join("");
    let hold, held = false, start;
    const point = event => event.target.closest("[data-cell]");
    field.oncontextmenu = event => {
      const el = point(event);
      if (!el) return;
      event.preventDefault();
      if (!held && (!start || start.type === "mouse")) flagMine(+el.dataset.cell);
    };
    field.onpointerdown = event => {
      const el = point(event);
      held = false;
      start = { x: event.clientX, y: event.clientY, type: event.pointerType };
      if (!el || event.pointerType === "mouse") return;
      hold = setTimeout(() => { held = true; flagMine(+el.dataset.cell); }, 460);
    };
    field.onpointermove = event => {
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) clearTimeout(hold);
    };
    field.onpointerup = field.onpointercancel = field.onpointerleave = () => clearTimeout(hold);
    field.onclick = event => {
      const el = point(event);
      if (!el) return;
      if (held && event.detail !== 0) { held = false; return; }
      if (mGame.flagMode) flagMine(+el.dataset.cell);
      else openMine(+el.dataset.cell);
    };
    updateMine();
  }
  function updateMine() {
    const [cols, , count] = mineSize();
    for (const el of $("#field").children) {
      const i = +el.dataset.cell, value = mGame.grid?.[i], open = mGame.open.has(i);
      const mine = mGame.result && value === -1, flag = mGame.flags.has(i);
      el.className = "cell";
      el.dataset.number = open ? value : "";
      el.classList.toggle("open", Boolean(open || mine));
      el.classList.toggle("boom", i === mGame.exploded);
      el.classList.toggle("flag", flag);
      el.textContent = mine && mGame.exploded >= 0 ? "✹" : flag || mine ? "⚑" : open && value ? value : "";
      const label = mine ? "地雷" : flag ? "已插旗" : open ? (value ? `周围 ${value} 雷` : "安全空格") : "未翻开";
      el.setAttribute("aria-label", `${Math.floor(i / cols) + 1} 行 ${i % cols + 1} 列，${label}`);
    }
    $("#m-left").textContent = "剩余雷数 " + (count - mGame.flags.size);
    $("#m-time").textContent = "用时 " + time(mGame.elapsed);
    $("#m-status").textContent = mGame.result || (mGame.grid ? "寻找安全格" : "首次翻格及周围一圈安全");
    const best = store.get("mineBest", {})[mGame.level];
    $("#m-best").textContent = "本档最佳用时 " + (best === undefined ? "暂无" : time(best));
    active($("#m-flag"), mGame.flagMode);
  }
  function flagMine(cell) {
    if (mGame.result || mGame.open.has(cell)) return;
    if (mGame.flags.has(cell)) mGame.flags.delete(cell);
    else if (mGame.flags.size < mineSize()[2]) mGame.flags.add(cell);
    updateMine();
  }
  function openMine(cell) {
    if (mGame.result || mGame.flags.has(cell)) return;
    const [cols, rows, count] = mineSize();
    if (!mGame.grid) {
      mGame.grid = Games.mineBoard(cols, rows, count, cell);
      mGame.running = true;
    }
    let reveal = [cell];
    if (mGame.open.has(cell)) {
      const around = Games.neighbors(cell, cols, rows);
      if (around.filter(square => mGame.flags.has(square)).length !== mGame.grid[cell]) return;
      reveal = around.filter(square => !mGame.flags.has(square));
    }
    for (const square of reveal) {
      if (mGame.grid[square] === -1) {
        mGame.exploded = square;
        mGame.result = "踩到地雷了。";
        break;
      }
      Games.flood(mGame.grid, mGame.open, mGame.flags, square, cols, rows);
    }
    if (!mGame.result && mGame.open.size === cols * rows - count) {
      mGame.result = "扫雷成功！";
      mGame.flags = new Set(mGame.grid.flatMap((value, index) => value === -1 ? [index] : []));
      const best = store.get("mineBest", {});
      best[mGame.level] = Math.min(best[mGame.level] ?? Infinity, mGame.elapsed);
      store.set("mineBest", best);
    }
    if (mGame.result) mGame.running = false;
    updateMine();
  }
  function route() {
    stopX();
    clearTimeout(gGame.timer);
    clearInterval(tick);
    xGame.selection = xGame.hint = null;
    xGame.message = "";
    const routes = { xiangqi, gomoku, mines, home };
    const requested = location.hash.slice(1);
    page = Object.hasOwn(routes, requested) ? requested : "home";
    for (const item of document.querySelectorAll("nav a")) {
      if (item.hash === "#" + page) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
    routes[page]();
    if (page === "xiangqi") {
      tick = setInterval(() => {
        const game = xGame.ai;
        if (xGame.mode !== "ai" || !game.minutes || game.result) return;
        const index = game.side === 1 ? 0 : 1;
        game.clocks[index] = Math.max(0, game.clocks[index] - 1);
        if (!game.clocks[index]) {
          game.result = `${sideName(-game.side)}胜 · 对方超时`;
          stopX();
          updateX();
        } else {
          $(index === 0 ? "#red-clock" : "#black-clock").textContent = sideName(game.side) + " " + time(game.clocks[index]);
        }
        saveX();
      }, 1000);
    } else if (page === "mines") {
      tick = setInterval(() => {
        if (mGame.running) $("#m-time").textContent = "用时 " + time(++mGame.elapsed);
      }, 1000);
    }
  }
  if (navigator.serviceWorker && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("offline.js").catch(() => {});
  }
  window.addEventListener("hashchange", route);
  route();
})();
