import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { systemdController } from '../controllers/systemd.controller.js';

const router = Router();

// Collection + per-unit
router.get('/units',                 asyncHandler(systemdController.listUnits));
router.post('/units',                asyncHandler(systemdController.createUnit));
router.post('/preview',              asyncHandler(systemdController.preview));
router.get('/units/:name',           asyncHandler(systemdController.getUnit));
router.post('/units/:name/actions',  asyncHandler(systemdController.unitAction));
router.get('/units/:name/file',      asyncHandler(systemdController.getUnitFile));
router.put('/units/:name/file',      asyncHandler(systemdController.saveUnitFile));
router.delete('/units/:name/file',   asyncHandler(systemdController.deleteUnitFile));

// Timers
router.get('/timers',                asyncHandler(systemdController.listTimers));

// Instance-level
router.post('/daemon-reload',        asyncHandler(systemdController.daemonReload));

export default router;
