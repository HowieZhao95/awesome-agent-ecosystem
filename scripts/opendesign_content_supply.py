#!/usr/bin/env python3
"""Build reviewable complete content manifests from one pinned OpenDesign archive.

No upstream runtime is imported or executed. Existing catalog Resource objects
remain the metadata authority; the source archive is the byte authority.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import importlib.util
import json
import mimetypes
from pathlib import Path, PurePosixPath
import re
import tarfile

import yaml

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "nexu-io/open-design"
LIVE_ARTIFACT_RENDERER = "apps/daemon/src/live-artifacts/render.ts"
THEME_PREFIXES = ("html-ppt-taste-", "html-ppt-zhangzara-", "web-prototype-taste-")
MIME_TYPES = {".md": "text/markdown", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".ts": "text/typescript", ".tsx": "text/typescript", ".py": "text/x-python", ".sh": "text/x-shellscript", ".json": "application/json", ".html": "text/html", ".svg": "image/svg+xml", ".yaml": "application/yaml", ".yml": "application/yaml"}
LIMITS = [
    "Content was source-inspected, not usage-tested in ThusDesign; default installation and Agent application are later plans.",
    "Repository and package license declarations are preserved separately; external fonts, brands, media and remote services retain their original rights and access requirements.",
    "Files are frozen as content only. No upstream daemon, API, model provider, account store or script execution is installed.",
]


def _inventory_module():
    spec = importlib.util.spec_from_file_location("opendesign_inventory", ROOT / "scripts/opendesign-inventory.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _safe_path(value):
    return isinstance(value, str) and bool(value) and not value.startswith("/") and not any(p in {"", ".", ".."} for p in value.split("/")) and not any(c in value for c in ("\\", ":", "\0", "%", "?", "#"))


def _read_archive(path, selected_skill_roots, source_commit, expected_hash, evidence_paths):
    archive_hash = hashlib.sha256(Path(path).read_bytes()).hexdigest()
    if archive_hash != expected_hash:
        raise ValueError("archive digest does not match the reviewed pinned source")
    files = {}
    root = "open-design-" + source_commit
    with tarfile.open(path, "r:gz") as archive:
        for member in archive.getmembers():
            parts = PurePosixPath(member.name).parts
            if not parts or parts[0] != root or ".." in parts or member.name.startswith("/"):
                raise ValueError("archive root/path does not match pinned source")
            relative = "/".join(parts[1:])
            selected = relative in ({"LICENSE"} | evidence_paths) or relative.startswith(("design-templates/", "design-systems/")) or any(relative.startswith(p + "/") for p in selected_skill_roots)
            if not selected or member.isdir():
                continue
            if not member.isfile() or not _safe_path(relative) or relative in files:
                raise ValueError("selected archive paths must be unique regular files")
            files[relative] = archive.extractfile(member).read()
    return files


def _role(path, root, resource):
    relative = path[len(root) + 1:] if path.startswith(root + "/") else path
    name = PurePosixPath(path).name
    if name in {"LICENSE", "LICENSE.txt", "NOTICE"}:
        return "license"
    if relative == "SKILL.md":
        return "instructions"
    if PurePosixPath(path).suffix.lower() in {".png", ".jpg", ".jpeg", ".gif", ".webp", ".woff", ".woff2", ".ttf", ".mp4", ".svg"}:
        return "asset"
    if resource["classification"]["category"] == "design-systems":
        if relative == "manifest.json":
            return "manifest"
        if relative == "DESIGN.md":
            return "rules"
        if relative == "tokens.css":
            return "tokens-css"
    for field in ("template", "design_system"):
        for entry in resource.get(field, {}).get("files", []):
            if entry["path"] == path:
                return entry["role"]
    if relative.startswith(("scripts/", "assets/", "templates/", "src/")):
        return "framework" if resource["classification"]["category"] == "templates" else "support"
    if relative.startswith(("example", "preview/", "system/")):
        return "example"
    return "support"


def _file_entry(path, data, root, resource):
    suffix = PurePosixPath(path).suffix.lower()
    mime = "text/plain" if PurePosixPath(path).name in {"LICENSE", "NOTICE"} else MIME_TYPES.get(suffix) or mimetypes.guess_type(path)[0] or "application/octet-stream"
    return {"path": path, "relative_path": path, "size": len(data), "sha256": hashlib.sha256(data).hexdigest(), "mime_type": mime, "role": _role(path, root, resource)}


def _license_evidence(files, selected):
    result = []
    for path in selected:
        if path.endswith("open-design.json"):
            declaration = json.loads(files[path]).get("license")
            if declaration:
                result.append({"path": path, "declared": declaration, "scope": "Original package metadata declaration, limited to that package; does not replace the repository license or grant rights to sibling content."})
            continue
        if PurePosixPath(path).name not in {"LICENSE", "LICENSE.txt", "NOTICE"}:
            continue
        body = files[path].decode("utf-8", "replace")
        declared = "MIT" if "MIT License" in body else "Apache-2.0" if "Apache License" in body else "See original license text"
        result.append({"path": path, "declared": declared, "scope": "Repository license; does not replace package/external-asset declarations." if path == "LICENSE" else "Exact upstream file declaration retained without extending its scope."})
    return result


def _upstream_path(locator):
    match = re.fullmatch(r"https://github.com/nexu-io/open-design/blob/[a-f0-9]{40}/(.+)", locator or "")
    return match[1] if match and _safe_path(match[1]) else None


def _license_paths(resource):
    # Review evidence keeps its historical URL. Re-check that path in the new
    # archive as well, including declarations outside the content directory.
    return [path for item in resource.get("license", {}).get("evidence", [])
            if (path := _upstream_path(item.get("locator")))]


def _source_resource(resource, root, source_commit, files):
    """Correct stale legacy paths in the package projection, preserving review."""
    result = copy.deepcopy(resource)
    entrypoint = root + ("/DESIGN.md" if resource["classification"]["category"] == "design-systems" else "/SKILL.md")
    upstream = result["provenance"]["upstream"]
    old_root = str(upstream.get("path", "")).rsplit("/", 1)[0]
    primary = upstream.get("path") if old_root == root and upstream.get("path") in files else entrypoint
    upstream.update(path=primary, url=f"https://github.com/{REPOSITORY}/blob/{source_commit}/{primary}", ref={"kind": "commit", "value": source_commit})
    if old_root != root and str(upstream.get("selector", "")).startswith(old_root + "/"):
        upstream["selector"] = None
    for field in ("template", "design_system"):
        for entry in result.get(field, {}).get("files", []):
            path = entry["path"]
            if not path.startswith(root + "/") and path.startswith(old_root + "/"):
                path = root + path[len(old_root):]
            if path not in files:
                raise ValueError(f"canonical profile file is absent from source: {resource['id']}: {path}")
            entry.update(path=path, url=f"https://github.com/{REPOSITORY}/blob/{source_commit}/{path}")
    for preview in result.get("previews", []):
        path = _upstream_path(preview.get("url"))
        if path and path in files:
            preview["url"] = f"https://github.com/{REPOSITORY}/blob/{source_commit}/{path}"
    for channel in result.get("distribution", []):
        if channel.get("kind") == "repository" and f"github.com/{REPOSITORY}/" in channel.get("url", ""):
            channel["url"] = f"https://github.com/{REPOSITORY}/tree/{source_commit}/{root}"
    return result


def _dependencies(root):
    slug = root.rsplit("/", 1)[-1]
    dependencies = []
    if slug.startswith("html-ppt-") and not slug.startswith(THEME_PREFIXES):
        dependencies.append("opendesign.html-ppt")
    declared = {
        "kami-deck": ["opendesign.open-design-landing-deck", "opendesign.design-system.kami"],
        "kami-landing": ["opendesign.design-system.kami"],
        "open-design-landing": ["opendesign.design-system.atelier-zero"],
        "open-design-landing-deck": ["opendesign.open-design-landing", "opendesign.design-system.atelier-zero"],
        "live-dashboard": ["opendesign.live-artifact"],
    }
    dependencies.extend(declared.get(slug, []))
    return sorted(set(dependencies))


def build_content_release(archive, catalog, inventory, design_inventory, source_snapshot=None):
    """Return manifest, complete coverage audit, additive catalog and snapshot."""
    module = _inventory_module()
    source = source_snapshot or {"source": "opendesign", "repository": REPOSITORY, "ref": inventory["upstream"]["commit"], "archive_sha256": inventory["upstream"]["archive_sha256"]}
    source_commit, archive_hash = source.get("ref", ""), source.get("archive_sha256", "")
    if source.get("source") != "opendesign" or source.get("repository") != REPOSITORY or not re.fullmatch(r"[a-f0-9]{40}", source_commit) or not re.fullmatch(r"[a-f0-9]{64}", archive_hash):
        raise ValueError("content source requires one resolved immutable source snapshot")
    selected_skills = [entry for entry in inventory["inputs"]["skills"]["entries"] if entry["classification"]["category"] == "templates"]
    evidence_paths = {p for resource in catalog["resources"] for p in _license_paths(resource)}
    evidence_paths.add(LIVE_ARTIFACT_RENDERER)
    evidence_paths.update(path for resource in catalog["resources"] for preview in resource.get("previews", [])
                          if (path := _upstream_path(preview.get("url"))))
    files = _read_archive(archive, ["skills/" + e["slug"] for e in selected_skills], source_commit, archive_hash, evidence_paths)
    result_catalog = copy.deepcopy(catalog)
    by_id = {r["id"]: r for r in result_catalog["resources"]}
    roots = {}
    entries = []
    theme_paths = {}
    for source in inventory["inputs"]["design-templates"]["entries"] + selected_skills:
        source = copy.deepcopy(source)
        root = source["input"] + "/" + source["slug"]
        if source["slug"].startswith(THEME_PREFIXES):
            identity = source["target"]["resource_id"]
            theme_paths.setdefault(identity, []).extend(p for p in files if p.startswith(root + "/"))
            entries.append({"root": root, "resource_id": identity, "disposition": "framework-style-files"})
            continue
        identity = source["matched_existing"] or "opendesign." + source["slug"]
        if isinstance(identity, dict):
            identity = identity["resource_id"]
        if identity not in by_id:
            source["target"]["resource_id"] = identity
            source["classification"].update(category="skills", subtype=None)
            item = module._resource_proposal(source)
            item["verification"]["checked_at"] = "2026-10-21"
            item["classification"]["rationale"] = "Content recipe or delegated authoring workflow; reuses a shared framework rather than declaring another independent template."
            by_id[identity] = item
            result_catalog["resources"].append(item)
        roots[identity] = root
        entries.append({"root": root, "resource_id": identity, "disposition": "complete-package"})
    for source in design_inventory["entries"]:
        identity = source["resource_id"]
        if identity not in by_id:
            raise ValueError("design system is missing from canonical catalog: " + identity)
        root = "design-systems/" + source["slug"]
        roots[identity] = root
        entries.append({"root": root, "resource_id": identity, "disposition": "complete-package"})
    # The historical inventory establishes aliases, not a ceiling on future releases.
    covered = {entry["root"] for entry in entries}
    discovered = {"/".join(p.split("/")[:2]) for p in files
                  if re.match(r"^(design-templates|design-systems)/(?!_schema/)[^/]+/", p)}
    for root in sorted(discovered - covered):
        expected = "templates" if root.startswith("design-templates/") else "design-systems"
        matches = [r["id"] for r in by_id.values()
                   if r["classification"]["category"] == expected
                   and r["provenance"]["content_source"] == "opendesign"
                   and ((r["provenance"].get("upstream") or {}).get("path") or "").startswith(root + "/")]
        if len(matches) != 1 or matches[0] in roots:
            raise ValueError(f"unreviewed or ambiguous OpenDesign root: {root}")
        roots[matches[0]] = root
        entries.append({"root": root, "resource_id": matches[0], "disposition": "complete-package"})
    releases = []
    schema_paths = [p for p in files if p.startswith("design-systems/_schema/")]
    for identity, root in sorted(roots.items()):
        resource = _source_resource(by_id[identity], root, source_commit, files)
        by_id[identity] = resource
        category = resource["classification"]["category"]
        own = [p for p in files if p.startswith(root + "/")]
        dependency_paths = list(theme_paths.get(identity, []))
        if identity == "opendesign.live-artifact":
            if LIVE_ARTIFACT_RENDERER not in files:
                raise ValueError("missing live artifact renderer")
            # Its schema import is type-only. The original renderer is consumed
            # as content by native tools, without bundling a daemon or connector.
            dependency_paths.append(LIVE_ARTIFACT_RENDERER)
        dependency_paths.extend(p for p in _license_paths(resource) if p in files and not p.startswith(root + "/"))
        dependency_paths.extend(schema_paths + ["design-systems/README.md"] if category == "design-systems" else ["design-templates/AGENTS.md"])
        selected = sorted(set(own + dependency_paths + ["LICENSE"]))
        if not own:
            raise ValueError("no source files for resource: " + identity)
        entrypoint = root + ("/DESIGN.md" if category == "design-systems" else "/SKILL.md")
        release = {
            "resource_id": identity, "kind": {"templates": "template", "design-systems": "design-system"}.get(category, "skill"),
            "source_id": "opendesign", "repository": REPOSITORY, "source_commit": source_commit, "archive_sha256": archive_hash,
            "root": root, "title": resource["title"], "author": ", ".join(a["name"] for a in resource["authors"]["identities"]) or "Unknown upstream author",
            "summary": resource["summary"], "version": source_commit[:12], "entrypoint": entrypoint,
            "dependencies": _dependencies(root), "dependency_paths": sorted(set(dependency_paths)),
            "license_evidence": _license_evidence(files, selected),
            "files": [_file_entry(p, files[p], root, resource) for p in selected], "catalog_resource": copy.deepcopy(resource),
            "change": "add", "limits": LIMITS + (["Upstream instructions reference OpenDesign connectors/daemon APIs; those optional live-data features are not provided by this content supply."] if root.endswith(("/live-dashboard", "/live-artifact")) else []) + (["Upstream instructions reference HyperFrames packages and external helpers; this plan does not install those execution dependencies."] if root.endswith("/hyperframes") else []),
        }
        releases.append(release)
    result_catalog["resources"] = [by_id[r["id"]] for r in result_catalog["resources"]]
    snapshot = {"schema_version": 1, "source": "opendesign", "repository": REPOSITORY, "ref": source_commit, "archive_sha256": archive_hash, "complete": True, "failures": [], "files": {p: {"sha256": hashlib.sha256(b).hexdigest(), "size": len(b)} for p, b in sorted(files.items())}}
    manifest = {"schema_version": 2, "resources": releases}
    errors = validate_content_manifest(manifest, snapshot)
    if errors:
        raise ValueError("; ".join(errors))
    required = sorted(p for p in files if any(p.startswith(e["root"] + "/") for e in entries))
    supplied = {f["path"] for r in releases for f in r["files"]}
    audit = {
        "schema_version": 1, "source_commit": source_commit, "archive_sha256": archive_hash,
        "template_entry_count": sum(e["root"].startswith("design-templates/") for e in entries), "design_system_count": sum(e["root"].startswith("design-systems/") for e in entries),
        "additional_framework_count": len(selected_skills), "style_variant_count": sum(e["disposition"] == "framework-style-files" for e in entries),
        "resource_count": len(releases), "resource_kinds": {kind: sum(r["kind"] == kind for r in releases) for kind in ["template", "skill", "design-system"]},
        "required_paths": required, "required_bytes": sum(len(files[p]) for p in required),
        "uncovered_paths": sorted(set(required) - supplied), "omitted_entries": [], "entries": entries,
        "unique_frozen_file_count": len(supplied), "projected_file_count": sum(len(r["files"]) for r in releases),
        "projected_bytes": sum(f["size"] for r in releases for f in r["files"]),
        "limits": LIMITS,
    }
    return manifest, audit, result_catalog, snapshot


def validate_content_manifest(manifest, snapshot):
    errors = []
    if manifest.get("schema_version") != 2 or not isinstance(manifest.get("resources"), list):
        return ["unsupported complete-content manifest schema"]
    resources = manifest["resources"]
    ids = [r.get("resource_id") for r in resources]
    if len(ids) != len(set(ids)):
        errors.append("duplicate resource identity")
    if snapshot.get("complete") is not True or snapshot.get("failures"):
        errors.append("source snapshot is incomplete")
    for resource in resources:
        identity, root = resource.get("resource_id"), resource.get("root", "")
        category = resource.get("catalog_resource", {}).get("classification", {}).get("category")
        if category is not None and resource.get("kind") != {"templates": "template", "design-systems": "design-system", "skills": "skill"}.get(category):
            errors.append(f"{identity}: package kind differs from canonical resource classification")
        if resource.get("source_id") != snapshot.get("source") or resource.get("repository") != snapshot.get("repository") or resource.get("source_commit") != snapshot.get("ref"):
            errors.append(f"{identity}: source identity/commit mismatch")
        if not re.fullmatch(r"[a-f0-9]{64}", resource.get("archive_sha256", "")) or resource.get("archive_sha256") != snapshot.get("archive_sha256"):
            errors.append(f"{identity}: archive digest mismatch")
        if not _safe_path(root):
            errors.append(f"{identity}: invalid root path")
        allowed = set(resource.get("dependency_paths", [])) | {"LICENSE", "NOTICE"}
        paths, destinations = set(), set()
        for entry in resource.get("files", []):
            path, destination = entry.get("path"), entry.get("relative_path")
            if not _safe_path(path) or not _safe_path(destination):
                errors.append(f"{identity}: invalid file path")
                continue
            if not path.startswith(root + "/") and path not in allowed:
                errors.append(f"{identity}: file outside declared scope: {path}")
            if path in paths or destination in destinations:
                errors.append(f"{identity}: duplicate file destination")
            paths.add(path)
            destinations.add(destination)
            expected = snapshot.get("files", {}).get(path, {})
            if entry.get("sha256") != expected.get("sha256"):
                errors.append(f"{identity}: source digest mismatch: {path}")
            if entry.get("size") != expected.get("size"):
                errors.append(f"{identity}: source size mismatch: {path}")
        missing = {p for p in snapshot.get("files", {}) if p.startswith(root + "/")} | set(resource.get("dependency_paths", []))
        if missing - paths:
            errors.append(f"{identity}: selected scope is incomplete")
        if not resource.get("license_evidence") or any(e.get("path") not in paths for e in resource.get("license_evidence", [])):
            errors.append(f"{identity}: license evidence missing from files")
        if resource.get("entrypoint", "") not in paths:
            errors.append(f"{identity}: entrypoint missing from files")
        if resource.get("catalog_resource", {}).get("id") != identity:
            errors.append(f"{identity}: canonical catalog identity mismatch")
        if any(dep not in ids for dep in resource.get("dependencies", [])):
            errors.append(f"{identity}: missing resource dependency")
    graph = {r["resource_id"]: r.get("dependencies", []) for r in resources}
    complete, active = set(), set()

    def visit(identity):
        if identity in active:
            errors.append("resource dependency cycle: " + str(identity))
            return
        if identity in complete:
            return
        active.add(identity)
        for child in graph.get(identity, []):
            visit(child)
        active.remove(identity)
        complete.add(identity)

    for identity in graph:
        visit(identity)
    return errors


def refresh_content_manifest(previous, snapshot):
    """Refresh already reviewed scopes as a PR candidate, without adding IDs."""
    if snapshot.get("complete") is not True or snapshot.get("failures"):
        raise ValueError("cannot refresh from an incomplete source snapshot")
    archive_hash = snapshot.get("archive_sha256", "")
    if not re.fullmatch(r"[a-f0-9]{64}", archive_hash):
        raise ValueError("content candidate requires the downloaded archive digest")
    result = copy.deepcopy(previous)
    for resource in result["resources"]:
        if resource["source_id"] != snapshot.get("source") or resource["repository"] != snapshot.get("repository"):
            raise ValueError("content source identity mismatch")
        old = copy.deepcopy(resource)
        source_files = snapshot.get("files", {})
        root = resource["root"]
        required = set(resource.get("dependency_paths", [])) | {e["path"] for e in resource["license_evidence"]}
        old_files = {f["path"]: f for f in resource["files"]}
        # A missing former file is a structural change requiring explicit review.
        if set(old_files) - source_files.keys():
            raise ValueError("selected content scope is incomplete; review removals or moved roots explicitly")
        selected = {p for p in source_files if p.startswith(root + "/")} | required
        entries = []
        for path in sorted(selected):
            value = source_files[path]
            if path in old_files:
                entry = copy.deepcopy(old_files[path])
            else:
                entry = _file_entry(path, b"", root, resource["catalog_resource"])
            entry.update(size=value["size"], sha256=value["sha256"])
            entries.append(entry)
        resource["files"] = entries
        resource["source_commit"] = snapshot["ref"]
        resource["archive_sha256"] = archive_hash
        if old["version"] == old["source_commit"][:12]:
            resource["version"] = snapshot["ref"][:12]
        for evidence in resource["license_evidence"]:
            if old_files[evidence["path"]]["sha256"] != source_files[evidence["path"]]["sha256"]:
                evidence["declared"] = "unknown"
        if resource != old:
            resource["change"] = "update"
    errors = validate_content_manifest(result, snapshot)
    if errors:
        raise ValueError("; ".join(errors))
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--audit", type=Path, required=True)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--source-snapshot", type=Path, help="resolved source snapshot containing ref and archive_sha256; defaults to the audited inventory pin")
    parser.add_argument("--append-catalog", action="store_true")
    args = parser.parse_args(argv)
    catalog_path = ROOT / "data/resources.yaml"
    catalog = yaml.safe_load(catalog_path.read_text())
    source_snapshot = json.loads(args.source_snapshot.read_text()) if args.source_snapshot else None
    if source_snapshot and "snapshot" in source_snapshot:
        source_snapshot = source_snapshot["snapshot"]
    manifest, audit, updated, snapshot = build_content_release(args.archive, catalog, json.loads((ROOT / "docs/evidence/complete-directory/opendesign-inventory.json").read_text()), json.loads((ROOT / "docs/evidence/template-decoupling/design-system-inventory.json").read_text()), source_snapshot=source_snapshot)
    outputs = [(args.manifest, manifest), (args.audit, audit), (args.snapshot, {"snapshot": snapshot})]
    for target, data in outputs:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    if args.append_catalog:
        original = {r["id"]: r for r in catalog["resources"]}
        text = catalog_path.read_text()
        for resource in updated["resources"]:
            previous = original.get(resource["id"])
            if previous == resource:
                continue
            serialized = yaml.safe_dump([resource], allow_unicode=True, sort_keys=False)
            if previous is None:
                text += serialized
            else:
                pattern = r"(?ms)^- id: " + re.escape(resource["id"]) + r"\n.*?(?=^- id: |\Z)"
                text, count = re.subn(pattern, lambda _: serialized, text, count=1)
                if count != 1:
                    raise ValueError("cannot identify original canonical Resource block")
        catalog_path.write_text(text)
    print(json.dumps({k: audit[k] for k in ("resource_count", "resource_kinds", "projected_file_count", "projected_bytes", "uncovered_paths")}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
