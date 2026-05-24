import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { servicesController } from '../controllers/services.controller.js';

const router = Router();

// Collection
router.get('/',          asyncHandler(servicesController.list));

// Single resource
router.get('/:id',       asyncHandler(servicesController.get));
router.patch('/:id',     asyncHandler(servicesController.patch));

// Sub-resources & action endpoint
router.post('/:id/actions', asyncHandler(servicesController.runAction));
router.get('/:id/config',   asyncHandler(servicesController.getConfig));
router.get('/:id/logs',     servicesController.streamLogs);   // SSE — owns its own response

export default router;
