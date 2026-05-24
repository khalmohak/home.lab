import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { schedulesController } from '../controllers/schedules.controller.js';

const router = Router();

router.get('/',                  asyncHandler(schedulesController.list));
router.get('/preview',           asyncHandler(schedulesController.preview));
router.post('/preview',          asyncHandler(schedulesController.preview));

// Create a new homelab-managed drop-in.
router.post('/cron',             asyncHandler(schedulesController.create));

// Edit / delete by entry id (URL-encoded "source#lineNo").
router.put('/entries/:id',       asyncHandler(schedulesController.updateEntry));
router.delete('/entries/:id',    asyncHandler(schedulesController.removeEntry));

// Drop an entire homelab-* file in one shot (separate from removing entries).
router.delete('/cron/:name',     asyncHandler(schedulesController.removeOwnedFile));

export default router;
