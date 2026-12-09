import { ProfitSummary } from '@agrihub/contracts';
import { store } from './storage.js';
import { db } from './db.js';
import { MarketService } from './marketService.js';

export class ProfitService {
  public static async calculate(
    farmId: string
  ): Promise<ProfitSummary & { areaAcres: number; activeCategoriesCount: number; cropName: string }> {
    const [expenses, allFarms, activeCycles] = await Promise.all([
      db.getExpenses(farmId),
      db.getFarms(),
      db.getCropCycles(farmId)
    ]);

    const farm = allFarms.find((f) => f.id === farmId) || store.farms.get(farmId);
    const activeCycle = activeCycles.find((c) => c.status === 'ACTIVE') || activeCycles[0];

    let totalExpenses = 0;
    const expensesByCategory: Record<string, number> = {
      SEEDS: 0,
      FERTILIZERS: 0,
      PESTICIDES: 0,
      IRRIGATION_ELECTRICITY: 0,
      LABOR: 0,
      MACHINERY_FUEL: 0,
      TRANSPORT: 0,
      STORAGE: 0,
      OTHER: 0
    };

    const usedCategories = new Set<string>();
    expenses.forEach((e: any) => {
      totalExpenses += Number(e.amount) || 0;
      expensesByCategory[e.category] = (expensesByCategory[e.category] || 0) + (Number(e.amount) || 0);
      if (Number(e.amount) > 0) usedCategories.add(e.category);
    });

    const area = Number(farm?.areaAcres) || 0;
    const estimatedYieldQuintals = area > 0 ? Math.round(area * 11.5) : 0;

    const cropName = activeCycle?.cropName || (farm?.cropAllocations?.[0]?.cropName) || 'Soybean';
    const comparisons = MarketService.getMandiComparison(cropName);
    const bestPrice = comparisons.find((c) => c.isRecommended)?.netRealizedPricePerQuintal || 4980;

    const estimatedRevenue = estimatedYieldQuintals * bestPrice;
    const netProfitProjected = estimatedRevenue - totalExpenses;
    const roiPercentage = totalExpenses > 0 ? Math.round((netProfitProjected / totalExpenses) * 100) : 0;

    return {
      totalExpenses,
      expensesByCategory: expensesByCategory as any,
      estimatedYieldQuintals,
      estimatedRevenue,
      netProfitProjected,
      roiPercentage,
      areaAcres: area,
      activeCategoriesCount: usedCategories.size,
      cropName
    };
  }
}
