import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { speedtestController } from '../controllers/speedtest.controller.js';

const router = Router();
router.get('/latest',     asyncHandler(speedtestController.latest));
router.get('/timeseries', asyncHandler(speedtestController.timeseries));
router.get('/summary',    asyncHandler(speedtestController.summary));
router.get('/recent',     asyncHandler(speedtestController.recent));
export default router;
