export const healthController = {
  get(_req, res) {
    res.json({ ok: true, ts: Date.now() });
  },
};
