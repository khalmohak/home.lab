import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { secretsController } from '../controllers/secrets.controller.js';

const router = Router();
router.get('/',         asyncHandler(secretsController.list));
router.post('/',        asyncHandler(secretsController.create));
router.get('/:id',      asyncHandler(secretsController.get));
router.patch('/:id',    asyncHandler(secretsController.patch));
router.delete('/:id',   asyncHandler(secretsController.remove));

export default router;
