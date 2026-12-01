// Everything tunable about AI Sketch in one place, env-overridable — same
// philosophy as loyalty.config.ts: no redeploy needed to retune or pause it.

function numberFromEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const STYLES = [
  { value: "ON_MODEL", label: "On a model", promptFragment: "a professional fashion photograph of a model wearing this exact outfit, studio lighting, full body" },
  { value: "FLAT_LAY", label: "Flat lay", promptFragment: "a clean flat-lay product photograph of this exact garment laid flat on a plain neutral background, as sold by a fashion retailer" },
  { value: "GHOST_MANNEQUIN", label: "Ghost mannequin", promptFragment: "an invisible/ghost mannequin product photograph of this exact garment, showing its 3D shape with no visible model, studio lighting, plain background" },
] as const;

export type SketchStyle = (typeof STYLES)[number]["value"];

export function getStylePrompt(style: string): string | undefined {
  return STYLES.find((s) => s.value === style)?.promptFragment;
}

// Body outline images to trace over, shown faintly under the canvas and never
// saved into the sketch itself. No real assets exist yet, so this starts
// empty — the frontend hides the guide picker entirely when the list is
// empty, rather than the backend forcing a hardcoded guide on everyone.
// Once assets are uploaded (e.g. via POST /uploads/brand-logo-style purpose,
// or a one-off Cloudinary upload), set these two env vars to their URLs.
export function getFigureGuides() {
  const guides: { gender: "MALE" | "FEMALE"; imageUrl: string }[] = [];
  if (process.env.FIGURE_GUIDE_FEMALE_URL) guides.push({ gender: "FEMALE", imageUrl: process.env.FIGURE_GUIDE_FEMALE_URL });
  if (process.env.FIGURE_GUIDE_MALE_URL) guides.push({ gender: "MALE", imageUrl: process.env.FIGURE_GUIDE_MALE_URL });
  return guides;
}

export const sketchConfig = {
  // Each AI render costs real money. With no revenue yet, cap it hard per
  // seller per day rather than trusting usage to stay low on its own.
  MAX_RENDERS_PER_SELLER_PER_DAY: numberFromEnv("SKETCH_MAX_RENDERS_PER_DAY", 10),
  DESCRIPTION_MAX_LENGTH: numberFromEnv("SKETCH_DESCRIPTION_MAX_LENGTH", 300),
};

export function getPublicConfig() {
  return {
    styles: STYLES.map(({ value, label }) => ({ value, label })),
    figureGuides: getFigureGuides(),
    descriptionMaxLength: sketchConfig.DESCRIPTION_MAX_LENGTH,
    dailyRenderLimit: sketchConfig.MAX_RENDERS_PER_SELLER_PER_DAY,
  };
}
