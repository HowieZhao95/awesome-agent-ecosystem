"""Weekly automation is review-only, with the same parsers as manual review."""
import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml
from test_auto_source_sync import auto
from test_agent_roles import package
from source_tools.agents import FEED
from source_tools.core import SnapshotError

SHA = 'a' * 40
DESIGN = 'design/designer.md'
ROLE = b'---\nname: Design\ndescription: Review\n---\n# Mission\nWork with clients.'
LICENSE = b'MIT License\nPermission is hereby granted'


class WeeklyAgentTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.output = self.root / 'docs/evidence/source-sync'
        self.manifest = self.root / 'data/catalog-manifest.json'
        self.manifest.parent.mkdir()
        (self.manifest.parent / "agent-pins.json").write_text("{}\n")
        self.manifest.write_text('{"agents": {}}\n')
        self.sources = self.root / 'data/sources.yaml'
        self.sources.write_text(yaml.safe_dump({'sources': [
            {'id': 'agency-agents', 'url': 'https://github.com/msitarzewski/agency-agents',
             'tracking': {'scope': ['LICENSE', DESIGN], 'discover': ['*/*.md'], 'exclude': ['examples/**']}},
            {'id': 'openclaw', 'url': FEED, 'tracking': {'scope': ['@openclaw/reviewer'], 'discover': ['@openclaw/*']}}
        ]}))
        (self.root / 'data/resources.yaml').write_text('resources: []')

    def agency(self, extra=None, sha=SHA):
        archive = self.root / 'agency.tgz'
        files = {'LICENSE': LICENSE, DESIGN: ROLE, **(extra or {})}
        with tarfile.open(archive, 'w:gz') as tar:
            for name, raw in files.items():
                item = tarfile.TarInfo('agency-agents-' + sha + '/' + name)
                item.size = len(raw)
                tar.addfile(item, io.BytesIO(raw))
        return auto.run_one('agency-agents', root=self.root, resolver=lambda *_: sha, downloader=lambda *_: archive)

    def claw(self, *values, expired=False):
        feed = {'id': 'clawhub-official-templates', 'entries': [e for e, _ in values],
                'expiresAt': '2001-01-01T00:00:00Z' if expired else '2099-01-01T00:00:00Z'}
        urls = {FEED: json.dumps(feed).encode()}
        for entry, raw in values:
            name, version = entry['id'], entry['version']
            slug = name.split('/')[1]
            urls[f'https://clawhub.ai/api/npm/{name}/-/openclaw-{slug}-{version}.tgz'] = raw

        def fetch(url, **kwargs):
            self.assertFalse(kwargs.get('allow_redirects', True))
            self.assertNotIn('Authorization', kwargs.get('headers', {}))
            return type('R', (), {'status_code': 200, 'iter_content': lambda self, size: [urls[url]]})()
        with patch('source_tools.agents.requests.get', side_effect=fetch):
            return auto.run_one('openclaw', root=self.root, token='test-only')

    def store(self, report):
        key = report['snapshot']['source']
        return auto.write_catalog_candidates({key: report}, self.output, self.manifest)

    def test_existing_cron_includes_both_sources(self):
        sources = yaml.safe_load((auto.ROOT / 'data/sources.yaml').read_text())
        self.assertEqual(set(auto.automated_source_ids(sources)),
                         {'opendesign', 'remotion', 'agency-agents', 'openclaw'})
        workflow = (auto.ROOT / '.github/workflows/weekly-sync.yml').read_text()
        self.assertIn('python scripts/auto-source-sync.py', workflow)
        self.assertIn('docs/evidence/source-sync/*.json', workflow)
        self.assertNotIn('auto-merge', workflow)
        self.assertIn('steps.snapshot.outputs.agent_summary', workflow)
        self.assertLess(workflow.index('scripts/auto-source-sync.py'), workflow.rindex('python scripts/validate.py'))
        self.assertNotIn('data/resources.yaml', workflow.split('add-paths:')[1].split('body:')[0])

    def test_summary_is_limited_to_new_deltas(self):
        report = self.claw(package(), package('hidden', slug='private', skills=['skill']))
        summary = auto.agent_summary({'openclaw': report}, ['openclaw'])
        self.assertIn('openclaw', summary)
        self.assertIn('2', summary)
        self.assertIn('1', summary)
        self.assertNotIn('private', summary)
        self.assertNotIn('openclaw', auto.agent_summary({'openclaw': report}, []))

    def test_review_reads_one_pinned_role_only_and_rechecks_its_digest(self):
        source = auto.SOURCE_SYNC.source_record('agency-agents', self.sources)
        snapshot = self.agency({'design/brand.md': ROLE})['snapshot']
        archive = self.root / 'agency.tgz'
        detail = auto.SOURCE_SYNC.review_agent(source, snapshot, 'design/brand.md', archive=archive)
        self.assertEqual(detail['pin']['path'], 'design/brand.md')
        self.assertEqual(detail['pin']['version'], SHA)
        self.assertEqual(detail['pin']['instructionsSha256'],detail['profile']['sha256'])
        self.assertEqual(detail['pin']['licenseSha256'],snapshot['files']['LICENSE']['sha256'])
        self.assertIn('Work with clients', detail['profile']['instructions'])
        self.agency({'design/brand.md': ROLE + b' changed'})
        with self.assertRaises(SnapshotError):
            auto.SOURCE_SYNC.review_agent(source, snapshot, 'design/brand.md', archive=archive)

    def test_openclaw_review_rechecks_package_and_refuses_blocked_entries(self):
        source = auto.SOURCE_SYNC.source_record('openclaw', self.sources)
        entry, raw = package(slug='new', version='0.2.0')
        report = self.claw(package(), (entry,raw), package('hidden', slug='blocked', plugins=[{}]))
        snapshot = report['snapshot']
        (self.root/'feed.json').write_text(json.dumps({
            'id':'clawhub-official-templates','entries':[entry],'expiresAt':'2099-01-01T00:00:00Z'}))
        (self.root/'new.tgz').write_bytes(raw)
        detail = auto.SOURCE_SYNC.review_agent(source, snapshot, entry['id'], directory=self.root)
        self.assertEqual(detail['pin']['package'],entry['id'])
        self.assertEqual(detail['pin']['version'],'0.2.0')
        self.assertEqual(detail['pin']['packageSha256'],snapshot['files'][entry['id']]['sha256'])
        for name in ['@openclaw/blocked','@openclaw/unknown']:
            with self.assertRaises(SnapshotError):
                auto.SOURCE_SYNC.review_agent(source, snapshot, name, directory=self.root)
        snapshot['files'][entry['id']]['sha256']='0'*64
        with self.assertRaises(SnapshotError):
            auto.SOURCE_SYNC.review_agent(source, snapshot, entry['id'], directory=self.root)

    def test_agency_discovers_scoped_new_role_and_skips_unrelated_commits(self):
        report = self.agency({'examples/sample.md': ROLE})
        self.assertNotIn('Work with clients', json.dumps(report))
        self.assertNotIn('examples/sample.md', report['snapshot']['files'])
        self.assertEqual(self.store(report), ['agency-agents'])
        self.assertEqual(self.store(self.agency(sha='b' * 40)), [])
        new = self.agency({'design/brand.md': ROLE}, sha='c' * 40)
        changes = new['diff']['changes']
        self.assertEqual([(c['kind'], c['path']) for c in changes], [('added', 'design/brand.md')])
        self.assertEqual(new['snapshot']['files']['design/brand.md']['metadata']['status'], 'review')
        self.assertEqual(self.manifest.read_text(), '{"agents": {}}\n')

    def test_feed_supports_mixed_versions_new_roles_updates_and_idempotence(self):
        first = package()
        self.store(self.claw(first))
        new = package('Another body', slug='producer', version='0.1.5')
        changed = package('New instructions', version='1.2.4')
        report = self.claw(new, changed)
        self.assertNotIn('New instructions', json.dumps(report))
        self.assertEqual({c['path']: c['kind'] for c in report['diff']['changes']},
                         {'@openclaw/producer':'added','@openclaw/reviewer':'changed'})
        self.assertEqual(report['snapshot']['files']['@openclaw/producer']['metadata']['version'], '0.1.5')
        self.assertEqual(self.store(report), ['openclaw'])
        self.assertEqual(self.store(self.claw(changed, new)), [])
        self.assertEqual(self.manifest.read_text(), '{"agents": {}}\n')

    def test_invalid_supply_keeps_prior_evidence(self):
        approved = package()
        self.store(self.claw(approved))
        before = (self.output / 'openclaw.json').read_bytes()
        entry, raw = approved
        for inputs in [[], [approved, approved], [(entry, raw + b'wrong')], [({**entry, 'publisher': {}}, raw)]]:
            with self.assertRaises(SnapshotError):
                self.store(self.claw(*inputs))
        with self.assertRaises(SnapshotError):
            self.store(self.claw(approved, expired=True))
        self.assertEqual((self.output / 'openclaw.json').read_bytes(), before)

    def test_unsupported_candidates_are_flagged_without_exposing_their_text(self):
        report = self.claw(package(), package('hidden', slug='dependent', plugins=[{}]),
                           package('hidden', slug='unknown', license='unknown'))
        self.assertNotIn('hidden',json.dumps(report))
        statuses = {key: item['metadata']['status'] for key,item in report['snapshot']['files'].items()}
        self.assertEqual(statuses, {'@openclaw/reviewer':'review','@openclaw/dependent':'blocked','@openclaw/unknown':'blocked'})

    def test_rejects_replacement_bytes_under_the_same_package_version(self):
        self.store(self.claw(package()))
        with self.assertRaises(SnapshotError):
            self.store(self.claw(package("Replacement with same package version")))

    def test_changed_license_is_visible_and_a_missing_selected_file_fails_closed(self):
        self.store(self.agency())
        revised = self.agency({'LICENSE': LICENSE + b' Updated'})
        self.assertEqual([(c['kind'], c['path']) for c in revised['diff']['changes']], [('changed','LICENSE')])
        with self.assertRaises(SnapshotError):
            self.store(self.agency({'LICENSE': b'Unknown license'}))
        sources = yaml.safe_load(self.sources.read_text())
        sources['sources'][0]['tracking']['scope'].append('design/missing.md')
        self.sources.write_text(yaml.safe_dump(sources))
        with self.assertRaises(SnapshotError):
            self.store(self.agency())
