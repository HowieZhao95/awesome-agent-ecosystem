# Complete OpenDesign content supply — 2026-10-21

This is plan 1's source-content packet, not default installation or Agent usage
acceptance. No AIPrompt, UI, upstream runtime, database or COS was changed here.

## Source and complete coverage

- Byte authority: the existing audited OpenDesign archive at
  `53231d40b778d88eba23f35547bf99485d3ae9fc`, archive SHA-256
  `edd9b2cf8f37f18bb26e070739a00149124adb3758572ae3bb4bc05e8816aba5`.
- The generator's default revision/digest come from the existing audited
  inventory. `--source-snapshot` accepts a resolved immutable source snapshot
  for subsequent reviewed updates; no revision registry is duplicated in code.
- All 114 design-template entry directories, ten additional actual frameworks
  found under `skills/`, and 152 design-system packages have a recorded owner.
- The 37 style-only entries are complete dependency files in their existing
  shared framework, not new template identities. Twelve Deck recipes and the
  delegated Kami Deck workflow receive Skill identities; existing IDs remain.
- `data/catalog-manifest.json` contains 239 complete packages: 25 templates,
  62 Skills/content recipes and 152 design systems. The packet has 5,915 file
  projections, 80,060,250 bytes, including required cross-root evidence.
- Every v2 file destination and entrypoint uses its original repository path.
  Resource dependencies reuse that same tree. Original bytes are not rewritten
  to hide broken sibling references, and a shared framework is not duplicated
  into each recipe package.
- Original repository/package license texts and explicitly scoped package
  declarations are retained. Existing review, rights and host-testing status
  are preserved; source inspection does not become usage testing.

## Reproduce without publishing

```bash
python scripts/opendesign_content_supply.py \
  --archive /path/to/the-reviewed-open-design.tar.gz \
  --manifest /tmp/opendesign-catalog-manifest.json \
  --audit /tmp/opendesign-content-audit.json \
  --snapshot /tmp/opendesign-source-snapshot.json
python -m unittest discover -s tests -v
python scripts/validate.py
```

The audit records all 276 input entries and every required file path, including
the destination of each style variant. An absent path or unresolved/cyclic
resource dependency rejects generation. `--append-catalog` applies only new
Resource records and the source fields that require correction, without
promoting lifecycle, review, license or host-testing status.

## Existing update pipeline

The local checkout started at `751db82`, behind the existing public P0 supply
implementation at `c6f2bee7d269b9ec4ca412158fc820dfee414920`. Its supply helpers,
manifest regression fixtures, existing weekly workflow and the two weekly
source cadences were restored from that exact commit, then minimally extended
for schema v2. The schedule was not newly added by this plan.

`auto-source-sync.py` still prepares a PR candidate, never an installation or
production publication. It records the downloaded archive digest and refreshes
the selected packages together. Missing former files or moved package roots
are structural changes: the automatic candidate is rejected, and a maintainer
must inspect the change, update the inventory/source mapping, and regenerate a
complete packet. This is not automatic support for arbitrary source migrations.

The previously published v1 Web Prototype collection remains a separate
compatibility path. Its exact seven-file manifest and source snapshot are
retained as regression fixtures; v2 uses a separate collection namespace in the
private consumer.

## Remaining work and external dependencies

Default installation and AIPrompt/Agent consumption belong to plans 2 and 3.
The packet does not install OpenDesign's daemon/connectors, HyperFrames helper
packages, external providers, credentials or paid generation services.
`live-dashboard` / `live-artifact` retain explicit connector limitations;
HyperFrames-related source instructions retain their execution prerequisites.
Scripts and media are fully preserved as source content, not executed here.

Publishing the packet requires the ordinary reviewed public PR and the existing
private supply pipeline. This local preparation did not push, publish, freeze
COS content or project rows into a live database.
