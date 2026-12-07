(() => {
  const START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR";
  const values = { k: 10000, r: 950, c: 460, n: 430, b: 210, a: 210, p: 105 };
  const color = piece => piece && (piece === piece.toUpperCase() ? 1 : -1);
  const valid = (x, y) => x >= 0 && x < 9 && y >= 0 && y < 10;
  const palace = (x, y, side) => x >= 3 && x <= 5 && (side === 1 ? y >= 7 : y <= 2);
  const crossed = (y, side) => side === 1 ? y <= 4 : y >= 5;
  const axis = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  const diagonal = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  function parse(fen) {
    return [...fen.split(" ")[0].replaceAll("/", "").replace(/\d/g, n => ".".repeat(+n))]
      .map(piece => piece === "." ? null : piece);
  }
  function fen(board, side) {
    return Array.from({length: 10}, (_, row) => board.slice(row * 9, row * 9 + 9)
      .map(piece => piece || ".").join("").replace(/\.+/g, cells => cells.length)).join("/")
      + (side === 1 ? " w - - 0 1" : " b - - 0 1");
  }
  function targets(board, from) {
    const piece = board[from], side = color(piece), kind = piece.toLowerCase();
    const x = from % 9, y = Math.floor(from / 9);
    const result = [];
    function add(a, b) {
      if (valid(a, b) && color(board[b * 9 + a]) !== side) result.push(b * 9 + a);
    }
    switch (kind) {
      case "k":
        for (const [dx, dy] of axis) if (palace(x + dx, y + dy, side)) add(x + dx, y + dy);
        for (let row = y - side; valid(x, row); row -= side) {
          const target = board[row * 9 + x];
          if (!target) continue;
          if (target.toLowerCase() === "k" && color(target) !== side) add(x, row);
          break;
        }
        break;
      case "a":
        for (const [dx, dy] of diagonal) if (palace(x + dx, y + dy, side)) add(x + dx, y + dy);
        break;
      case "b":
        for (const [dx, dy] of diagonal) {
          if (!crossed(y + 2 * dy, side) && !board[(y + dy) * 9 + x + dx]) add(x + 2 * dx, y + 2 * dy);
        }
        break;
      case "n":
        for (const [dx, dy] of axis) {
          if (!valid(x + dx, y + dy) || board[(y + dy) * 9 + x + dx]) continue;
          add(x + 2 * dx + dy, y + 2 * dy + dx);
          add(x + 2 * dx - dy, y + 2 * dy - dx);
        }
        break;
      case "p":
        add(x, y - side);
        if (crossed(y, side)) { add(x - 1, y); add(x + 1, y); }
        break;
      case "r":
      case "c":
        for (const [dx, dy] of axis) {
          let screen = false;
          for (let a = x + dx, b = y + dy; valid(a, b); a += dx, b += dy) {
            const target = board[b * 9 + a];
            if (!screen && !target) add(a, b);
            if (!target) continue;
            if (kind === "r" || screen) { add(a, b); break; }
            screen = true;
          }
        }
        break;
    }
    return result;
  }
  function inCheck(board, side) {
    const king = board.indexOf(side === 1 ? "K" : "k");
    if (king === -1) return true;
    return board.some((piece, from) => color(piece) === -side && targets(board, from).includes(king));
  }
  function legal(board, side, onlyFrom) {
    if (!board.includes(side === 1 ? "K" : "k")) return [];
    const result = [];
    const start = onlyFrom ?? 0, end = onlyFrom === undefined ? 90 : onlyFrom + 1;
    for (let from = start; from < end; from++) {
      const piece = board[from];
      if (color(piece) !== side) continue;
      for (const to of targets(board, from)) {
        const capture = board[to];
        board[to] = piece;
        board[from] = null;
        const safe = !inCheck(board, side);
        board[from] = piece;
        board[to] = capture;
        if (safe) result.push([from, to]);
      }
    }
    return result;
  }
  function play(board, [from, to]) {
    const next = board.slice();
    next[to] = next[from];
    next[from] = null;
    return next;
  }
  function score(board, side) {
    return board.reduce((sum, piece, square) => {
      if (!piece) return sum;
      const owner = color(piece), kind = piece.toLowerCase();
      const y = Math.floor(square / 9), advance = owner === 1 ? 9 - y : y;
      const center = 4 - Math.abs(4 - square % 9);
      const position = kind === "p" ? advance * 9 + (advance >= 5 ? 28 + center * 5 : 0)
        : ["n", "r", "c"].includes(kind) ? center * 8 + advance * 3 : 0;
      return sum + (values[kind] + position) * owner * side;
    }, 0);
  }
  function ordered(board, side) {
    return legal(board, side).sort((a, b) => {
      const priority = ([from, to]) => board[to] ? values[board[to].toLowerCase()] * 10 - values[board[from].toLowerCase()] : 0;
      return priority(b) - priority(a);
    });
  }
  function choose(board, side, level, random = Math.random) {
    const moves = ordered(board, side);
    if (!moves.length) return null;
    if (level === 0) {
      if (random() < .55) return moves[Math.floor(random() * moves.length)];
      const ranked = moves.map(move => ({ move, value: score(play(board, move), side) + random() * 650 }));
      ranked.sort((a, b) => b.value - a.value);
      return ranked[0].move;
    }
    const depthCap = [1, 1, 3, 5, 7][level], budget = [0, 0, 3000, 12500, 34000][level];
    let nodes = 0, best = moves[0];
    const limit = {};
    function search(position, turn, depth, alpha, beta, ply) {
      if (++nodes > budget && budget) throw limit;
      if (!position.includes(turn === 1 ? "K" : "k")) return -90000 + ply;
      if (depth === 0) return score(position, turn);
      const options = ordered(position, turn);
      if (!options.length) return -90000 + ply;
      let value = -Infinity;
      for (const move of options) {
        const candidate = -search(play(position, move), -turn, depth - 1, -beta, -alpha, ply + 1);
        value = Math.max(value, candidate);
        alpha = Math.max(alpha, value);
        if (alpha >= beta) break;
      }
      return value;
    }
    for (let depth = 1; depth <= depthCap; depth++) {
      let value = -Infinity, candidate = best;
      try {
        const queue = [best, ...moves.filter(move => move !== best)];
        for (const move of queue) {
          const result = -search(play(board, move), -side, depth - 1, -Infinity, -value, 1);
          if (result > value) { value = result; candidate = move; }
        }
        best = candidate;
        if (value > 89000) break;
      } catch (error) {
        if (error !== limit) throw error;
        break;
      }
    }
    return best;
  }
  function mateMoves(board, side, plies) {
    function wins(position, turn, left) {
      const moves = ordered(position, turn);
      if (!moves.length) return turn !== side;
      if (!left) return false;
      const evaluate = move => wins(play(position, move), -turn, left - 1);
      return turn === side ? moves.some(evaluate) : moves.every(evaluate);
    }
    return ordered(board, side).filter(move => wins(play(board, move), -side, plies - 1));
  }
  function puzzleReply(board, side, left) {
    const replies = legal(board, side);
    const escapes = replies.filter(reply => !mateMoves(play(board, reply), -side, left * 2 - 1).length);
    const pool = escapes.length ? escapes : replies;
    const preferred = choose(board, side, 3);
    return pool.find(reply => reply[0] === preferred?.[0] && reply[1] === preferred?.[1]) ?? pool[0];
  }
  globalThis.Chess = { START, parse, fen, color, inCheck, legal, play, choose, mateMoves, puzzleReply };
})();
