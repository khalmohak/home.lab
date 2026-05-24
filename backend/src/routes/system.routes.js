import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { systemController } from '../controllers/system.controller.js';

const router = Router();

router.get('/',          asyncHandler(systemController.get));
router.get('/disk',      asyncHandler(systemController.diskDetail));

export default router;
