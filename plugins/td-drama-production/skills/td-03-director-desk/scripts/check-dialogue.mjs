import { readFileSync } from "node:fs";

// Compare the approved script against inspect order, never against the plan.
const { script, speakers, shots } = JSON.parse(readFileSync(0, "utf8"));
const spoken = shots.flatMap(({ id, audio }) =>
  (audio?.dialogue ?? []).map(({ characterId, text }) => ({
    id,
    characterId,
    text,
  }))
);
const lines = script.split(/\r?\n/);
const cue = /^>\s*@\s*(.+?)(?:\s+\*\(.*\)\*)?\s*$/;
let index = 0;
let turns = 0;

function mismatch(reason, line) {
  console.log(JSON.stringify({ reason, line, shot: spoken[index]?.id, turns }));
  process.exit(1);
}

for (let i = 0; i < lines.length; i++) {
  const name = lines[i].match(cue)?.[1];
  if (!name) {
    if (/^>\s*\S/.test(lines[i])) {
      mismatch("unexpected-quote", i + 1);
    }
    continue;
  }
  if (!(Object.hasOwn(speakers, name) && speakers[name])) {
    mismatch("unknown-speaker", i + 1);
  }
  const source = lines[++i];
  let rest = source?.match(/^>\s*(\S.*)$/)?.[1];
  if (!rest || cue.test(source)) {
    mismatch("missing-source-line", i + 1);
  }
  while (rest) {
    const part = spoken[index];
    if (!part) {
      mismatch("missing-dialogue", i + 1);
    }
    if (part.characterId !== speakers[name]) {
      mismatch("speaker", i + 1);
    }
    if (!(part.text && rest.startsWith(part.text))) {
      mismatch("text", i + 1);
    }
    rest = rest.slice(part.text.length);
    index++;
  }
  turns++;
}
if (index !== spoken.length) {
  mismatch("extra-dialogue");
}
console.log(JSON.stringify({ turns, parts: index }));
