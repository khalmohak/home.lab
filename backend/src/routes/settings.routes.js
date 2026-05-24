import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { settingsController } from '../controllers/settings.controller.js';

const router = Router();

router.get('/',         asyncHandler(settingsController.list));
router.get('/:key',     asyncHandler(settingsController.get));
router.put('/:key',     asyncHandler(settingsController.upsert));
router.delete('/:key',  asyncHandler(settingsController.remove));

export default router;
