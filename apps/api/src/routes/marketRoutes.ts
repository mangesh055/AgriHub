import { Router, Request, Response } from 'express';
import { MarketService } from '../services/marketService.js';

export const marketRouter = Router();

marketRouter.get('/crops', (_req: Request, res: Response) => {
  return res.json(MarketService.getSupportedCrops());
});

marketRouter.get('/prices', (req: Request, res: Response) => {
  const crop = (req.query.crop as string) || 'Soybean';
  const prices = MarketService.getMandiPrices(crop);
  return res.json(prices);
});

marketRouter.get('/comparison', (req: Request, res: Response) => {
  const crop = (req.query.crop as string) || 'Soybean';
  const quantity = Number(req.query.quantity || 45);
  const lat = req.query.lat ? Number(req.query.lat) : undefined;
  const lng = req.query.lng ? Number(req.query.lng) : undefined;
  const comparisons = MarketService.getMandiComparison(crop, quantity, lat, lng);
  return res.json(comparisons);
});

marketRouter.get('/decision-support', (req: Request, res: Response) => {
  const crop = (req.query.crop as string) || 'Soybean';
  const lat = req.query.lat ? Number(req.query.lat) : undefined;
  const lng = req.query.lng ? Number(req.query.lng) : undefined;
  const support = MarketService.getDecisionSupport(crop, lat, lng);
  return res.json(support);
});
