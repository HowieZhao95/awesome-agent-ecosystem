"""Complete pinned content supply, independent of the AIPrompt/UI runtime."""
import copy
import hashlib
import importlib.util
import json
import inspect
import io
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
MODULE = ROOT / "scripts/opendesign_content_supply.py"
ARCHIVE = Path.home() / ".codex/backups/opendesign-core/p4-upstream-browser/open-design-53231d40b778d88eba23f35547bf99485d3ae9fc.tar.gz"


class ContentSupplyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.supply = None
        if MODULE.exists():
            spec = importlib.util.spec_from_file_location("content_supply", MODULE)
            cls.supply = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(cls.supply)

    def require_supply(self):
        self.assertIsNotNone(self.supply, "complete OpenDesign content supply must be implemented")
        return self.supply

    def release(self):
        supply = self.require_supply()
        if not ARCHIVE.exists():
            self.skipTest("pinned source archive is not available")
        if not hasattr(self.__class__, "built"):
            self.__class__.built = supply.build_content_release(
                ARCHIVE,
                yaml.safe_load((ROOT / "data/resources.yaml").read_text()),
                json.loads((ROOT / "docs/evidence/complete-directory/opendesign-inventory.json").read_text()),
                json.loads((ROOT / "docs/evidence/template-decoupling/design-system-inventory.json").read_text()),
            )
        return self.__class__.built

    def test_every_template_entry_and_design_system_has_a_complete_package_destination(self):
        manifest, audit, _, snapshot = self.release()
        self.assertEqual(manifest["schema_version"], 2)
        self.assertEqual(audit["template_entry_count"], 114)
        self.assertEqual(audit["design_system_count"], 152)
        self.assertEqual(audit["additional_framework_count"], 10)
        self.assertEqual(audit["uncovered_paths"], [])
        self.assertEqual(audit["omitted_entries"], [])
        self.assertEqual(audit["style_variant_count"], 37)
        self.assertEqual(len(audit["entries"]), 276)
        released = {f["path"] for r in manifest["resources"] for f in r["files"]}
        self.assertTrue(all(path in released for path in audit["required_paths"]))
        self.assertEqual(self.supply.validate_content_manifest(manifest, snapshot), [])

    def test_keeps_all_framework_files_binary_bytes_and_per_package_license_claims(self):
        manifest, _, _, _ = self.release()
        resources = {r["resource_id"]: r for r in manifest["resources"]}
        deck = resources["opendesign.html-ppt"]
        self.assertTrue(all(r["kind"] in {"template", "design-system", "skill"} for r in resources.values()))
        self.assertEqual({e["declared"] for e in deck["license_evidence"]}, {"MIT", "Apache-2.0"})
        landing = resources["opendesign.open-design-landing"]
        binary = next(f for f in landing["files"] if f["relative_path"] == "design-templates/open-design-landing/assets/hero.png")
        self.assertEqual(binary["size"], 2058917)
        self.assertEqual(binary["mime_type"], "image/png")
        self.assertEqual(binary["role"], "asset")
        self.assertTrue(any(f["path"].endswith("html-ppt/assets/runtime.js") for f in deck["files"]))
        self.assertTrue(any(f["path"].endswith("html-ppt-zhangzara-vellum/LICENSE") for f in deck["files"]))
        rich = resources["opendesign.agentic-design-system"]
        self.assertTrue({"design-systems/agentic/USAGE.md", "design-systems/agentic/system/kit.html", "design-systems/agentic/source/token-contract.report.json"} <= {f["relative_path"] for f in rich["files"]})

    def test_preserves_repository_relative_layout_for_sibling_dependencies(self):
        manifest, _, _, _ = self.release()
        for resource in manifest["resources"]:
            self.assertEqual(resource["entrypoint"], resource["root"] + ("/DESIGN.md" if resource["kind"] == "design-system" else "/SKILL.md"))
            for file in resource["files"]:
                self.assertEqual(file["relative_path"], file["path"])

    def test_preserves_existing_resource_ids_review_and_host_testing_state(self):
        manifest, _, catalog, _ = self.release()
        original = yaml.safe_load((ROOT / "data/resources.yaml").read_text())
        by_id = {r["id"]: r for r in catalog["resources"]}
        for item in original["resources"]:
            self.assertEqual(by_id[item["id"]]["id"], item["id"])
            for field in ["classification", "license", "review", "verification", "lifecycle"]:
                self.assertEqual(by_id[item["id"]][field], item[field])
        releases = {r["resource_id"]: r for r in manifest["resources"]}
        self.assertEqual(releases["opendesign.html-ppt-course-module"]["kind"], "skill")
        self.assertNotIn("opendesign.html-ppt-zhangzara-vellum", releases)
        for release in manifest["resources"]:
            self.assertEqual(release["catalog_resource"], by_id[release["resource_id"]])
            self.assertNotEqual(release["catalog_resource"]["verification"]["level"], "usage-tested")

    def test_resource_dependencies_resolve_without_duplicate_whole_framework_copies(self):
        manifest, _, _, snapshot = self.release()
        by_id = {r["resource_id"]: r for r in manifest["resources"]}
        recipe = by_id["opendesign.html-ppt-course-module"]
        self.assertIn("opendesign.html-ppt", recipe["dependencies"])
        self.assertFalse(any(f["path"].startswith("design-templates/html-ppt/") for f in recipe["files"]))
        self.assertIn("opendesign.open-design-landing", by_id["opendesign.open-design-landing-deck"]["dependencies"])
        tampered = copy.deepcopy(manifest)
        tampered["resources"][0]["dependencies"] = ["missing.resource"]
        self.assertTrue(any("dependency" in e for e in self.supply.validate_content_manifest(tampered, snapshot)))
        tampered = copy.deepcopy(manifest)
        tampered["resources"][0]["dependencies"] = [tampered["resources"][0]["resource_id"]]
        self.assertTrue(any("cycle" in e for e in self.supply.validate_content_manifest(tampered, snapshot)))

    def test_validation_rejects_changed_bytes_missing_scope_and_undeclared_cross_root_files(self):
        manifest, _, _, snapshot = self.release()
        for change, expected in (("digest", "digest"), ("missing", "incomplete"), ("scope", "scope")):
            tampered = copy.deepcopy(manifest)
            target = tampered["resources"][0]
            if change == "digest":
                target["files"][0]["sha256"] = "0" * 64
            elif change == "missing":
                target["files"] = [f for f in target["files"] if f["path"] != target["root"] + "/SKILL.md"]
            else:
                target["files"][0]["path"] = "apps/daemon/src/server.ts"
            self.assertTrue(any(expected in e for e in self.supply.validate_content_manifest(tampered, snapshot)), change)

    def test_real_content_generation_is_deterministic_and_fits_reviewed_batch_limits(self):
        manifest, audit, _, snapshot = self.release()
        self.assertLess(sum(f["size"] for r in manifest["resources"] for f in r["files"]), 128 * 1024 * 1024)
        self.assertTrue(all(len(r["files"]) <= 1024 for r in manifest["resources"]))
        self.assertTrue(all(r["archive_sha256"] == "edd9b2cf8f37f18bb26e070739a00149124adb3758572ae3bb4bc05e8816aba5" for r in manifest["resources"]))
        self.assertEqual(audit["required_bytes"], sum(snapshot["files"][p]["size"] for p in audit["required_paths"]))
        self.assertEqual(manifest, self.supply.build_content_release(
            ARCHIVE,
            yaml.safe_load((ROOT / "data/resources.yaml").read_text()),
            json.loads((ROOT / "docs/evidence/complete-directory/opendesign-inventory.json").read_text()),
            json.loads((ROOT / "docs/evidence/template-decoupling/design-system-inventory.json").read_text()),
        )[0])

    def test_refreshes_complete_content_as_a_candidate_without_changing_resource_identity(self):
        self.require_supply()
        refresh = getattr(self.supply, "refresh_content_manifest", None)
        self.assertTrue(callable(refresh), "complete-content candidate refresh must be implemented")
        manifest, _, _, snapshot = self.release()
        changed = copy.deepcopy(snapshot)
        changed["ref"] = "a" * 40
        changed["archive_sha256"] = "b" * 64
        selected = manifest["resources"][0]["root"] + "/SKILL.md"
        changed["files"][selected]["sha256"] = "c" * 64
        candidate = refresh(manifest, changed)
        self.assertEqual([r["resource_id"] for r in candidate["resources"]], [r["resource_id"] for r in manifest["resources"]])
        self.assertTrue(all(r["source_commit"] == "a" * 40 for r in candidate["resources"]))
        self.assertTrue(all(r["archive_sha256"] == "b" * 64 for r in candidate["resources"]))
        self.assertEqual(refresh(candidate, changed), candidate)
        changed["complete"] = False
        with self.assertRaisesRegex(ValueError, "incomplete"):
            refresh(candidate, changed)

    def test_embedded_catalog_profiles_reference_actual_files_in_the_same_source_package(self):
        manifest, _, _, _ = self.release()
        for resource in manifest["resources"]:
            paths = {file["path"] for file in resource["files"]}
            for field in ["template", "design_system"]:
                for file in resource["catalog_resource"].get(field, {}).get("files", []):
                    self.assertIn(file["path"], paths, resource["resource_id"])

    def test_resolved_snapshot_is_the_only_revision_and_archive_digest_authority(self):
        supply = self.require_supply()
        self.assertIn("source_snapshot", inspect.signature(supply.build_content_release).parameters,
                      "content upgrades must not require editing generator constants")
        catalog = yaml.safe_load((ROOT / "data/resources.yaml").read_text())
        catalog["resources"] = [r for r in catalog["resources"] if r["id"] == "opendesign.web-prototype"]
        inventory = json.loads((ROOT / "docs/evidence/complete-directory/opendesign-inventory.json").read_text())
        inventory["inputs"]["design-templates"]["entries"] = [r for r in inventory["inputs"]["design-templates"]["entries"] if r["slug"] == "web-prototype"]
        inventory["inputs"]["skills"]["entries"] = []
        revision = "a" * 40
        fixture_files = {"LICENSE": b"Apache License", "design-templates/AGENTS.md": b"Content instructions", "design-templates/web-prototype/SKILL.md": b"---\nname: web-prototype\n---\nBuild a prototype.", "design-templates/web-prototype/assets/template.html": b"<html><body>Seed</body></html>", "design-templates/web-prototype/example.html": b"<html><body>Example</body></html>", "design-templates/web-prototype/references/checklist.md": b"Check the result", "design-templates/web-prototype/references/layouts.md": b"Layout guidance"}
        with tempfile.TemporaryDirectory() as td:
            archive = Path(td) / "candidate.tar.gz"
            with tarfile.open(archive, "w:gz") as tar:
                for path, body in fixture_files.items():
                    info = tarfile.TarInfo("open-design-" + revision + "/" + path)
                    info.size = len(body)
                    tar.addfile(info, io.BytesIO(body))
            archive_hash = hashlib.sha256(archive.read_bytes()).hexdigest()
            snapshot = {"source": "opendesign", "repository": "nexu-io/open-design", "ref": revision, "archive_sha256": archive_hash}
            manifest, _, _, _ = supply.build_content_release(archive, catalog, inventory, {"entries": []}, source_snapshot=snapshot)
            resource = manifest["resources"][0]
            self.assertEqual(resource["source_commit"], revision)
            self.assertEqual(resource["archive_sha256"], archive_hash)
            self.assertEqual(resource["catalog_resource"]["provenance"]["upstream"]["ref"]["value"], revision)
            with tarfile.open(archive, "w:gz") as tar:
                for path, body in {**fixture_files, "design-templates/unreviewed/SKILL.md": b"New"}.items():
                    info = tarfile.TarInfo("open-design-" + revision + "/" + path)
                    info.size = len(body)
                    tar.addfile(info, io.BytesIO(body))
            snapshot["archive_sha256"] = hashlib.sha256(archive.read_bytes()).hexdigest()
            with self.assertRaisesRegex(ValueError, "unreviewed"):
                supply.build_content_release(archive, catalog, inventory, {"entries": []}, source_snapshot=snapshot)
            archive.write_bytes(archive.read_bytes() + b"tampered")
            with self.assertRaisesRegex(ValueError, "digest"):
                supply.build_content_release(archive, catalog, inventory, {"entries": []}, source_snapshot=snapshot)

    def test_checked_in_release_validates_without_local_archive_and_rejects_kind_mismatch(self):
        supply = self.require_supply()
        manifest = json.loads((ROOT / "data/catalog-manifest.json").read_text())
        snapshot = json.loads((ROOT / "docs/evidence/source-sync/opendesign.json").read_text())["snapshot"]
        self.assertEqual(supply.validate_content_manifest(manifest, snapshot), [])
        manifest["resources"][0]["kind"] = "design-system"
        self.assertTrue(any("kind" in error for error in supply.validate_content_manifest(manifest, snapshot)))

    def test_source_projection_retains_valid_manifest_discovery_paths_and_nonpath_selectors(self):
        supply = self.require_supply()
        manifest = json.loads((ROOT / "data/catalog-manifest.json").read_text())
        package = next(r for r in manifest["resources"] if r["resource_id"] == "opendesign.design-system.airbnb")
        resource = copy.deepcopy(package["catalog_resource"])
        primary = package["root"] + "/manifest.json"
        resource["provenance"]["upstream"]["path"] = primary
        resource["provenance"]["upstream"]["selector"] = "manifest-fields"
        projected = supply._source_resource(resource, package["root"], package["source_commit"], {f["path"]: b"" for f in package["files"]})
        self.assertEqual(projected["provenance"]["upstream"]["path"], primary)
        self.assertEqual(projected["provenance"]["upstream"]["selector"], "manifest-fields")


class ReviewedReleaseTests(unittest.TestCase):
    def test_live_artifact_carries_the_upstream_data_binding_renderer(self):
        manifest = json.loads((ROOT / "data/catalog-manifest.json").read_text())
        live = next(r for r in manifest["resources"] if r["resource_id"] == "opendesign.live-artifact")
        renderer = "apps/daemon/src/live-artifacts/render.ts"
        self.assertIn(renderer, live["dependency_paths"])
        self.assertEqual([f["path"] for f in live["files"] if f["path"].startswith("apps/daemon/")], [renderer])

    def test_current_release_includes_aster_and_pins_all_profiles(self):
        manifest = json.loads((ROOT / "data/catalog-manifest.json").read_text())
        resources = {r["resource_id"]: r for r in manifest["resources"]}
        self.assertTrue("opendesign.aster-atelier" in resources)
        for slug in ("docs-page", "html-ppt-pitch-deck", "live-dashboard", "motion-frames", "social-carousel", "web-prototype"):
            row = resources["opendesign." + slug]
            self.assertIn(f"plugins/_official/examples/{slug}/open-design.json", {item["path"] for item in row["license_evidence"]})
        for row in resources.values():
            for preview in row["catalog_resource"]["previews"]:
                if "github.com/nexu-io/open-design/blob/" in preview["url"]:
                    self.assertIn(row["source_commit"], preview["url"])
        aster = resources["opendesign.aster-atelier"]
        self.assertEqual(aster["kind"], "template")
        self.assertTrue(any(f["path"].endswith("/example.html") for f in aster["files"]))
        self.assertEqual({r["source_commit"] for r in resources.values()}, {"ed27ee546ea8a3a99e8842dbf118c4ecce8073e1"})
        self.assertEqual(len([r for r in resources.values() if r["kind"] == "design-system"]), 152)


if __name__ == "__main__":
    unittest.main()
