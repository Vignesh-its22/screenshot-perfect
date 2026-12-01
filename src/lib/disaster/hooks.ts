import { useMemo, useSyncExternalStore } from "react";
import { detectorStore } from "./detector";
import { planResponse } from "./response";
import { rankSites, severityIndex } from "./risk";
import { useStore } from "./store";

/** Live risk ranking and response plan, recomputed whenever the session data changes. */
export function useAssessment() {
  const { state, sites } = useStore();
  return useMemo(() => {
    const ranked = rankSites(sites, state.facilities, state.resources, state.riskConfig);
    const plan = planResponse(ranked, sites, state.facilities, state.resources, state.roads);
    return { ranked, plan, index: severityIndex(ranked, sites) };
  }, [sites, state.facilities, state.resources, state.riskConfig, state.roads]);
}

export function useDetectorStatus() {
  return useSyncExternalStore(detectorStore.subscribe, detectorStore.getStatus, detectorStore.getServerStatus);
}

const noop = () => () => {};
/** True only in the browser after hydration; use to gate browser-only rendering. */
export function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}
