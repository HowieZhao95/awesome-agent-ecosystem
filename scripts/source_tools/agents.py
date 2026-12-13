"""Text-only role candidates. Feed and archive data are never imported as executable code."""
from __future__ import annotations

import hashlib
import io
import json
import re
import tarfile
from datetime import datetime, timezone
from fnmatch import fnmatchcase
from pathlib import Path, PurePosixPath

import requests
import yaml

from .core import SnapshotError, file_record, validate_locked_ref

FEED = "https://clawhub.ai/v1/feeds/templates"
MAX_FILE = 256 * 1024
MAX_DOWNLOAD = 8 * 1024 * 1024


class NeedsReview(SnapshotError):
    """Valid upstream data whose content cannot be imported automatically."""


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _document(data: bytes):
    if len(data) > MAX_FILE:
        raise NeedsReview("oversized role file")
    match = re.fullmatch(r"---\n(.+?)\n---[ \t]*\n(.*)", data.decode("utf-8-sig").replace("\r\n", "\n"), re.S)
    if not match:
        raise NeedsReview("missing role frontmatter")
    meta = yaml.safe_load(match[1])
    if not isinstance(meta, dict):
        raise NeedsReview("invalid role frontmatter")
    return meta, match[2].strip()


def _role(identity, text, version, raw):
    if not isinstance(identity, dict) or not all(isinstance(identity.get(k), str) and identity[k].strip()
                                               for k in ("name", "description")):
        raise NeedsReview("missing role name or description")
    # Never silently ship a role that depends on files excluded from its portable profile.
    if not text or re.search(r"\b(?:templates|fixtures|assets|schemas|workspace|scripts)/\S+", text):
        raise NeedsReview("missing role text or required workspace material")
    if len(text.encode()) > 16384:
        raise NeedsReview("role text exceeds catalog limit")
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
        raise NeedsReview("role structure changed; inspect before importing")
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
        if (pkg.get("name") != name or pkg.get("version") != version
                or not isinstance(path, str) or PurePosixPath(path).is_absolute()
                or ".." in PurePosixPath(path).parts or not path.endswith(".md")):
            raise SnapshotError("package identity, license or template path changed")
        if pkg.get("license") != "MIT":
            raise NeedsReview("package license requires review")
        raw = read(path)
    meta, body = _document(raw)
    if (meta.get("schemaVersion") != 1 or (meta.get("agent") or {}).get("id") != name.split("/")[1]
            or any(meta.get(k) for k in ("skills", "plugins", "mcpServers", "automations", "cronJobs"))):
        raise NeedsReview("template requires a manual dependency review")
    return {**_role(meta["agent"], body, version, raw), "path": path,
            "packageSha256": sha, "licenseSha256": digest(manifest)}


def discovered(tracking, path):
    return (any(fnmatchcase(path, p) for p in tracking.get("discover", []))
            and not any(fnmatchcase(path, p) for p in tracking.get("exclude", [])))


def _review_metadata(parse, *args):
    """Never place a role body, user-supplied commands or package files in a bot PR."""
    try:
        role = parse(*args)
    except NeedsReview as exc:
        return {"status": "blocked", "reason": str(exc)}
    except (UnicodeError, yaml.YAMLError):
        return {"status": "blocked", "reason": "invalid role document"}
    return {"status": "review", "title": role["title"], "instructionsSha256": role["sha256"],
            **{k: role[k] for k in ("path", "fileSha256", "licenseSha256") if k in role and "packageSha256" in role}}


def agency_candidates(snapshot: dict, archive: Path, scope: list[str], *, tracking=None):
    files = snapshot["files"]
    if (not set(scope).issubset(files) or "LICENSE" not in files or snapshot.get("failures")
            or (tracking is None and set(files) != set(scope))):
        raise SnapshotError("selected role snapshot is incomplete")
    result = {}
    with tarfile.open(archive, "r:*") as tar:
        selected = {}
        for member in tar:
            path = member.name.split("/", 1)[-1]
            if path not in files:
                continue
            if path in selected or not member.isfile() or member.size > MAX_FILE or ".." in PurePosixPath(path).parts:
                raise SnapshotError("invalid scoped role file")
            selected[path] = member
        for path in sorted(files):
            if path not in scope and not discovered(tracking, path):
                del files[path]
                continue
            raw = tar.extractfile(selected[path]).read()
            if digest(raw) != files[path]["sha256"]:
                raise SnapshotError("role changed during snapshot")
            if path == "LICENSE":
                if not raw.startswith(b"MIT License") or b"Permission is hereby granted" not in raw:
                    raise SnapshotError("license requires renewed review")
                if tracking is None:
                    snapshot["notice"] = raw.decode().strip()
            elif tracking is None:
                result[path] = agency_role(raw, snapshot["ref"])
            elif path not in scope and not raw.lstrip(b"\xef\xbb\xbf").startswith(b"---"):
                del files[path]  # Documentation, not a role.
            else:
                files[path]["metadata"] = _review_metadata(agency_role, raw, snapshot["ref"])
                files[path].pop("metadata_fingerprint", None)
    if tracking is None:
        snapshot["agents"] = result


def _read(filename, endpoint, directory):
    if directory:
        return (directory / filename).read_bytes()
    response = requests.get(endpoint, timeout=45, allow_redirects=False, stream=True)
    if response.status_code != 200:
        raise SnapshotError(f"template request failed ({response.status_code})")
    data = bytearray()
    for chunk in response.iter_content(65536):
        data.extend(chunk)
        if len(data) > MAX_DOWNLOAD:
            response.close()
            raise SnapshotError("template download exceeds size limit")
    return bytes(data)


def openclaw_snapshot(source, version, url, directory):
    if (url or source["url"]) != FEED or source["url"] != FEED:
        raise SnapshotError("unexpected template registry")
    feed = json.loads(_read("feed.json", FEED, directory))
    if (feed.get("id") != "clawhub-official-templates"
            or datetime.fromisoformat(feed["expiresAt"].replace("Z", "+00:00")) <= datetime.now(timezone.utc)):
        raise SnapshotError("invalid or expired template feed")
    tracking = source["tracking"]
    weekly = version is None
    scope = set(tracking["scope"])
    files, roles = {}, {}
    for entry in feed["entries"]:
        name = entry["id"]
        if name not in scope and not (weekly and discovered(tracking, name)):
            continue
        _, exact, sha = _pinned_package(entry)
        if name in files or (not weekly and exact != version):
            raise SnapshotError(f"duplicate or changed template: {name}")
        slug = name.split("/")[1]
        endpoint = f"https://clawhub.ai/api/npm/{name}/-/openclaw-{slug}-{exact}.tgz"
        archive = _read(slug + ".tgz", endpoint, directory)
        if weekly:
            metadata = _review_metadata(openclaw_role, entry, archive)
            files[name] = {"identity": name, "sha256": sha, "size": len(archive),
                           "metadata": {"version": exact, **metadata}}
        else:
            roles[name] = openclaw_role(entry, archive)
            files[name] = {**file_record(name, archive), "identity": name}
    if not files or not scope.issubset(files):
        raise SnapshotError("missing selected template in official feed")
    ref = version or digest(json.dumps(files, sort_keys=True).encode())
    return {"schema_version": 1, "source": source["id"], "ref": ref,
            "files": files, **({"agents": roles} if not weekly else {}), "complete": True, "failures": []}
