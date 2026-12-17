// Read-only. Input is the current tool output, never a title or prompt search.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const { task, items, shots } = JSON.parse(readFileSync(0, "utf8"));
const blocked = [];
const sources = [];
const operations = [];
const INVALID_PATH = /[\\?#:]/;
const managed = (path) =>
  typeof path === "string" &&
  path.startsWith("design/") &&
  !INVALID_PATH.test(path) &&
  path.split("/").every((part) => part && part !== "." && part !== "..");

function archive(snapshot) {
  if (
    snapshot.status !== "COMPLETED" ||
    !snapshot.taskId ||
    !snapshot.artifacts?.length
  ) {
    blocked.push({ reason: "no-completed-output" });
    return;
  }
  const voice = snapshot.artifacts.find((a) => a.type === "voice-profile");
  snapshot.artifacts.forEach((artifact, index) => {
    if (artifact.type === "voice-profile") {
      return;
    }
    const candidates = items.filter(
      (row) =>
        row.id &&
        row.mediaType === artifact.type &&
        managed(artifact.storagePath) &&
        row.filePath === artifact.storagePath &&
        row.metadata?.generation_id === snapshot.taskId &&
        row.metadata?.source_output_index === index
    );
    if (candidates.length !== 1) {
      blocked.push({
        index,
        reason: "unverified-output",
        matches: candidates.length,
      });
      return;
    }
    sources.push({
      index,
      sourceItemId: candidates[0].id,
      mediaPath: artifact.storagePath,
      ...(artifact.type === "audio" && voice?.voiceId
        ? { voiceId: voice.voiceId }
        : {}),
    });
  });
  if (voice && !blocked.length && !sources.some((s) => s.voiceId)) {
    blocked.push({ reason: "missing-voice-preview" });
  }
}

function refresh(shot, source) {
  const { assetId, role } = source;
  const rows = items.filter(
    (i) => i.metadata?.agent_custom?.dramaAssetId === assetId
  );
  const row = rows[0];
  const meta = row?.metadata?.agent_custom;
  if (
    rows.length !== 1 ||
    !row.id ||
    !managed(row.filePath) ||
    row.mediaType !== (role === "audio" ? "audio" : "image") ||
    meta.dramaStatus === "stale" ||
    (role === "audio" &&
      (meta.kind === "voice" || source.voiceId) &&
      !meta.voiceId)
  ) {
    blocked.push({ shotId: shot.id, assetId, reason: "check-library" });
    return { assetId, role };
  }
  return {
    assetId,
    role,
    itemId: row.id,
    mediaPath: row.filePath,
    ...(role === "audio" && meta.voiceId ? { voiceId: meta.voiceId } : {}),
  };
}

if (task) {
  archive(task);
} else {
  for (const shot of shots) {
    const previous = shot.production?.sources ?? [];
    const refreshed = previous.map((s) => refresh(shot, s));
    if (!isDeepStrictEqual(previous, refreshed)) {
      operations.push({
        op: "setShotProduction",
        id: shot.id,
        production: { sources: refreshed },
      });
    }
  }
}
console.log(JSON.stringify({ sources, operations, blocked }));
