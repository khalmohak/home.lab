import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { authController } from '../controllers/auth.controller.js';

const router = Router();

router.get('/status', asyncHandler(authController.status));
router.post('/login', asyncHandler(authController.login));
router.post('/logout', asyncHandler(authController.logout));

export default router;
