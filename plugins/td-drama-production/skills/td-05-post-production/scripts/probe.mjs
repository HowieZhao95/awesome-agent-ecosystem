// Only inspect authorized local files. Never put a remote locator in a shell command.
import { execFileSync } from "node:child_process";
import { realpathSync, statSync } from "node:fs";

const [path, expected, fps = "30", requireAudio] = process.argv.slice(2);
const file = realpathSync(path);
if (!statSync(file).isFile()) {
  throw new Error("Expected a media file");
}
const probe = JSON.parse(
  execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-show_entries",
      "stream=codec_type,codec_name,width,height,duration,nb_frames:stream_disposition=attached_pic:format=duration,format_name",
      "-of",
      "json",
      file,
    ],
    { encoding: "utf8" }
  )
);
const video = probe.streams.find(
  (s) => s.codec_type === "video" && !s.disposition?.attached_pic
);
const audio = probe.streams.find((s) => s.codec_type === "audio");
const seconds = Number(
  video?.duration ?? audio?.duration ?? probe.format.duration
);
let mediaType = audio ? "audio" : "unknown";
if (video) {
  mediaType = "video";
}
const issues = [];
if (!(seconds > 0 && Number.isFinite(seconds)) || mediaType === "unknown") {
  issues.push("duration");
}
if (expected !== undefined) {
  if (!(video && probe.format.format_name.split(",").includes("mp4"))) {
    issues.push("format");
  }
  if (
    !(
      Number(fps) > 0 && Math.abs(seconds - Number(expected)) * Number(fps) <= 1
    )
  ) {
    issues.push("duration-mismatch");
  }
  if (requireAudio === "audio" && !(audio && Number(audio.duration) > 0)) {
    issues.push("audio");
  }
}
console.log(
  JSON.stringify({
    mediaType,
    seconds,
    width: video?.width,
    height: video?.height,
    hasAudio: Boolean(audio),
    audioSeconds: Number(audio?.duration) || undefined,
    issues,
  })
);
if (issues.length) {
  process.exitCode = 1;
}
