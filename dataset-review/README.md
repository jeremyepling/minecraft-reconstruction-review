# Minecraft Dataset Review

This standalone page reviews native Minecraft screenshots at `/dataset-review/`. From the repository root, run `python -m http.server 8000` and open `http://localhost:8000/dataset-review/` after staging the generated evidence.

## Stage a dataset

Place the generated `manifest.json` and `images/` directory next to `index.html` in the copy being served. Keep generated images and source-world evidence outside this repository. The manifest has a stable `dataset_id`, a display `title`, and an ordered `images` array. Each screenshot has the following fields.

Assets are relative to the page, so another review round can be staged at a sibling route such as `/greenhouse-review/`. Give that round a distinct `dataset_id` to keep its feedback separate. Preserve the original route and manifest when retaining an earlier review.

| Field | Value |
| --- | --- |
| `id` | Unique screenshot identifier |
| `scene_id` | Shared identifier for the same scene across detail tiers |
| `title` | Display name for the scene |
| `kind` | `exterior` or `interior` |
| `family` | Optional build-family identifier |
| `tier` | 0 for full blocks, 1 for structural details, 2 for decorative |
| `tier_label` | Display name for the detail tier |
| `palette` | Array of material names, or an empty array |
| `image` | Relative filename such as `images/scene-001-t0.webp` |
| `sha256` | Hex SHA-256 of the served image file |

Use a new dataset ID for a new review batch. The browser also checks each stored record against the manifest’s screenshot hash so feedback is only restored for the image it describes.

## Review and export

**Accept & next** saves the decision and advances through the queue. **Reject** and **Unsure** keep the current image open for reason flags and notes. Use Previous and Next to revisit an image, or Skip to come back later. Skipped images remain in the unreviewed queue. Use **1**, **2**, **3**, **←**, or **→** when focus is outside the form fields.

The page saves feedback in the current browser and origin, then resumes at the last viewed image. **Download feedback JSON** exports every image with a judgment, reason, or note in the `minecraft-dataset-feedback-v1` schema. Each exported record carries the image hash, scene and tier, the judgment and reason IDs, notes, and timestamps. **Copy feedback summary** provides a plain-text version for sharing. If browser storage fails, download the feedback while the tab is open.
