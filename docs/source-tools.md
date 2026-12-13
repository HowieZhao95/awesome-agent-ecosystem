# Source snapshot and review tool

## Weekly candidate automation

The existing [weekly job](../.github/workflows/weekly-sync.yml) runs on Mondays at 01:00 UTC. It follows sources registered with weekly cadence in [data/sources.yaml](../data/sources.yaml). Local runs use the same `python scripts/auto-source-sync.py` command. Use `--source` to limit the run to one configured source.

All selected sources must pass before the job writes any reports. It checks the catalog and discovery queue, regenerates the site and checks that the release files did not change. Only the reports and the existing OpenDesign manifest update are eligible for the `bot/weekly-sync` PR. Repeated identical candidates produce no new diff. On any failed download or integrity check, check the Actions log and retry the same job. Do not infer removals from a failed snapshot.

The PR requires the existing `quality-gate / validate` check. See [maintenance](../MAINTENANCE.md) for token permissions. Merging a weekly report records the comparison baseline. Publishing an Agent requires the item-level review below. Existing private copies are independent of these reports.

## Manual snapshots

Install the project Python dependencies first with `python -m pip install -r requirements.txt`. Use a full commit SHA for every public Git snapshot. A branch name or tag is rejected. GitHub archive URLs must be HTTPS URLs for the declared repository and exact SHA. Tar archive roots must match `<repository-name>-<full-sha>`. A local directory is useful for inspection, but its relationship to the supplied SHA cannot be verified; the report marks that ref as caller-supplied. The archive URL path verifies the source locator and archive root, not the source publisher's rights claims.

```sh
python scripts/source-sync.py \
  --source opendesign \
  --ref 53231d40b778d88eba23f35547bf99485d3ae9fc \
  --archive /path/to/open-design-53231d40b778d88eba23f35547bf99485d3ae9fc.tar.gz \
  --output docs/evidence/phase2/source-opendesign.json

python scripts/source-sync.py \
  --source remotion \
  --ref 473352613039e718e46655a26df224851e84c4aa \
  --url https://codeload.github.com/remotion-dev/skills/tar.gz/473352613039e718e46655a26df224851e84c4aa \
  --output docs/evidence/phase2/source-remotion.json

python scripts/source-sync.py \
  --source legacy \
  --ref f8da353b267033f97837d61d3bb95f96882b34aa \
  --discovery-id skills/webapp-testing \
  --discovery-id skills/skill-creator \
  --output docs/evidence/phase2/source-legacy-subset.json
```

To compare against a prior report, pass its path with `--baseline` and write to a different `--output`. Reports wrap the raw snapshot in a `snapshot` field, so they can be supplied directly as baselines. Output paths cannot overwrite files under `data/`, generated catalog files, or the baseline.

Each file record contains its path, size, SHA-256, a fingerprint of extracted metadata, and only selected manifest or Skill frontmatter fields. File bodies and private product sources are never copied. The catalog comparison section joins each matched source path to its current resource id, title, summary, purpose, license metadata, selector, and recorded ref. Candidate ref differences are shown for review; the catalog remains unchanged.

Diffs identify additions, content changes, removals, and renames. A rename is paired first by stable manifest/Skill identity and then by equal content hash; duplicate-content matches are paired deterministically one-to-one by sorted path. An incomplete read still emits a candidate report with failures. In that case possible removals and renames are listed under `suppressed_incomplete_removals`, not proposed as changes. Exit codes are `0` for a complete snapshot, `2` for a partial snapshot, and `1` for an input or validation failure. The supplied baseline is read-only in all cases.

The legacy queue mode requires explicit `CATEGORY/NAME` selectors and emits only those entries' public discovery metadata. It omits stars and install counts. The report hashes the local queue input; its `--ref` is the legacy source's recorded baseline pointer, not proof that the working file came from that historical commit.

## Agent roles

The weekly runner combines each source's required `tracking.scope` with its `discover` patterns, excluding documentation and integrations. Agency Agents is read at a resolved Git commit. OpenClaw uses the official unexpired feed and the exact version and digest of each individual package. Changed bytes under an unchanged package version fail the batch. Never import files, executable hooks or runtime permissions from either source.

1. Open the changed [Agency Agents](evidence/source-sync/agency-agents.json) or [OpenClaw](evidence/source-sync/openclaw.json) report. Start with `diff.changes`. The `snapshot.files` section has the checks for each path or package. A removal requires investigation. A `blocked` entry stays out of the store. A `review` entry is eligible for human inspection only.
2. From the checked-out report, review one entry with the existing source tool. The command downloads and validates that version again. It refuses a mismatched digest or license. The output includes a local text profile and a proposed manifest pin. Keep this file outside the repository.

```sh
python scripts/source-sync.py --source agency-agents --review-agent design/design-ui-designer.md --output /tmp/agency-review.json
python scripts/source-sync.py --source openclaw --review-agent @openclaw/product-manager --output /tmp/openclaw-review.json
```

3. After explicit item approval, use the verified `pin` in `data/catalog-manifest.json` and update only that role in `data/resources.yaml`. Keep its public ID. Check the exact source path and version, authorship, license notice, portable instructions and all eight localized titles and summaries. Record the selected path or package in the source scope. A new version requires its own permission and host evidence. Keep it out of the usable catalog until these checks pass. Use the [existing evidence format](evidence/agent-roles-2026-12-13.md).
4. Run `python scripts/validate.py`, `npm run generate` and the quality gate. Review the release diff and merge through the protected branch. Product adoption still uses a pinned release and never rewrites existing project copies.

For offline review, provide the original Agency archive with `--archive` or the official unexpired OpenClaw feed (`feed.json`) and package (`<slug>.tgz`) with `--directory`. To inspect a different report, pass `--baseline`. Existing manual `--ref` commands remain available for the named source scope.
