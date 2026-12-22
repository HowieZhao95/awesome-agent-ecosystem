#!/usr/bin/env python3
"""Resolve selected upstream refs and write review-only candidate reports.

This is the automation bridge around ``source-sync.py``. It writes candidate
source reports and the selected asset's pinned manifest, without changing the
source registry or generated catalog. The existing weekly-sync workflow opens
a PR for one-person review; this script never publishes asset content.
"""
from __future__ import annotations

import argparse
import hashlib
from collections import Counter
import importlib.util
import json
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import requests
import yaml


ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))
from source_tools.agents import FEED
from source_tools.core import LOCKED_SOURCES, SnapshotError, refresh_catalog_manifest, review_diff
SOURCE_SYNC_SPEC = importlib.util.spec_from_file_location(
    "source_sync", ROOT / "scripts/source-sync.py"
)
SOURCE_SYNC = importlib.util.module_from_spec(SOURCE_SYNC_SPEC)
SOURCE_SYNC_SPEC.loader.exec_module(SOURCE_SYNC)

AUTOMATED_SOURCE_MAP = {
    "agency-agents": {"record_id": "agency-agents", **LOCKED_SOURCES["agency-agents"], "watch_ref": "main"},
    "openclaw": {"record_id": "openclaw", "url": FEED},
    "opendesign": {
        "record_id": "opendesign",
        "repo": "nexu-io/open-design",
        "watch_ref": "main",
        "baseline": "docs/evidence/phase2/source-opendesign.json",
    },
    "remotion": {
        "record_id": "remotion-dev.skills",
        "repo": "remotion-dev/skills",
        "watch_ref": "main",
        "baseline": "docs/evidence/phase2/source-remotion.json",
    },
}


def resolve_commit(repo: str, ref: str, token: str | None = None, *, get=requests.get) -> str:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "awesome-agent-ecosystem-source-sync"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    response = get(f"https://api.github.com/repos/{repo}/commits/{ref}", headers=headers, timeout=60, allow_redirects=False)
    response.raise_for_status()
    sha = str(response.json().get("sha", ""))
    if not SOURCE_SYNC.validate_locked_ref(sha):
        raise RuntimeError(f"GitHub did not return a full commit SHA for {repo}@{ref}")
    return sha.lower()


def archive_url(repo: str, sha: str) -> str:
    return f"https://codeload.github.com/{repo}/tar.gz/{sha}"


def automated_source_ids(sources_document: dict) -> list[str]:
    records = sources_document.get("sources", [])
    return [
        source_key
        for source_key, config in AUTOMATED_SOURCE_MAP.items()
        if any(
            record.get("id") == config["record_id"]
            and (record.get("tracking") or {}).get("cadence") == "weekly"
            for record in records
        )
    ]


def _download_archive(repo: str, sha: str, directory: Path, token: str | None) -> Path:
    headers = {"User-Agent": "awesome-agent-ecosystem-source-sync"}
    response = requests.get(archive_url(repo, sha), headers=headers, timeout=180, allow_redirects=False)
    response.raise_for_status()
    if response.status_code != 200:
        raise RuntimeError("unexpected archive redirect")
    archive = directory / "upstream.tar.gz"
    archive.write_bytes(response.content)
    return archive


def agent_report(snapshot: dict, root: Path) -> dict:
    """Compare against the last reviewed report, or the approved release on the first run."""
    source = snapshot["source"]
    previous = root / "docs/evidence/source-sync" / f"{source}.json"
    if previous.exists():
        prior = json.loads(previous.read_text())
        baseline = prior["snapshot"]
        if baseline.get("source") != source or not baseline.get("complete"):
            raise RuntimeError(f"invalid previous report: {source}")
        if baseline["files"] == snapshot["files"]:
            return prior  # Never open another PR for timestamps or unrelated Git commits.
    else:
        pins = json.loads((root / "data/agent-pins.json").read_text())
        files = {}
        for pin in pins.values():
            if pin["source"] != source:
                continue
            key = pin.get("package", pin["path"])
            files[key] = {"sha256": pin.get("packageSha256", pin["fileSha256"]),
                          "metadata": {"version": pin["version"]}}
            if source == "agency-agents":
                files["LICENSE"] = {"sha256": pin["licenseSha256"]}
        baseline = {"ref": "approved", "files": files}
    if source == "openclaw":
        for name, item in snapshot["files"].items():
            old = baseline["files"].get(name)
            if old and old["metadata"]["version"] == item["metadata"]["version"] and old["sha256"] != item["sha256"]:
                raise SnapshotError(f"package changed without a new version: {name}")
    diff = review_diff(baseline, snapshot)
    for change in diff["changes"]:
        change.pop("old_metadata", None)
        change.pop("new_metadata", None)
    return {"snapshot": snapshot, "diff": diff}


def run_one(
    source_key: str,
    *,
    root: Path = ROOT,
    token: str | None = None,
    resolver=resolve_commit,
    downloader=_download_archive,
) -> dict:
    config = AUTOMATED_SOURCE_MAP[source_key]
    baseline = root / config["baseline"] if "baseline" in config else None
    if baseline and not baseline.is_file():
        raise RuntimeError(f"missing locked baseline for {source_key}: {baseline}")
    with tempfile.TemporaryDirectory(prefix=f"source-sync-{source_key}-") as temp:
        sha = archive = None
        if "repo" in config:
            sha = resolver(config["repo"], config["watch_ref"], token)
            archive = downloader(config["repo"], sha, Path(temp), None)
        args = SimpleNamespace(
            source=source_key,
            weekly=True,
            ref=sha,
            directory=None,
            archive=archive,
            url=config.get("url"),
            baseline=baseline,
            resources=root / "data/resources.yaml",
            discovery=root / "data/discovery/legacy-v2.yaml",
            sources=root / "data/sources.yaml",
            discovery_id=[],
            output=root / "docs/evidence/source-sync" / f"{source_key}.json",
        )
        report = SOURCE_SYNC.run(args)
        if source_key == "opendesign":
            report["snapshot"]["archive_sha256"] = hashlib.sha256(archive.read_bytes()).hexdigest()
        return report if baseline else agent_report(report["snapshot"], root)


def collect_reports(source_keys: list[str], *, runner=run_one) -> dict[str, dict]:
    reports: dict[str, dict] = {}
    for source_key in source_keys:
        report = runner(source_key)
        snapshot = report.get("snapshot", {})
        if snapshot.get("complete") is False or snapshot.get("failures"):
            raise RuntimeError(f"incomplete source snapshot: {source_key}")
        reports[source_key] = report
    return reports


def write_candidate_reports(reports: dict[str, dict], output_dir: Path) -> list[str]:
    output_dir.mkdir(parents=True, exist_ok=True)
    changed: list[str] = []
    for source_key in sorted(reports):
        target = output_dir / f"{source_key}.json"
        serialized = json.dumps(reports[source_key], ensure_ascii=False, indent=2, sort_keys=True) + "\n"
        if target.exists() and target.read_text(encoding="utf-8") == serialized:
            continue
        target.write_text(serialized, encoding="utf-8")
        changed.append(source_key)
    return changed


def write_catalog_candidates(reports: dict[str, dict], output_dir: Path, manifest_path: Path) -> list[str]:
    previous = None
    candidate = None
    if manifest_path.is_file():
        previous = json.loads(manifest_path.read_text(encoding="utf-8"))
        source_ids = {resource["source_id"] for resource in previous["resources"]} if previous.get("schema_version") == 2 else {previous.get("source_id")}
        snapshot = next((report["snapshot"] for report in reports.values()
                         if report["snapshot"].get("source") in source_ids), None)
        if snapshot is not None:
            # Validate all candidate content before replacing any existing report.
            candidate = refresh_catalog_manifest(previous, snapshot)
    changed = write_candidate_reports(reports, output_dir)
    if candidate is not None and candidate != previous:
        manifest_path.write_text(json.dumps(candidate, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        changed.append("catalog-manifest")
    return changed


def agent_summary(reports, changed):
    # Only fixed source IDs and counts may enter a workflow output or a PR body.
    lines = []
    for key in ("agency-agents", "openclaw"):
        if key not in changed:
            continue
        report = reports[key]
        counts = Counter(item["kind"] for item in report["diff"]["changes"])
        blocked = sum(row["metadata"].get("status") == "blocked"
                      for row in report["snapshot"]["files"].values())
        lines.append(f"{key} 新增 {counts['added']}，更新 {counts['changed']}，"
                     f"移除 {counts['removed']}，改名 {counts['rename']}，当前受限 {blocked} 项")
    return " / ".join(lines) or "本周 Agent 来源无变化"


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", action="append", choices=sorted(AUTOMATED_SOURCE_MAP))
    parser.add_argument("--output-dir", type=Path, default=ROOT / "docs/evidence/source-sync")
    args = parser.parse_args(argv)
    try:
        sources_document = yaml.safe_load((ROOT / "data/sources.yaml").read_text(encoding="utf-8"))
        source_keys = args.source or automated_source_ids(sources_document)
        if not source_keys:
            raise RuntimeError("no weekly locked sources are configured")
        reports = collect_reports(source_keys, runner=lambda source: run_one(source, token=os.environ.get("GITHUB_TOKEN")))
        changed = write_catalog_candidates(reports, args.output_dir, ROOT / "data/catalog-manifest.json")
        summary = agent_summary(reports, changed)
        print(summary)
        if output := os.environ.get("GITHUB_OUTPUT"):
            with open(output, "a", encoding="utf-8") as stream:
                print(f"agent_summary={summary}", file=stream)
        print(json.dumps({"sources": source_keys, "changed": changed, "output_dir": str(args.output_dir)}, ensure_ascii=False))
        return 0
    except (OSError, RuntimeError, ValueError, requests.RequestException) as exc:
        print(f"auto-source-sync: {exc}", file=os.sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
