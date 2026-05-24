import { speedtestService } from '../services/speedtest.service.js';

export const speedtestController = {
  async latest(_req, res) {
    res.json(await speedtestService.latest());
  },
  async timeseries(req, res) {
    res.json(await speedtestService.timeseries({ window: req.query.window }));
  },
  async summary(req, res) {
    res.json(await speedtestService.summary({ window: req.query.window }));
  },
  async recent(req, res) {
    res.json(await speedtestService.recent({
      limit:  Number(req.query.limit) || 50,
      window: req.query.window,
    }));
  },
};
