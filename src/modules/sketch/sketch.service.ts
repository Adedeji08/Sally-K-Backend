import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../utils/ApiError.js";
import { uploadBuffer } from "../upload/upload.service.js";
import { aiImageProvider } from "./sketch.ai-provider.js";
import { getStylePrompt, sketchConfig } from "./sketch.config.js";
import type { CreateRenderInput, CreateSketchInput, ListSketchesQuery, UpdateSketchInput } from "./sketch.validation.js";

const RENDER_SELECT = {
  id: true,
  style: true,
  description: true,
  status: true,
  resultImageUrl: true,
  errorMessage: true,
  createdAt: true,
  updatedAt: true,
} as const;

const CLIENT_SELECT = { id: true, name: true, phone: true, gender: true } as const;

async function requireSellerId(userId: string) {
  const profile = await prisma.sellerProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) throw ApiError.badRequest("Set up your storefront before using AI Sketch");
  return profile.id;
}

async function findOwnedSketch(sellerId: string, sketchId: string) {
  const sketch = await prisma.sketch.findFirst({
    where: { id: sketchId, sellerId },
    include: { renders: { select: RENDER_SELECT, orderBy: { createdAt: "desc" } }, client: { select: CLIENT_SELECT } },
  });
  if (!sketch) throw ApiError.notFound("Sketch not found");
  return sketch;
}

async function assertOwnedClient(sellerId: string, clientId: string) {
  const client = await prisma.measurementClient.findFirst({ where: { id: clientId, sellerId } });
  if (!client) throw ApiError.badRequest("Client not found");
}

// ---------- sketches ----------

export async function createSketch(userId: string, input: CreateSketchInput) {
  const sellerId = await requireSellerId(userId);
  if (input.clientId) await assertOwnedClient(sellerId, input.clientId);

  return prisma.sketch.create({
    data: {
      sellerId,
      name: input.name,
      imageUrl: input.imageUrl,
      clientId: input.clientId ?? null,
      notes: input.notes || null,
    },
    include: { client: { select: CLIENT_SELECT } },
  });
}

export async function listSketches(userId: string, query: ListSketchesQuery) {
  const sellerId = await requireSellerId(userId);

  const sketches = await prisma.sketch.findMany({
    where: { sellerId, ...(query.search && { name: { contains: query.search, mode: "insensitive" } }) },
    orderBy: { updatedAt: "desc" },
    include: {
      client: { select: CLIENT_SELECT },
      renders: { select: RENDER_SELECT, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  // "brought_to_life" / "sketch_only" are derived from render history, not a
  // stored flag — a sketch with any COMPLETED render (ever, not just its
  // latest attempt) counts as brought to life.
  const withLatestRender = sketches.map(({ renders, ...sketch }) => ({ ...sketch, latestRender: renders[0] ?? null }));

  if (query.filter === "all") return withLatestRender;

  const ids = withLatestRender.map((s) => s.id);
  const completedIds = new Set(
    (
      await prisma.sketchRender.findMany({
        where: { sketchId: { in: ids }, status: "COMPLETED" },
        select: { sketchId: true },
        distinct: ["sketchId"],
      })
    ).map((r) => r.sketchId)
  );

  return withLatestRender.filter((s) =>
    query.filter === "brought_to_life" ? completedIds.has(s.id) : !completedIds.has(s.id)
  );
}

export async function getSketch(userId: string, sketchId: string) {
  const sellerId = await requireSellerId(userId);
  const sketch = await findOwnedSketch(sellerId, sketchId);

  // Lazily refresh any still-processing render against the provider — this
  // is what makes the frontend's 4-second polling of this endpoint work
  // without a separate background worker.
  await Promise.all(sketch.renders.filter((r) => r.status === "PROCESSING").map((r) => refreshRender(r.id)));

  return findOwnedSketch(sellerId, sketchId);
}

export async function updateSketch(userId: string, sketchId: string, input: UpdateSketchInput) {
  const sellerId = await requireSellerId(userId);
  await findOwnedSketch(sellerId, sketchId);
  if (input.clientId) await assertOwnedClient(sellerId, input.clientId);

  return prisma.sketch.update({
    where: { id: sketchId },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.imageUrl !== undefined && { imageUrl: input.imageUrl }),
      ...(input.clientId !== undefined && { clientId: input.clientId }),
      ...(input.notes !== undefined && { notes: input.notes || null }),
    },
    include: { client: { select: CLIENT_SELECT } },
  });
}

export async function deleteSketch(userId: string, sketchId: string) {
  const sellerId = await requireSellerId(userId);
  await findOwnedSketch(sellerId, sketchId);
  await prisma.sketch.delete({ where: { id: sketchId } });
}

// ---------- renders ("bring it to life") ----------

async function assertUnderDailyCap(sellerId: string) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const countToday = await prisma.sketchRender.count({
    where: { sketch: { sellerId }, createdAt: { gte: startOfToday } },
  });

  if (countToday >= sketchConfig.MAX_RENDERS_PER_SELLER_PER_DAY) {
    throw ApiError.badRequest(
      `You've used all ${sketchConfig.MAX_RENDERS_PER_SELLER_PER_DAY} AI renders for today — try again tomorrow`
    );
  }
}

export async function createRender(userId: string, sketchId: string, input: CreateRenderInput) {
  const sellerId = await requireSellerId(userId);
  const sketch = await findOwnedSketch(sellerId, sketchId);
  await assertUnderDailyCap(sellerId);

  const stylePrompt = getStylePrompt(input.style)!;
  const prompt = [stylePrompt, input.description].filter(Boolean).join(". ");

  const render = await prisma.sketchRender.create({
    data: { sketchId, style: input.style, description: input.description || null, status: "PROCESSING" },
    select: RENDER_SELECT,
  });

  try {
    const { providerJobId } = await aiImageProvider.start({ sketchImageUrl: sketch.imageUrl, prompt });
    await prisma.sketchRender.update({ where: { id: render.id }, data: { providerJobId } });
  } catch (err) {
    await prisma.sketchRender.update({
      where: { id: render.id },
      data: { status: "FAILED", errorMessage: err instanceof Error ? err.message : "Failed to start AI generation" },
    });
    return prisma.sketchRender.findUniqueOrThrow({ where: { id: render.id }, select: RENDER_SELECT });
  }

  return prisma.sketchRender.findUniqueOrThrow({ where: { id: render.id }, select: RENDER_SELECT });
}

// Re-runs a failed attempt with the same style/description as a new render
// (and a new row), so the failed attempt stays visible in history.
export async function retryRender(userId: string, sketchId: string, renderId: string) {
  const sellerId = await requireSellerId(userId);
  await findOwnedSketch(sellerId, sketchId);

  const failed = await prisma.sketchRender.findFirst({ where: { id: renderId, sketchId } });
  if (!failed) throw ApiError.notFound("Render not found");
  if (failed.status !== "FAILED") throw ApiError.badRequest("Only a failed render can be retried");

  return createRender(userId, sketchId, { style: failed.style, description: failed.description ?? undefined });
}

async function refreshRender(renderId: string) {
  const render = await prisma.sketchRender.findUnique({ where: { id: renderId } });
  if (!render || render.status !== "PROCESSING" || !render.providerJobId) return;

  const result = await aiImageProvider.checkStatus(render.providerJobId);

  if (result.status === "PROCESSING") return;

  if (result.status === "FAILED") {
    await prisma.sketchRender.update({
      where: { id: renderId },
      data: { status: "FAILED", errorMessage: result.errorMessage ?? "AI image generation failed" },
    });
    return;
  }

  // COMPLETED: re-host the provider's (often temporary) image URL on our own
  // storage so it keeps working long after the provider's link expires.
  const imageRes = await fetch(result.imageUrl!);
  const buffer = Buffer.from(await imageRes.arrayBuffer());
  const { url } = await uploadBuffer(buffer, "sketch-render");

  await prisma.sketchRender.update({ where: { id: renderId }, data: { status: "COMPLETED", resultImageUrl: url } });
}
