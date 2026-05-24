import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { postgresController } from '../controllers/postgres.controller.js';

const router = Router();

// ── overview ─────────────────────────────────────────────────────────────
router.get('/status',  asyncHandler(postgresController.status));
router.get('/wal',     asyncHandler(postgresController.walInfo));

// ── settings ─────────────────────────────────────────────────────────────
router.get('/settings',  asyncHandler(postgresController.listSettings));
// pg_reload_conf etc. — instance-level actions.
router.post('/actions',  asyncHandler(postgresController.runAction));

// ── databases ────────────────────────────────────────────────────────────
router.get('/databases',                       asyncHandler(postgresController.listDatabases));
router.post('/databases',                      asyncHandler(postgresController.createDatabase));
router.patch('/databases/:name',               asyncHandler(postgresController.renameDatabase));
router.delete('/databases/:name',              asyncHandler(postgresController.dropDatabase));
router.post('/databases/:name/actions',        asyncHandler(postgresController.runDatabaseAction));
router.get('/databases/:name/tables',          asyncHandler(postgresController.listTables));
router.get('/databases/:name/tables/:schema/:table',
                                               asyncHandler(postgresController.describeTable));

// ── roles ────────────────────────────────────────────────────────────────
router.get('/roles',              asyncHandler(postgresController.listRoles));
router.post('/roles',             asyncHandler(postgresController.createRole));
router.patch('/roles/:name',      asyncHandler(postgresController.updateRole));
router.delete('/roles/:name',     asyncHandler(postgresController.dropRole));

// ── activity ─────────────────────────────────────────────────────────────
router.get('/activity',                  asyncHandler(postgresController.listActivity));
router.post('/activity/:pid/actions',    asyncHandler(postgresController.activityAction));

// ── query runner ─────────────────────────────────────────────────────────
router.post('/query',    asyncHandler(postgresController.runQuery));
router.post('/explain',  asyncHandler(postgresController.explainQuery));

// ── snippets ─────────────────────────────────────────────────────────────
router.get('/snippets',         asyncHandler(postgresController.listSnippets));
router.post('/snippets',        asyncHandler(postgresController.createSnippet));
router.patch('/snippets/:id',   asyncHandler(postgresController.updateSnippet));
router.delete('/snippets/:id',  asyncHandler(postgresController.removeSnippet));

// ── backups ──────────────────────────────────────────────────────────────
router.get('/backups',                 asyncHandler(postgresController.listBackups));
router.post('/backups',                asyncHandler(postgresController.createBackup));
router.delete('/backups/:name',        asyncHandler(postgresController.removeBackup));

export default router;
