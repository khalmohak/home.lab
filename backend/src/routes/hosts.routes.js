import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { hostsController } from '../controllers/hosts.controller.js';

const router = Router();

router.get('/',          asyncHandler(hostsController.list));
router.post('/',         asyncHandler(hostsController.create));
router.get('/:id',       asyncHandler(hostsController.get));
router.patch('/:id',     asyncHandler(hostsController.patch));
router.delete('/:id',    asyncHandler(hostsController.remove));

export default router;
