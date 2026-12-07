importScripts("stockfish.js");

let engine;
const square = (file, rank) => (10 - Number(rank)) * 9 + file.charCodeAt(0) - 97;

function initialize() {
  return Stockfish({ mainScriptUrlOrBlob: new URL("stockfish.js", location.href).href }).then(async fish => {
    fish.postMessage("setoption name UCI_Variant value xiangqi");
    fish.postMessage("setoption name Threads value 1");
    fish.postMessage("setoption name Hash value 16");
    return fish;
  });
}

onmessage = async ({ data }) => {
  try {
    const fish = await (engine ??= initialize());
    const listener = message => {
      const move = /^bestmove ([a-i])(10|[1-9])([a-i])(10|[1-9])(?:\s|$)/.exec(message);
      if (move) {
        fish.removeMessageListener(listener);
        postMessage({ move: [square(move[1], move[2]), square(move[3], move[4])] });
      } else if (message.startsWith("bestmove")) {
        fish.removeMessageListener(listener);
        postMessage({ error: "引擎未返回合法着法" });
      }
    };
    fish.addMessageListener(listener);
    fish.postMessage("position fen " + data.fen);
    fish.postMessage("go movetime 950");
  } catch (error) {
    postMessage({ error: error.message });
  }
};
