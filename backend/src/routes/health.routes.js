import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { healthController } from '../controllers/health.controller.js';

const router = Router();

router.get('/', asyncHandler(healthController.get));

export default router;
