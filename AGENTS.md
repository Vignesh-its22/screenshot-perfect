<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules (DisasterX AI)

- Domain logic lives in `src/lib/disaster/*.ts` as pure functions with tests in `src/test/disaster-*.test.ts`; route files only render and call them. Why: keeps scoring, georeferencing and agents testable.
- Every result record carries an `origin` (model / sample / heuristic / manual / import) and the UI shows it with `OriginTag`. Why: sample or heuristic data must never read as AI inference.
- Object detection runs in the browser (`detector.ts`, TensorFlow.js COCO-SSD, loaded on demand); there is no Python or server inference. When a model cannot load, show "MODEL NOT CONFIGURED" and no results. Why: user chose an all-in-app build.
- Session state is the in-memory store in `store.tsx`; nothing is persisted and there is no sign-in. Why: user chose session-only data.
- Browser-only code (Leaflet, canvas, TensorFlow, jsPDF) is imported dynamically inside effects or handlers, never at module scope of an SSR-reachable file. Why: pages are server-rendered.
- Keep `leaflet` on 1.9.x with `leaflet.markercluster` 1.5.x. Why: markercluster 2.x targets Leaflet 2 and ships no CSS at the old paths.
- Sample scenario values must be deterministic (no Date.now/Math.random at build time). Why: server and client render the same initial state.
- Recharts series set `isAnimationActive={false}` and charts render through `ChartBox`. Why: respects reduced motion and avoids SSR measurement.
