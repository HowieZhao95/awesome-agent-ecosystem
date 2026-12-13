import hashlib
import io
import json
import sys
import tarfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from source_tools.core import SnapshotError
from source_tools import agents
from validate import validate_data


def package(body="Review text", **extra):
    name = "@openclaw/reviewer"
    meta = {"name": name, "version": "1.2.3", "license": "MIT", "openclaw": {"template": "CLAW.md"}}
    role = {"schemaVersion": 1, "agent": {"id": "reviewer", "name": "Review", "description": "Check the work"}, **extra}
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as tar:
        for path, content in [("package.json", json.dumps(meta)), ("CLAW.md", "---\n" + yaml.safe_dump(role) + "---\n" + body),
                              ("workspace/AGENTS.md", "Do not merge this file into the role")]:
            file = tarfile.TarInfo("package/" + path)
            raw = content.encode()
            file.size = len(raw)
            tar.addfile(file, io.BytesIO(raw))
    raw = data.getvalue()
    entry = {"id": name, "version": "1.2.3", "type": "template", "state": "available", "publisher":{"id":"openclaw","trust":"official"}, "install": {"candidates": [
        {"sourceRef":"public-clawhub","package": name, "version":"1.2.3", "integrity": "sha256:" + hashlib.sha256(raw).hexdigest()}
    ]}}
    return entry, raw


class AgentTests(unittest.TestCase):
    def test_imports_only_locked_portable_role_text(self):
        entry, raw = package()
        role = agents.openclaw_role(entry, raw)
        self.assertEqual(role["instructions"], "Review text")
        self.assertEqual(role["title"], "Review")
        self.assertEqual(role["version"], "1.2.3")
        with self.assertRaises(SnapshotError):
            agents.openclaw_role(entry, raw + b"tampered")
        entry["id"] = "@openclaw/another"
        with self.assertRaises(SnapshotError):
            agents.openclaw_role(entry, raw)

    def test_profiles_reject_missing_dependencies_and_nonportable_actions(self):
        for entry, raw in [package(""), package("Read templates/work.md before use"),
                           package(automations=[{"name": "daily"}]), package(mcpServers={"paid":{}}),
                           package(plugins=[{"ref":"third-party"}])]:
            with self.assertRaises(SnapshotError):
                agents.openclaw_role(entry, raw)

    def test_unverified_or_unavailable_publisher_is_not_a_candidate(self):
        for override in [{"state": "withdrawn"}, {"publisher": {"id": "openclaw", "trust": "community"}},
                         {"install": {"candidates": []}}]:
            entry, raw = package()
            with self.assertRaises(SnapshotError):
                agents.openclaw_role({**entry, **override}, raw)

    def test_agency_frontmatter_never_supplies_permissions(self):
        src = b"---\nname: Designer\ndescription: Layout\ntools: [bash]\n---\n# Design\nUse grids.\n"
        role = agents.agency_role(src, "a" * 40)
        self.assertEqual(role["instructions"], "# Design\nUse grids.")
        self.assertNotIn("tools", role)
        with self.assertRaises(SnapshotError):
            agents.agency_role(src, "main")
        with self.assertRaises(SnapshotError):
            agents.agency_role(b"---\nname: no\n---\n", "a" * 40)

    def test_sixth_category_and_pinned_public_inputs(self):
        categories, sources, resources = [yaml.safe_load((ROOT/"data"/(key+".yaml")).read_text())
                                          for key in ("categories","sources","resources")]
        roles = [r for r in resources["resources"] if r["classification"]["category"] == "agents"]
        self.assertEqual({r["provenance"]["content_source"] for r in roles}, {"openclaw","agency-agents"})
        self.assertEqual(len(roles), 8)
        self.assertEqual(validate_data(categories, sources, resources), [])
        for r in roles:
            self.assertEqual(r["agent"]["sha256"], hashlib.sha256(r["agent"]["instructions"].encode()).hexdigest())
            self.assertTrue(r["agent"]["notice"])
            self.assertIn(r["id"], json.loads((ROOT/"data/catalog-manifest.json").read_text())["agents"])
        roles[0]["agent"]["notice"] = ""
        self.assertTrue(any("agent" in s and "notice" in s for s in validate_data(categories, sources, resources)))
        roles[0]["agent"]["tools"] = ["bash"]
        self.assertTrue(any("agent" in s and "field" in s for s in validate_data(categories, sources, resources)))
        roles[0]["agent"]["instructions"] += "unreviewed"
        self.assertTrue(any("agent" in s and "digest" in s for s in validate_data(categories, sources, resources)))
