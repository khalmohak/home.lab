import { postgresService } from '../services/postgres.service.js';
import { pgBackupService } from '../services/pg-backup.service.js';
import { HttpError }       from '../lib/errors.js';

export const postgresController = {
  // ─── status ─────────────────────────────────────────────────────────────
  async status(_req, res) { res.json(await postgresService.status()); },

  // ─── databases ──────────────────────────────────────────────────────────
  async listDatabases(_req, res) { res.json(await postgresService.listDatabases()); },

  async createDatabase(req, res) {
    const { name, owner } = req.body || {};
    if (!name) throw HttpError.badRequest('name required');
    res.status(201).json(await postgresService.createDatabase({ name, owner }));
  },

  async renameDatabase(req, res) {
    const { newName } = req.body || {};
    if (!newName) throw HttpError.badRequest('newName required');
    res.json(await postgresService.renameDatabase(req.params.name, newName));
  },

  async dropDatabase(req, res) {
    res.json(await postgresService.dropDatabase(req.params.name));
  },

  async runDatabaseAction(req, res) {
    const action = String(req.body?.action || '').trim();
    if (!action) throw HttpError.badRequest('action required');
    res.json(await postgresService.runDatabaseAction(req.params.name, action));
  },

  // ─── tables ─────────────────────────────────────────────────────────────
  async listTables(req, res) {
    res.json(await postgresService.listTables(req.params.name));
  },

  async describeTable(req, res) {
    res.json(await postgresService.describeTable(
      req.params.name,
      req.params.schema,
      req.params.table,
    ));
  },

  // ─── roles ──────────────────────────────────────────────────────────────
  async listRoles(_req, res) { res.json(await postgresService.listRoles()); },

  async createRole(req, res) {
    const { name, password, attributes } = req.body || {};
    if (!name) throw HttpError.badRequest('name required');
    res.status(201).json(await postgresService.createRole({ name, password, attributes }));
  },

  async updateRole(req, res) {
    res.json(await postgresService.updateRole(req.params.name, req.body || {}));
  },

  async dropRole(req, res) {
    res.json(await postgresService.dropRole(req.params.name));
  },

  // ─── activity ───────────────────────────────────────────────────────────
  async listActivity(_req, res) { res.json(await postgresService.listActivity()); },

  async activityAction(req, res) {
    const action = String(req.body?.action || '').trim();
    res.json(await postgresService.activityAction(Number(req.params.pid), action));
  },

  // ─── settings / wal ─────────────────────────────────────────────────────
  async listSettings(req, res) {
    res.json(await postgresService.listSettings({ filter: String(req.query.filter || '') }));
  },

  async runAction(req, res) {
    const action = String(req.body?.action || '').trim();
    if (action === 'reload') res.json(await postgresService.reloadConfig());
    else throw HttpError.badRequest(`unsupported action: ${action}`);
  },

  async walInfo(_req, res) { res.json(await postgresService.walInfo()); },

  // ─── queries ────────────────────────────────────────────────────────────
  async runQuery(req, res) {
    const { db, sql } = req.body || {};
    res.json(await postgresService.runQuery({ db, sql }));
  },

  async explainQuery(req, res) {
    const { db, sql, analyze } = req.body || {};
    res.json(await postgresService.explainQuery({ db, sql, analyze: !!analyze }));
  },

  // ─── snippets ───────────────────────────────────────────────────────────
  listSnippets(_req, res)  { res.json(postgresService.snippets.list()); },
  createSnippet(req, res)  { res.status(201).json(postgresService.snippets.create(req.body || {})); },
  updateSnippet(req, res)  { res.json(postgresService.snippets.update(Number(req.params.id), req.body || {})); },
  removeSnippet(req, res)  { postgresService.snippets.remove(Number(req.params.id)); res.status(204).end(); },

  // ─── backups ────────────────────────────────────────────────────────────
  async listBackups(_req, res) { res.json(await pgBackupService.listBackups()); },

  async createBackup(req, res) {
    const { db, format } = req.body || {};
    res.status(201).json(await pgBackupService.dumpNow({ db, format }));
  },

  async removeBackup(req, res) {
    res.json(await pgBackupService.deleteBackup(req.params.name));
  },
};
