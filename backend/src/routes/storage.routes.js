import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { storageController } from '../controllers/storage.controller.js';

const router = Router();

router.get('/volumes',                  asyncHandler(storageController.listVolumes));
router.post('/volumes/prune',           asyncHandler(storageController.pruneVolumes));
router.get('/volumes/:name',            asyncHandler(storageController.inspectVolume));
router.delete('/volumes/:name',         asyncHandler(storageController.removeVolume));

export default router;
