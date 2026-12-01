import type { Request, Response } from "express";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import * as service from "./sketch.service.js";
import { getPublicConfig } from "./sketch.config.js";
import { listSketchesQuerySchema } from "./sketch.validation.js";
import type { CreateRenderInput, CreateSketchInput, UpdateSketchInput } from "./sketch.validation.js";

const uid = (req: Request) => req.user!.sub;
const id = (req: Request) => req.params.id as string;

export const configHandler = asyncHandler(async (_req: Request, res: Response) => {
  sendSuccess(res, { message: "Sketch config fetched successfully", data: getPublicConfig() });
});

// Query parsed here: Express 5 makes req.query read-only.
export const listSketchesHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.listSketches(uid(req), listSketchesQuerySchema.parse(req.query));
  sendSuccess(res, { message: "Sketches fetched successfully", data });
});

export const createSketchHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.createSketch(uid(req), req.body as CreateSketchInput);
  sendSuccess(res, { statusCode: 201, message: "Sketch saved successfully", data });
});

export const getSketchHandler = asyncHandler(async (req: Request, res: Response) => {
  sendSuccess(res, { message: "Sketch fetched successfully", data: await service.getSketch(uid(req), id(req)) });
});

export const updateSketchHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.updateSketch(uid(req), id(req), req.body as UpdateSketchInput);
  sendSuccess(res, { message: "Sketch updated successfully", data });
});

export const deleteSketchHandler = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteSketch(uid(req), id(req));
  sendSuccess(res, { message: "Sketch deleted successfully" });
});

export const createRenderHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.createRender(uid(req), id(req), req.body as CreateRenderInput);
  sendSuccess(res, { statusCode: 201, message: "Bringing your sketch to life", data });
});

export const retryRenderHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.retryRender(uid(req), id(req), req.params.renderId as string);
  sendSuccess(res, { statusCode: 201, message: "Retrying", data });
});
