import { Input } from "@/components/ui/input";
import type { MetaErrors, MetaFormValues } from "@/lib/disaster/meta-form";
import { Field } from "./ui";

const FIELDS: Array<{ key: keyof MetaFormValues; label: string; hint: string; type?: string }> = [
  { key: "lat", label: "Latitude (°)", hint: "UAV GNSS position, −90 to 90" },
  { key: "lon", label: "Longitude (°)", hint: "−180 to 180" },
  { key: "altitudeM", label: "Altitude above ground (m)", hint: "UAV height over terrain" },
  { key: "headingDeg", label: "Camera heading (°)", hint: "Direction of image top, 0 = north" },
  { key: "pitchDeg", label: "Camera tilt (°)", hint: "0 = straight down, up to 89" },
  { key: "hfovDeg", label: "Horizontal field of view (°)", hint: "Or give focal length and sensor width" },
  { key: "focalMm", label: "Focal length (mm)", hint: "Optional camera parameter" },
  { key: "sensorMm", label: "Sensor width (mm)", hint: "Optional camera parameter" },
  { key: "capturedAt", label: "Acquisition time (UTC)", hint: "When the evidence was captured", type: "datetime-local" },
];

export function MetaFields({ idPrefix, values, errors, onChange }: { idPrefix: string; values: MetaFormValues; errors: MetaErrors; onChange: (next: MetaFormValues) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {FIELDS.map((f) => {
        const id = `${idPrefix}-${f.key}`;
        const error = errors[f.key];
        return (
          <Field key={f.key} label={f.label} htmlFor={id} hint={f.hint} error={error}>
            <Input
              id={id}
              type={f.type ?? "text"}
              inputMode={f.type ? undefined : "decimal"}
              autoComplete="off"
              value={values[f.key]}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(e) => onChange({ ...values, [f.key]: e.target.value })}
            />
          </Field>
        );
      })}
    </div>
  );
}
