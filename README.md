# Minecraft Reconstruction Review

The Floating Review home page links to one-off screenshot reports and scored experiments. Both use the same dark gray and blue stylesheet at `review-site/styles.css` and the same Source image controls.

The viewer keeps your chosen evidence layer as you step through masks. When a scored mask lacks that layer, it shows the mask and restores the chosen layer on the next mask that has it.

- `single/index.html` renders a supplied screenshot with its masks, grids, assembly and decoded export counts. A one-off image without visible reference geometry shows accuracy as unmeasured.
- `review-site/` renders matched experiment scorecards and image comparisons, including per-surface evidence and review notes.

The [reconstruction repository](https://github.com/jeremyepling/minecraft-image-reconstruction) runs the predictor, verifies saved evidence and assembles the deployment. The app consumes generated evidence. Keep screenshots, labels, unpublished run manifests and datapacks outside this repository.

## Generate a review

Clone this repository beside the reconstruction checkout or pass its location with `--app-root`. From the reconstruction checkout, use `python -m benchmark.build_floating_single_review` for a source image and `python -m benchmark.publish_floating_review` for a scored experiment. Both commands have `--help` for the expected run outputs. The reconstruction guide covers protected previews and verified scorecard publication.

- A protected bundle opens at `/` and can show both types of report. The one-off routes are `/single/review` and `/single/scores`. The review URL records the selected mask and evidence layer.
- Experiment routes are `/runs/<id>/review` and `/runs/<id>/scores`. The bundle indexes tracked experiment manifests with `review-home.json`. Public deployments stage the published experiments only.
