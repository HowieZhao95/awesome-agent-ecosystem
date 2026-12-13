"""Text-only role candidates. Feed and archive data are never imported as executable code."""
from __future__ import annotations

import hashlib
import io
import json
import re
import tarfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

import requests
import yaml

from .core import SnapshotError, file_record, validate_locked_ref

FEED = "https://clawhub.ai/v1/feeds/templates"
MAX_FILE = 256 * 1024


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _document(data: bytes):
    if len(data) > MAX_FILE:
        raise SnapshotError("oversized role file")
    match = re.fullmatch(r"---\n(.+?)\n---[ \t]*\n(.*)", data.decode("utf-8-sig").replace("\r\n", "\n"), re.S)
    if not match:
        raise SnapshotError("missing role frontmatter")
    meta = yaml.safe_load(match[1])
    if not isinstance(meta, dict):
        raise SnapshotError("invalid role frontmatter")
    return meta, match[2].strip()


def _role(identity, text, version, raw):
    if not isinstance(identity, dict) or not all(isinstance(identity.get(k), str) and identity[k].strip()
                                               for k in ("name", "description")):
        raise SnapshotError("missing role name or description")
    # Never silently ship a role that depends on files excluded from its portable profile.
    if not text or re.search(r"\b(?:templates|fixtures|assets|schemas|workspace|scripts)/\S+", text):
        raise SnapshotError("missing role text or required workspace material")
    return {"title": identity["name"].strip(), "summary": identity["description"].strip(),
            "version": version, "instructions": text, "sha256": digest(text.encode()),
            "fileSha256": digest(raw), "size": len(raw)}


def agency_role(data: bytes, commit: str):
    meta, body = _document(data)
    # The mission and critical rules stand alone. The remaining sections include
    # example commands, local paths and sample deliverables for other runtimes.
    sections = re.split(r"(?m)(?=^## )", body)
    if len(sections) > 4 and not all(word in sections[i].splitlines()[0]
                                     for i, word in enumerate(("Identity", "Mission", "Critical"), 1)):
        raise SnapshotError("role structure changed; inspect before importing")
    return _role(meta, "".join(sections[:4]).strip(), validate_locked_ref(commit), data)


def _pinned_package(entry):
    name, version = entry.get("id", ""), entry.get("version", "")
    publisher = entry.get("publisher") or {}
    choices = (entry.get("install") or {}).get("candidates", [])
    if (entry.get("type") != "template" or entry.get("state") != "available"
            or publisher.get("trust") != "official" or publisher.get("id") != "openclaw"
            or not re.fullmatch(r"@openclaw/[a-z0-9-]+", name)
            or not re.fullmatch(r"\d+\.\d+\.\d+", version)
            or len(choices) != 1 or choices[0].get("package") != name
            or choices[0].get("sourceRef") != "public-clawhub" or choices[0].get("version") != version
            or not re.fullmatch("sha256:[0-9a-f]{64}", choices[0].get("integrity", ""))):
        raise SnapshotError("unverified official template")
    return name, version, choices[0]["integrity"][7:]


def openclaw_role(entry: dict, data: bytes):
    name, version, sha = _pinned_package(entry)
    if digest(data) != sha:
        raise SnapshotError("OpenClaw tarball digest mismatch")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        def read(path):
            matches = [m for m in tar.getmembers() if m.name == "package/" + path]
            if len(matches) != 1 or not matches[0].isfile() or matches[0].size > MAX_FILE:
                raise SnapshotError("missing or invalid template file")
            return tar.extractfile(matches[0]).read()

        manifest = read("package.json")
        pkg = json.loads(manifest)
        path = pkg.get("openclaw", {}).get("template")
        if (pkg.get("name") != name or pkg.get("version") != version or pkg.get("license") != "MIT"
                or not isinstance(path, str) or PurePosixPath(path).is_absolute()
                or ".." in PurePosixPath(path).parts or not path.endswith(".md")):
            raise SnapshotError("package identity, license or template path changed")
        raw = read(path)
    meta, body = _document(raw)
    if (meta.get("schemaVersion") != 1 or (meta.get("agent") or {}).get("id") != name.split("/")[1]
            or any(meta.get(k) for k in ("skills", "plugins", "mcpServers", "automations", "cronJobs"))):
        raise SnapshotError("template requires a manual dependency review")
    return {**_role(meta["agent"], body, version, raw), "path": path,
            "packageSha256": sha, "licenseSha256": digest(manifest)}


def agency_candidates(snapshot: dict, archive: Path, scope: list[str]):
    files = snapshot["files"]
    if set(files) != set(scope) or "LICENSE" not in files or snapshot.get("failures"):
        raise SnapshotError("selected role snapshot is incomplete")
    result = {}
    with tarfile.open(archive, "r:*") as tar:
        for path in scope:
            members = [m for m in tar.getmembers() if m.name.split("/", 1)[-1] == path]
            if len(members) != 1 or not members[0].isfile() or members[0].size > MAX_FILE:
                raise SnapshotError("invalid scoped role file")
            raw = tar.extractfile(members[0]).read()
            if digest(raw) != files[path]["sha256"]:
                raise SnapshotError("role changed during snapshot")
            if path == "LICENSE":
                if not raw.startswith(b"MIT License") or b"Permission is hereby granted" not in raw:
                    raise SnapshotError("license requires renewed review")
                snapshot["notice"] = raw.decode().strip()
            else:
                result[path] = agency_role(raw, snapshot["ref"])
    snapshot["agents"] = result


def openclaw_snapshot(source, version, url, directory):
    def read(filename, endpoint):
        if directory:
            return (directory / filename).read_bytes()
        response = requests.get(endpoint, timeout=45, allow_redirects=False)
        if response.status_code != 200:
            raise SnapshotError(f"template request failed ({response.status_code})")
        return response.content

    if (url or source["url"]) != FEED or source["url"] != FEED:
        raise SnapshotError("unexpected template registry")
    feed = json.loads(read("feed.json", FEED))
    if (feed.get("id") != "clawhub-official-templates"
            or datetime.fromisoformat(feed["expiresAt"].replace("Z", "+00:00")) <= datetime.now(timezone.utc)):
        raise SnapshotError("invalid or expired template feed")
    files, roles = {}, {}
    for name in source["tracking"]["scope"]:
        entries = [e for e in feed["entries"] if e["id"] == name]
        if len(entries) != 1 or _pinned_package(entries[0])[1] != version:
            raise SnapshotError(f"missing or changed template: {name}")
        slug = name.split("/")[1]
        archive = read(slug + ".tgz", f"https://clawhub.ai/api/npm/{name}/-/openclaw-{slug}-{version}.tgz")
        roles[name] = openclaw_role(entries[0], archive)
        files[name] = {**file_record(name, archive), "identity": name}
    return {"schema_version": 1, "source": source["id"], "ref": version,
            "files": files, "agents": roles, "complete": True, "failures": []}
