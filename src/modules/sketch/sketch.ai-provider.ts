// The one seam between this backend and whichever AI image service actually
// renders a sketch. The rest of the app (service/controller/routes, and the
// entire frontend) only ever talks to the interface below — swapping
// providers later means rewriting this one file, nothing else.

export interface AiRenderStatus {
  status: "PROCESSING" | "COMPLETED" | "FAILED";
  imageUrl?: string;
  errorMessage?: string;
}

export interface AiImageProvider {
  // Kicks off a generation job and returns immediately with a job id to poll —
  // never blocks waiting for the image itself.
  start(params: { sketchImageUrl: string; prompt: string }): Promise<{ providerJobId: string }>;
  checkStatus(providerJobId: string): Promise<AiRenderStatus>;
}

function isConfigured() {
  return Boolean(process.env.REPLICATE_API_TOKEN && process.env.REPLICATE_SKETCH_MODEL_VERSION);
}

// Replicate: a single API token, pay-per-run, and a huge catalog of hosted
// models (including sketch/ControlNet-conditioned image models) — its own
// job lifecycle (starting -> processing -> succeeded/failed) maps directly
// onto ours, so there's no extra state machine to invent here.
//
// SETUP REQUIRED — this does nothing useful until both of these are set:
//   REPLICATE_API_TOKEN            your token from replicate.com/account/api-tokens
//   REPLICATE_SKETCH_MODEL_VERSION the version id of a sketch/image-to-image
//                                  model you've picked on replicate.com/explore
//                                  (search "sketch to image" or "controlnet scribble")
//
// The input field names below (`image`, `prompt`) match most img2img/ControlNet
// models on Replicate, but confirm against your chosen model's own "API" tab —
// some use different field names (e.g. `control_image`), in which case edit
// the `input` object below to match.
class ReplicateProvider implements AiImageProvider {
  private readonly baseUrl = "https://api.replicate.com/v1";

  async start(params: { sketchImageUrl: string; prompt: string }): Promise<{ providerJobId: string }> {
    if (!isConfigured()) {
      throw new Error(
        "AI image generation isn't configured yet — set REPLICATE_API_TOKEN and REPLICATE_SKETCH_MODEL_VERSION"
      );
    }

    const res = await fetch(`${this.baseUrl}/predictions`, {
      method: "POST",
      headers: {
        Authorization: `Token ${process.env.REPLICATE_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        version: process.env.REPLICATE_SKETCH_MODEL_VERSION,
        input: { image: params.sketchImageUrl, prompt: params.prompt },
      }),
    });

    const body = (await res.json()) as { id?: string; detail?: string };

    if (!res.ok || !body.id) {
      throw new Error(body.detail || "Failed to start AI image generation");
    }

    return { providerJobId: body.id };
  }

  async checkStatus(providerJobId: string): Promise<AiRenderStatus> {
    const res = await fetch(`${this.baseUrl}/predictions/${providerJobId}`, {
      headers: { Authorization: `Token ${process.env.REPLICATE_API_TOKEN}` },
    });

    const body = (await res.json()) as {
      status?: string;
      output?: string | string[];
      error?: string | null;
      detail?: string;
    };

    if (!res.ok) {
      return { status: "FAILED", errorMessage: body.detail || "Could not check render status" };
    }

    if (body.status === "succeeded") {
      const imageUrl = Array.isArray(body.output) ? body.output[body.output.length - 1] : body.output;
      if (!imageUrl) return { status: "FAILED", errorMessage: "AI provider returned no image" };
      return { status: "COMPLETED", imageUrl };
    }

    if (body.status === "failed" || body.status === "canceled") {
      return { status: "FAILED", errorMessage: body.error || "AI image generation failed" };
    }

    // "starting" | "processing"
    return { status: "PROCESSING" };
  }
}

export const aiImageProvider: AiImageProvider = new ReplicateProvider();
