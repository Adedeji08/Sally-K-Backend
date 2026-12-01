import { Router } from "express";
import { Role } from "../../../generated/prisma/enums.js";
import { validate } from "../../middleware/validate.js";
import { authenticate, authorize } from "../../middleware/auth.js";
import { createRenderSchema, createSketchSchema, updateSketchSchema } from "./sketch.validation.js";
import * as h from "./sketch.controller.js";

const router = Router();

router.use(authenticate, authorize(Role.SELLER));

router.get("/config", h.configHandler);

router.get("/", h.listSketchesHandler);
router.post("/", validate(createSketchSchema), h.createSketchHandler);
router.get("/:id", h.getSketchHandler);
router.patch("/:id", validate(updateSketchSchema), h.updateSketchHandler);
router.delete("/:id", h.deleteSketchHandler);

router.post("/:id/renders", validate(createRenderSchema), h.createRenderHandler);
router.post("/:id/renders/:renderId/retry", h.retryRenderHandler);

export default router;
