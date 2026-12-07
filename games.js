(() => {
  const directions = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const index = (x, y) => x >= 0 && x < 15 && y >= 0 && y < 15 ? y * 15 + x : -1;
  function line(board, square, side, dx, dy) {
    const x = square % 15, y = Math.floor(square / 15);
    const chain = [square];
    let open = 0;
    for (const sign of [-1, 1]) {
      let step = 1, next = index(x + dx * sign, y + dy * sign);
      while (board[next] === side) {
        chain.push(next);
        step++;
        next = index(x + dx * sign * step, y + dy * sign * step);
      }
      if (board[next] === 0) open++;
    }
    return { chain, open };
  }
  function winning(board, square, side) {
    return directions.map(([dx, dy]) => line(board, square, side, dx, dy).chain).find(chain => chain.length >= 5);
  }
  function potential(board, square, side) {
    return directions.reduce((sum, [dx, dy]) => {
      const {chain, open} = line(board, square, side, dx, dy);
      if (chain.length >= 5) return sum + 1000000;
      return sum + [[0, 0, 0], [0, 1, 3], [0, 5, 21], [0, 29, 155], [0, 250, 4200]][chain.length][open];
    }, 0);
  }
  function gomokuMove(board, side, difficulty) {
    if (board.every(piece => !piece)) return 112;
    const options = board.flatMap((piece, square) => {
      if (piece) return [];
      const attack = potential(board, square, side), defense = potential(board, square, 3 - side);
      const center = 14 - Math.abs(square % 15 - 7) - Math.abs(Math.floor(square / 15) - 7);
      const score = attack * 1.15 + defense * [.25, .88, 1][difficulty] + center * .07;
      return [{ square, attack, defense, score }];
    }).sort((a, b) => b.score - a.score);
    const win = options.find(option => option.attack >= 1000000);
    if (win) return win.square;
    if (difficulty) {
      const block = options.find(option => option.defense >= 1000000);
      if (block) return block.square;
    }
    if (!difficulty) return options[Math.floor(Math.random() * Math.min(5, options.length))]?.square;
    if (difficulty === 1) return options[0]?.square;
    let best = options[0], bestValue = -Infinity;
    for (const option of options.slice(0, 10)) {
      board[option.square] = side;
      let danger = 0;
      for (const reply of options) {
        if (board[reply.square]) continue;
        const threat = potential(board, reply.square, 3 - side);
        danger = Math.max(danger, threat);
      }
      board[option.square] = 0;
      const value = option.score - danger * .85;
      if (value > bestValue) { best = option; bestValue = value; }
    }
    return best?.square;
  }
  const mineLevels = [[9, 9, 10], [16, 16, 40], [30, 16, 99]];
  function neighbors(index, cols, rows) {
    const x = index % cols, y = Math.floor(index / cols), adjacent = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && x + dx >= 0 && x + dx < cols && y + dy >= 0 && y + dy < rows) {
          adjacent.push(index + dy * cols + dx);
        }
      }
    }
    return adjacent;
  }
  function mineBoard(cols, rows, count, first, random = Math.random) {
    const safe = new Set([first, ...neighbors(first, cols, rows)]);
    const options = Array.from({length: cols * rows}, (_, i) => i).filter(i => !safe.has(i));
    const mines = new Set();
    for (let n = 0; n < count; n++) {
      const pick = Math.floor(random() * options.length);
      mines.add(options[pick]);
      options[pick] = options[options.length - 1];
      options.pop();
    }
    return Array.from({length: cols * rows}, (_, i) => mines.has(i) ? -1
      : neighbors(i, cols, rows).filter(cell => mines.has(cell)).length);
  }
  function flood(board, open, flags, first, cols, rows) {
    const queue = [first];
    while (queue.length) {
      const cell = queue.pop();
      if (open.has(cell) || flags.has(cell) || board[cell] === -1) continue;
      open.add(cell);
      if (board[cell] === 0) queue.push(...neighbors(cell, cols, rows));
    }
  }
  globalThis.Games = { gomokuMove, winning, mineLevels, neighbors, mineBoard, flood };
})();
