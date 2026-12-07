importScripts("chess.js");
onmessage = ({data: { board, side, level, puzzle, left }}) => {
  postMessage(puzzle ? Chess.puzzleReply(board, side, left) : Chess.choose(board, side, level));
};
