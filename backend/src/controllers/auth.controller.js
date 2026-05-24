import { authService } from '../services/auth.service.js';
import { HttpError } from '../lib/errors.js';

export const authController = {
  status(_req, res) {
    res.json(authService.status());
  },

  login(req, res) {
    const { username, password } = req.body || {};
    if (!username || !password) throw HttpError.badRequest('username + password required');
    res.json(authService.login(username, password));
  },

  logout(req, res) {
    const header = req.headers.authorization || '';
    const m = /^Bearer\s+(.+)$/i.exec(header);
    authService.logout(m?.[1]);
    res.status(204).end();
  },
};
