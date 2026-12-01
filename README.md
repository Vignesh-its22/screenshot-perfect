# DisasterX AI

**Agentic AI-powered disaster assessment and emergency response.**
See the Disaster. Understand the Impact. Coordinate the Response.

## What it does

| Module | What is implemented |
| --- | --- |
| Evidence intake | UAV images/videos, satellite imagery, GeoJSON/CSV; extension, size and file-signature checks; capture metadata |
| Object detection | Pretrained COCO-SSD (TensorFlow.js) running in the browser on images and sampled video frames |
| Damage assessment | Flood-extent heuristic (colour + texture), before/after change detection, analyst override |
| Georeferencing | Pinhole projection of detections to latitude/longitude with uncertainty; accuracy evaluation against ground truth (10 m target) |
| GIS map | Leaflet + OpenStreetMap, clustered markers, layers, GeoJSON import/export |
| Agentic AI | Orchestrator running six agents over a shared blackboard with failure isolation and an execution log |
| Risk and response | Configurable weighted risk score, resource recommendations, road routing that avoids blocked segments |
| Reports | CSV, GeoJSON, JSON and PDF exports |

## Honesty rules

- Every record shows its origin: model, sample, heuristic, analyst or imported.
- The bundled scenario and image are sample data and are labelled as such everywhere.
- No positional accuracy is claimed until an evaluation against surveyed points is run.
- No trained damage model or language model is connected; the app says so.

## Development

```bash
bun install
bun run dev      # start the app
bun run test     # unit and workflow tests
bun run build    # production build
```

Core logic is in `src/lib/disaster/`, screens in `src/routes/`, tests in `src/test/`.

## Notes

- Data is kept in memory for the session only; nothing is uploaded to a server.
- The detection model is downloaded on first use, so no model weights are stored in this repository.
