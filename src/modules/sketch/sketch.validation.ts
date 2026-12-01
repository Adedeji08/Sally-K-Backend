import { z } from "zod";
import { STYLES, sketchConfig } from "./sketch.config.js";

const styleValues = STYLES.map((s) => s.value) as [string, ...string[]];

export const createSketchSchema = z.object({
  name: z.string({ error: "Give this sketch a name" }).trim().min(1, "Give this sketch a name").max(150),
  imageUrl: z.string({ error: "imageUrl is required" }).trim().url("imageUrl must be a valid URL"),
  clientId: z.string().uuid("Invalid client id").optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const updateSketchSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  imageUrl: z.string().trim().url("imageUrl must be a valid URL").optional(),
  clientId: z.string().uuid("Invalid client id").nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const createRenderSchema = z.object({
  style: z.enum(styleValues, { error: `Style must be one of: ${styleValues.join(", ")}` }),
  description: z.string().trim().max(sketchConfig.DESCRIPTION_MAX_LENGTH).optional(),
});

export const listSketchesQuerySchema = z.object({
  filter: z.enum(["all", "brought_to_life", "sketch_only"]).default("all"),
  search: z.string().trim().optional(),
});

export type CreateSketchInput = z.infer<typeof createSketchSchema>;
export type UpdateSketchInput = z.infer<typeof updateSketchSchema>;
export type CreateRenderInput = z.infer<typeof createRenderSchema>;
export type ListSketchesQuery = z.infer<typeof listSketchesQuerySchema>;
