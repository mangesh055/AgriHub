import { Router, Request, Response } from 'express';
import { MarketService } from '../services/marketService.js';

export const marketRouter = Router();

marketRouter.get('/crops', (_req: Request, res: Response) => {
  return res.json(MarketService.getSupportedCrops());
});

marketRouter.get('/prices', async (req: Request, res: Response) => {
  const crop = (req.query.crop as string) || 'Soybean';
  const state = (req.query.state as string) || 'Maharashtra';
  const { records } = await MarketService.fetchAgmarknetPrices(crop, state);
  return res.json(records);
});

marketRouter.get('/comparison', async (req: Request, res: Response) => {
  const crop = (req.query.crop as string) || 'Soybean';
  const quantity = Number(req.query.quantity || 45);
  const lat = req.query.lat ? Number(req.query.lat) : undefined;
  const lng = req.query.lng ? Number(req.query.lng) : undefined;
  const state = (req.query.state as string) || 'Maharashtra';
  const { comparisons } = await MarketService.getMandiComparisonLive(crop, quantity, lat, lng, state);
  return res.json(comparisons);
});

marketRouter.get('/decision-support', async (req: Request, res: Response) => {
  const crop = (req.query.crop as string) || 'Soybean';
  const lat = req.query.lat ? Number(req.query.lat) : undefined;
  const lng = req.query.lng ? Number(req.query.lng) : undefined;
  const state = (req.query.state as string) || 'Maharashtra';
  const support = await MarketService.getDecisionSupportLive(crop, lat, lng, state);
  return res.json(support);
});
