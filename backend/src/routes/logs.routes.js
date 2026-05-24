import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { logsController } from '../controllers/logs.controller.js';

const router = Router();

router.get('/sources',     asyncHandler(logsController.sources));
router.get('/stream',      logsController.stream);   // SSE — controller owns response
router.get('/views',       asyncHandler(logsController.listViews));
router.post('/views',      asyncHandler(logsController.createView));
router.patch('/views/:id', asyncHandler(logsController.updateView));
router.delete('/views/:id', asyncHandler(logsController.deleteView));

export default router;
