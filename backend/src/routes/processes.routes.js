import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { processesController } from '../controllers/processes.controller.js';

const router = Router();

router.get('/',                       asyncHandler(processesController.list));
router.get('/:pid',                   asyncHandler(processesController.get));
router.get('/:pid/files',             asyncHandler(processesController.openFiles));
router.get('/:pid/connections',       asyncHandler(processesController.connections));
router.post('/:pid/signal',           asyncHandler(processesController.signal));

export default router;
