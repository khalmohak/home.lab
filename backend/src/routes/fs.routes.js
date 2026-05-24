import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { fsController } from '../controllers/fs.controller.js';

const router = Router();

// Resource-oriented filesystem API.
router.get('/roots',     asyncHandler(fsController.listRoots));    // GET /fs/roots
router.get('/entries',   asyncHandler(fsController.listEntries));  // GET /fs/entries?root&path
router.get('/file',      asyncHandler(fsController.readFile));     // GET /fs/file?root&path
router.get('/download',  asyncHandler(fsController.download));     // GET /fs/download?root&path → raw bytes
router.put('/file',      asyncHandler(fsController.writeFile));    // PUT /fs/file  body:{root,path,content}
router.post('/mkdir',    asyncHandler(fsController.mkdir));        // POST /fs/mkdir  body:{root,path}
router.post('/rename',   asyncHandler(fsController.rename));       // POST /fs/rename body:{root,from,to}
router.delete('/file',   asyncHandler(fsController.remove));       // DELETE /fs/file?root&path[&recursive=1]
router.post('/upload',   asyncHandler(fsController.upload));       // POST /fs/upload?root&path&name  body=raw bytes

export default router;
