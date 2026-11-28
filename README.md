# Minecraft Reconstruction Review

Phone-friendly visual reports for Floating reconstruction. The Source image card keeps mask navigation and evidence layers together. Both review paths default to dark gray with blue controls.

- `single/index.html` renders a supplied screenshot with its masks, grids, assembly and decoded export counts. A one-off image without visible reference geometry shows accuracy as unmeasured.
- `review-site/` renders matched experiment scorecards and image comparisons, including per-surface evidence and review notes.

The [reconstruction repository](https://github.com/jeremyepling/minecraft-image-reconstruction) runs the predictor, verifies saved evidence and assembles the deployment. The app consumes generated evidence. Keep screenshots, labels, unpublished run manifests and datapacks outside this repository.

## Generate a review

Clone this repository beside the reconstruction checkout or pass its location with `--app-root`. From the reconstruction checkout, use `python -m benchmark.build_floating_single_review` for a source image and `python -m benchmark.publish_floating_review` for a scored experiment. Both commands have `--help` for the expected run outputs. The reconstruction guide covers protected previews and verified scorecard publication.

- Single image bundle routes are `/review` and `/scores`. Append `?surface=<mask-id>` to open a saved mask directly.
- Experiment bundle routes are `/runs/<id>/review` and `/runs/<id>/scores`. The experiment manifest links to its saved evidence.
