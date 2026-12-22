# OpenDesign 0.27.4 content candidate

The [stable release](https://github.com/nexu-io/open-design/releases/tag/open-design-v0.27.4) points to `ed27ee546ea8a3a99e8842dbf118c4ecce8073e1`. The distribution version lives in `apps/packaged/package.json`. The source archive SHA-256 is `e5ed8eacaba6dd5b5ebb8854c7292c2df2a7323b2c77cf46d07b9969b03fe07d`.

The [audit](2026-12-20-opendesign-content-audit.json) accounts for 115 template directories, ten additional frameworks under skills and 152 design systems. The 37 style entries stay with their parent frameworks. The release has 26 templates, 152 design systems and 62 recipes or skills, with 5,925 file projections and 80,669,997 bytes. No selected path is missing. The manifest SHA-256 is `7761181e539dce3fe079abd73464c678e88bc730a0bf1882aec7c7d6298ee74b`.

Aster Atelier uses the same standalone HTML for the preview and the editable seed. The profile records both roles and the frozen file appears once. Historical review evidence retains its original provenance. Six declarations under plugins/_official/examples were checked against the new archive and included with the corresponding packages. The Social Carousel preview was verified in the new snapshot. Unmapped template and design-system directories fail generation.

Reproduce from the repository root with the pinned archive, Python requirements and a scratch directory.

```sh
work=$(mktemp -d)
python3 scripts/opendesign_content_supply.py \
  --source-snapshot docs/evidence/source-sync/opendesign.json \
  --archive "$ARCHIVE" --manifest "$work/manifest.json" \
  --snapshot "$work/snapshot.json" --audit "$work/audit.json"
cmp data/catalog-manifest.json "$work/manifest.json"
cmp docs/evidence/source-sync/opendesign.json "$work/snapshot.json"
cmp docs/evidence/2026-12-20-opendesign-content-audit.json "$work/audit.json"
```

The local reader verified all files against the fixed archive. The second freeze wrote no duplicate objects. An isolated host read the instructions and selected template, design-system and binary files. These checks grant no individual review approval or publication status. No objects were uploaded to production.

The authoring pass adds the upstream pure HTML binding renderer to Live Artifact. The file imports a schema only as a TypeScript type. Bun can render the supplied local data without a daemon. Connector-backed refresh requires the upstream services and is outside this package.
