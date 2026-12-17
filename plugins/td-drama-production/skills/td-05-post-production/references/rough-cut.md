# 可编辑粗剪

先核对全表和真实媒体，按原顺序保留缺镜。重剪已有版本时，先读取宿主返回的完整原始 config 作为 previous，另传授权替换的 replaceIds。仅替换同长度的镜头片源，保留调色、布局、时间和音轨。核对关联声音与字幕，需改时长或重新对齐则另建候选版。

用下列函数体准备本轮临时文件。开头加一行 `const input = …;`，用 JSON 序列化实际数据，禁止把剧本文字直接拼成代码。

- `key` 为本项目本集本版唯一短名，重投不变。`x,y` 选空位。`width,height,fps` 用约定画幅和交付帧率。`preview` 仅获准缺镜预览时为 true。
- `expectedIds` 来自签收时保存的本集完整镜序。`shots` 从新一次全量 inspect 逐镜取 `id,title,durationSec,production`，不筛选成功项。两份名单必须分别取证。
- `media` 按镜头 id 索引核实过的片源。每项 `ref` 是对应的 resultRef，`src` 是解析后的受管视频路径，`seconds` 和 `mediaType` 取自实际探测。按剪辑备注可给 `inSec` 和 `useSec`，默认从头取创作时长。未核实的项留空，不填示意值。

- 独立声轨 `audio[]` 传 shotId、name、src、offset、seconds、volume。字幕 `subtitles[]` 传 shotId、text、offset、seconds。offset 为相对本镜起点的秒数，seconds 为实际使用长，跨镜不能超出片尾。已含对白的视频不重复铺人声。需用完整外部混音替代片内声音时将该镜 media.volume 设为 0。

```js
if (!helpers.readVideoTimeline || !helpers.saveVideoTimeline) return { error: "timeline-unavailable" };
const { key, x, y, width, height, fps, shots, media, preview, expectedIds, audio = [], subtitles = [] } = input;
if (!Array.isArray(expectedIds) || expectedIds.length !== shots.length ||
    shots.some((s,i) => !s.id || s.id !== expectedIds[i])) return { error: "check-shot-order" };
const managed = src => typeof src === "string" && src.startsWith("design/") &&
  !/[\\%?#:]/.test(src) && src.split("/").every(part => part && part !== "." && part !== "..");
const positive = n => Number.isFinite(n) && n > 0;
if (!key || ![width, height, fps].every(positive) || !shots.length ||
    new Set(shots.map(s => s.id)).size !== shots.length) throw Error("invalid cut");
const timelineKey = "drama-" + key;
const { id, config: existing } = helpers.readVideoTimeline(timelineKey);
if (existing && !input.replaceIds) return { existing: id };
if (input.replaceIds && (!existing || !input.previous ||
    JSON.stringify(existing) !== JSON.stringify(input.previous)))
  return { error: "timeline-changed" };
const missing = [], elements = [], ranges = new Map(), starts = new Map();
let seconds = 0, from = 0;
for (const shot of shots) {
  const p = shot.production, take = media[shot.id];
  const use = p?.cut?.useSec ?? take?.useSec ?? shot.durationSec;
  const start = p?.cut?.inSec ?? take?.inSec ?? 0;
  starts.set(shot.id, from);
  seconds += use;
  const end = Math.round(seconds * fps), duration = end - from;
  if (!positive(use) || duration < 1 || !Number.isFinite(start) || start < 0)
    throw Error(shot.id);
  const base = { id: shot.id, name: shot.title || shot.id, from, duration,
    x: 0, y: 0, width, height, opacity: 1 };
  const trimStart = Math.round(start * fps);
  const src = take?.src;
  const ready = p?.status === "generated" && p.fingerprint &&
    p.fingerprint === p.lastGeneratedFingerprint && p.resultRef &&
    take?.ref === p.resultRef && managed(src) && take.mediaType === "video" &&
    !/\.(png|jpe?g|gif|webp|avif|wav|mp3|aac|m4a)$/i.test(src) &&
    !p.sources?.some(s => !s.itemId || !s.mediaPath) &&
    (!p.resultRef.includes("/") || p.resultRef === src) &&
    positive(take.seconds) && trimStart + duration <= Math.round(take.seconds * fps);
  if (ready) {
    const seen = ranges.get(src) ?? [];
    if (seen.some(r => !r.cut || !p.cut || (trimStart < r.end && trimStart + duration > r.start)))
      return { error: "duplicate-take", shotId: shot.id };
    seen.push({start: trimStart, end: trimStart + duration, cut: p.cut});
    ranges.set(src, seen);
    elements.push({ ...base, type: "video", src, trimStart, volume: take.volume === 0 ? 0 : 1,
      playbackRate: 1, loop: false, objectFit: "contain" });
  } else {
    missing.push(shot.id);
    elements.push({ ...base, type: "text", content: "缺镜 " + shot.id,
      color: "#ffffff", fontSize: 48, textAlign: "center" });
  }
  from = end;
}
if (missing.length === shots.length || (missing.length && preview !== true))
  return { missing };
function timing(cue) {
  const at = starts.get(cue.shotId) + Math.round((cue.offset ?? 0) * fps);
  const length = Math.round(cue.seconds * fps);
  if (!Number.isSafeInteger(at) || at < 0 || !Number.isSafeInteger(length) || length < 1 ||
      at + length > from || missing.includes(cue.shotId)) throw Error("check cue " + cue.shotId);
  return { from: at, duration: length };
}
const audioTracks = audio.map((cue,i) => {
  const volume = cue.volume ?? 1;
  if (!managed(cue.src) || !Number.isFinite(volume) || volume < 0 || volume > 1)
    throw Error("check audio " + cue.shotId);
  return { id: "audio-" + i, name: cue.name || cue.shotId, src: cue.src, ...timing(cue),
    trimStart: 0, playbackRate: 1, fadeIn: 0, fadeOut: 0, volume };
});
for (const [i,cue] of subtitles.entries()) {
  if (!cue.text?.trim()) throw Error("empty subtitle");
  elements.push({ id: "subtitle-" + i, name: cue.shotId, type: "text", role: "subtitle",
    content: cue.text, ...timing(cue), x: width * 0.06, y: height * 0.8,
    width: width * 0.88, height: height * 0.12, opacity: 1, fontSize: Math.round(Math.min(width,height)*0.044),
    fontFamily:"sans-serif",fontWeight:700,color:"#ffffff",textAlign:"center",strokeWidth:2,strokeColor:"#111111" });
}
// 编辑器按轨道顺序从上到下叠放。字幕在主画面上方，重叠音频分轨。
function lanes(clips, prefix) {
  const ends = [0];
  for (const clip of [...clips].sort((a,b) => a.from - b.from)) {
    let index = ends.findIndex(end => end <= clip.from);
    if (index < 0) index = ends.length;
    ends[index] = clip.from + clip.duration;
    clip.trackId = prefix + (index + 1);
  }
  return ends.map((_,i) => prefix + (i + 1));
}
const overlays = lanes(elements.filter(el => el.role === "subtitle"), "V");
const picture = "V" + (overlays.length + 1);
for (const el of elements) if (el.role !== "subtitle") el.trackId = picture;
const tracks = [...overlays, picture, ...lanes(audioTracks, "A")].map(id =>
  ({ id, name: id, type: id.startsWith("V") ? "video" : "audio", locked: false, muted: false }));
const savedConfig = { width, height, fps, tracks, elements, duration: from,
  audioTracks, background: "#101010", playbackRate: 1 };
if (existing) {
  const before = existing;
  const targets = new Set(input.replaceIds);
  const replacements = new Map(elements.filter(e => e.type === "video" && targets.has(e.id)).map(e => [e.id, e]));
  if (before.fps !== fps || missing.length || replacements.size !== targets.size || !targets.size)
    return { error: "check-replacement" };
  const updated = before.elements.map(el => {
    const next = replacements.get(el.id);
    if (!next) return el;
    if (el.type !== "video" || el.duration !== next.duration || el.retimeSource || el.linkedAudioId ||
        (el.playbackRate ?? 1) !== 1 || el.trimEnd !== undefined) throw Error("needs manual conform: " + el.id);
    replacements.delete(el.id);
    const { coverSrc, ...rest } = el;
    return { ...rest, src: next.src, trimStart: next.trimStart };
  });
  if (replacements.size) return { error: "unknown-clip" };
  helpers.saveVideoTimeline({ key: timelineKey, previous: before, config: { ...before, elements: updated }, x, y });
  return { id, replaced: [...targets] };
}
helpers.saveVideoTimeline({ key: timelineKey, config: savedConfig, x, y });
return { id, frames: from, missing };
```

按 `canvas-programming` 的写入规则执行。每份独立写入用新 requestId。已有 ID 只表示需回读，不能当作本次剪辑成功。

```bash
tdcanvas --project-id <projectId> --chat-id <chatId> --request-id <requestId> exec <canvasId> --file <file>
```

字幕在上层独立轨，正片在下层。同期音效、对白、配乐重叠时分到不同音轨。手工打开后检查视频和字幕能否分别选中。

另一次带相同项目和聊天约束的只读 exec，用 `helpers.readVideoTimeline("drama-" + key)` 回读同页工程，核对返回的 `id` 和 `config` 中的镜头顺序、媒体和帧边界。时间线的 `from`、`duration`、`trimStart` 均为帧。按累计秒数取整，不能逐镜取整再求和。

精剪沿用编辑器现有字段。字幕是 `elements` 中的 `type: "text", role: "subtitle"`，带内容、位置和帧区间。独立声音进 `audioTracks`，每条有唯一 id、name、src、from、duration 和 volume。新增轨道前读原值，更新后复核字、声、画三者的实际切点。
