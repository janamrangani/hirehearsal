// npm run eval:score opens the page where a person scores the sample answers.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { SCORE_SCALE } from "../lib/prompts.ts";
import { answersIn, FILES, read, samples, save } from "./data.ts";

const PORT = 4010;
const HOME = `http://localhost:${PORT}`;
const ids = new Set(answersIn(samples).map((a) => a.id));
const page = new URL("./label.html", import.meta.url);

createServer(async (req, res) => {
  const send = (status: number, body: unknown) =>
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

  if (req.method === "GET" && req.url === "/") {
    return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(readFileSync(page));
  }
  // A score stays fixed once the AI's is in, so seeing that can't change it.
  const locked = Object.keys(read(FILES.ai));
  if (req.method === "GET" && req.url === "/data") {
    return send(200, { samples, scale: SCORE_SCALE, scores: read<number>(FILES.human), locked });
  }
  if (req.method === "POST" && req.url === "/score" && req.headers.origin === HOME) {
    try {
      let body = "";
      for await (const part of req) body += part;
      const { id, score } = JSON.parse(body);
      if (locked.includes(id)) return send(409, { error: "The AI has already scored this one, so your score is locked." });
      if (!ids.has(id) || !Number.isInteger(score) || score < 1 || score > 10) return send(400, { error: "Not a score." });
      const scores = { ...read<number>(FILES.human), [id]: score };
      save(FILES.human, Object.fromEntries(Object.entries(scores).sort(([a], [b]) => a.localeCompare(b))));
      return send(200, { done: Object.keys(scores).length });
    } catch {
      return send(400, { error: "Couldn't save that." });
    }
  }
  send(404, { error: "Not found." });
}).listen(PORT, "127.0.0.1", () => console.log(`Score the answers at ${HOME}`));
