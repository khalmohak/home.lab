import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { updatesController } from '../controllers/updates.controller.js';

const router = Router();

router.get('/',                        asyncHandler(updatesController.overview));
router.post('/containers/:name/pull',  asyncHandler(updatesController.pullImage));
router.post('/containers/:name/restart', asyncHandler(updatesController.restart));

export default router;
