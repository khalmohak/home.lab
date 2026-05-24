// Docker manager routes — /api/v1/docker/*
import { Router } from 'express';
import { asyncHandler }     from '../lib/asyncHandler.js';
import { dockerController } from '../controllers/docker.controller.js';

const router = Router();

// Page summary tiles
router.get('/summary', asyncHandler(dockerController.summary));

// Containers
router.get('/containers',             asyncHandler(dockerController.listContainers));
router.get('/containers/:id',         asyncHandler(dockerController.getContainer));
router.post('/containers/:id/actions', asyncHandler(dockerController.runContainerAction));

// Images
router.get('/images',                 asyncHandler(dockerController.listImages));
router.get('/images/prune/preview',   asyncHandler(dockerController.previewImagePrune));
router.post('/images/prune',          asyncHandler(dockerController.pruneImages));
router.delete('/images/:id',          asyncHandler(dockerController.removeImage));

// Volumes
router.get('/volumes',                asyncHandler(dockerController.listVolumes));
router.post('/volumes/prune',         asyncHandler(dockerController.pruneVolumes));
router.delete('/volumes/:name',       asyncHandler(dockerController.removeVolume));

// Networks
router.get('/networks',               asyncHandler(dockerController.listNetworks));
router.post('/networks/prune',        asyncHandler(dockerController.pruneNetworks));

// Compose stacks
router.get('/stacks',                 asyncHandler(dockerController.listStacks));
router.get('/stacks/:id',             asyncHandler(dockerController.getStack));
router.get('/stacks/:id/file',        asyncHandler(dockerController.getStackFile));
router.put('/stacks/:id/file',        asyncHandler(dockerController.putStackFile));
router.post('/stacks/:id/validate',   asyncHandler(dockerController.validateStack));
router.post('/stacks/:id/actions',    asyncHandler(dockerController.runStackAction));
router.get('/stacks/:id/actions/stream', dockerController.streamStackAction); // SSE

export default router;
