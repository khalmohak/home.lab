import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { bookmarksController } from '../controllers/bookmarks.controller.js';

const router = Router();
router.get('/',         asyncHandler(bookmarksController.list));
router.post('/',        asyncHandler(bookmarksController.create));
router.get('/:id',      asyncHandler(bookmarksController.get));
router.patch('/:id',    asyncHandler(bookmarksController.patch));
router.delete('/:id',   asyncHandler(bookmarksController.remove));

export default router;
