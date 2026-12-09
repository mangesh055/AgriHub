import {
  MandiPriceRecord,
  MandiComparison,
  MarketDecisionSupport
} from '@agrihub/contracts';
import { store } from './storage.js';

interface CropMarketProfile {
  baseModalPrice: number;
  spread: number;
  forecastDelta: number;
  trend: 'RISING' | 'STABLE' | 'FALLING';
  holdingCostPerWeek: number;
  reasonHint: string;
}

const CROP_MARKET_PROFILES: Record<string, CropMarketProfile> = {
  Soybean: {
    baseModalPrice: 4850,
    spread: 220,
    forecastDelta: 280,
    trend: 'RISING',
    holdingCostPerWeek: 45,
    reasonHint: 'oilseed crushing mill demand and lower seasonal arrivals'
  },
  Cotton: {
    baseModalPrice: 7350,
    spread: 310,
    forecastDelta: 240,
    trend: 'RISING',
    holdingCostPerWeek: 65,
    reasonHint: 'textile spinning mill procurement and export parity'
  },
  Sugarcane: {
    baseModalPrice: 3400,
    spread: 120,
    forecastDelta: 40,
    trend: 'STABLE',
    holdingCostPerWeek: 90,
    reasonHint: 'FRP-linked sugar mill crushing rates (per tonne equivalent)'
  },
  Wheat: {
    baseModalPrice: 2620,
    spread: 140,
    forecastDelta: 175,
    trend: 'RISING',
    holdingCostPerWeek: 35,
    reasonHint: 'steady flour mill demand above MSP'
  },
  Maize: {
    baseModalPrice: 2280,
    spread: 150,
    forecastDelta: 190,
    trend: 'RISING',
    holdingCostPerWeek: 35,
    reasonHint: 'poultry feed and ethanol distillery procurement'
  },
  Rice: {
    baseModalPrice: 3250,
    spread: 240,
    forecastDelta: 110,
    trend: 'STABLE',
    holdingCostPerWeek: 40,
    reasonHint: 'steady wholesale rice mill off-take'
  },
  Onion: {
    baseModalPrice: 2150,
    spread: 380,
    forecastDelta: 340,
    trend: 'RISING',
    holdingCostPerWeek: 85,
    reasonHint: 'tighter stored-rabi supply across Lasalgaon and Pune'
  },
  Tomato: {
    baseModalPrice: 1850,
    spread: 420,
    forecastDelta: -180,
    trend: 'FALLING',
    holdingCostPerWeek: 150,
    reasonHint: 'higher perishable arrivals and short shelf-life risk'
  },
  Potato: {
    baseModalPrice: 1720,
    spread: 210,
    forecastDelta: 120,
    trend: 'STABLE',
    holdingCostPerWeek: 70,
    reasonHint: 'cold-storage release balancing local demand'
  },
  Chickpea: {
    baseModalPrice: 6150,
    spread: 260,
    forecastDelta: 290,
    trend: 'RISING',
    holdingCostPerWeek: 50,
    reasonHint: 'dal mill restocking and festive pulse demand'
  },
  Bajra: {
    baseModalPrice: 2540,
    spread: 130,
    forecastDelta: 80,
    trend: 'STABLE',
    holdingCostPerWeek: 30,
    reasonHint: 'steady regional millet demand'
  },
  Sorghum: {
    baseModalPrice: 3180,
    spread: 180,
    forecastDelta: 140,
    trend: 'RISING',
    holdingCostPerWeek: 35,
    reasonHint: 'strong jowar food-grade arrivals in Solapur/Baramati belt'
  },
  Pomegranate: {
    baseModalPrice: 9600,
    spread: 950,
    forecastDelta: -250,
    trend: 'FALLING',
    holdingCostPerWeek: 220,
    reasonHint: 'peak harvest quality window—avoid post-harvest grade loss'
  },
  Grape: {
    baseModalPrice: 6800,
    spread: 650,
    forecastDelta: -150,
    trend: 'FALLING',
    holdingCostPerWeek: 210,
    reasonHint: 'perishable table-grape cold chain sensitivity'
  }
};

const REGIONAL_MANDIS = [
  { id: 'mandi-pune', name: 'Pune APMC (Gultekdi)', lat: 18.4875, lng: 73.8712, priceFactor: 1.0, district: 'Pune' },
  { id: 'mandi-baramati', name: 'Baramati APMC', lat: 18.1514, lng: 74.5764, priceFactor: 1.045, district: 'Pune' },
  { id: 'mandi-shirur', name: 'Shirur APMC', lat: 18.8266, lng: 74.3746, priceFactor: 0.985, district: 'Pune' },
  { id: 'mandi-indapur', name: 'Indapur APMC', lat: 18.1135, lng: 75.0289, priceFactor: 1.02, district: 'Pune' }
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.max(5, Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))));
}

const AGMARKNET_RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';

const AGMARKNET_COMMODITY_MAP: Record<string, string> = {
  Soybean: 'Soyabean',
  Cotton: 'Cotton',
  Sugarcane: 'Sugarcane',
  Wheat: 'Wheat',
  Maize: 'Maize',
  Rice: 'Rice',
  Onion: 'Onion',
  Tomato: 'Tomato',
  Potato: 'Potato',
  Chickpea: 'Bengal Gram(Gram)(Whole)',
  Bajra: 'Bajra(Pearl Millet/Cumbu)',
  Sorghum: 'Jowar(Sorghum)',
  Pomegranate: 'Pomegranate',
  Grape: 'Grapes'
};

// 15-minute cache for live Agmarknet responses
const _LIVE_PRICE_CACHE = new Map<string, { expiresAt: number; records: MandiPriceRecord[] }>();

export class MarketService {
  public static getSupportedCrops(): string[] {
    return Object.keys(CROP_MARKET_PROFILES);
  }

  public static async fetchAgmarknetPrices(
    cropName: string = 'Soybean',
    state: string = 'Maharashtra'
  ): Promise<{ records: MandiPriceRecord[]; isLive: boolean }> {
    const normalized =
      Object.keys(CROP_MARKET_PROFILES).find(
        (k) => k.toLowerCase() === cropName.trim().toLowerCase()
      ) || 'Soybean';

    const apiKey = process.env.DATA_GOV_IN_API_KEY;
    if (!apiKey) {
      return { records: this.getMandiPrices(normalized), isLive: false };
    }

    const cacheKey = `${normalized}:${state}`.toLowerCase();
    const cached = _LIVE_PRICE_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { records: cached.records, isLive: true };
    }

    const commodity = AGMARKNET_COMMODITY_MAP[normalized] || normalized;
    try {
      const params = new URLSearchParams({
        'api-key': apiKey,
        format: 'json',
        limit: '10',
        'filters[commodity]': commodity
      });
      if (state) params.set('filters[state]', state);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const url = `https://api.data.gov.in/resource/${AGMARKNET_RESOURCE_ID}?${params.toString()}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const json: any = await res.json();
        const rows: any[] = Array.isArray(json?.records) ? json.records : [];
        const validRows = rows.filter((r) => Number(r.modal_price) > 0);
        if (validRows.length > 0) {
          const mapped: MandiPriceRecord[] = validRows.slice(0, 6).map((r, idx) => ({
            id: `agmarknet-${normalized.toLowerCase()}-${idx}`,
            mandiName: `${r.market || r.district || 'APMC'} APMC`,
            district: r.district || '',
            state: r.state || state,
            cropName: normalized,
            minPrice: Number(r.min_price) || Number(r.modal_price),
            modalPrice: Number(r.modal_price),
            maxPrice: Number(r.max_price) || Number(r.modal_price),
            unit: 'Quintal',
            priceDate: r.arrival_date || new Date().toISOString().split('T')[0]
          }));
          _LIVE_PRICE_CACHE.set(cacheKey, {
            expiresAt: Date.now() + 15 * 60 * 1000,
            records: mapped
          });
          return { records: mapped, isLive: true };
        }
      }
    } catch (err: any) {
      console.warn(`[MarketService] Agmarknet fetch failed for ${normalized}:`, err?.message || err);
    }

    return { records: this.getMandiPrices(normalized), isLive: false };
  }

  public static async getMandiComparisonLive(
    cropName: string = 'Soybean',
    _quantityQuintals: number = 45,
    farmLat: number = 18.4875,
    farmLng: number = 74.1332,
    state: string = 'Maharashtra'
  ): Promise<{ comparisons: MandiComparison[]; isLive: boolean }> {
    const FREIGHT_PER_KM_PER_Q = 3.2;
    const { records, isLive } = await this.fetchAgmarknetPrices(cropName, state);

    const comparisons: MandiComparison[] = records.map((m) => {
      const reg = REGIONAL_MANDIS.find((r) =>
        m.mandiName.toLowerCase().includes(r.name.split(' ')[0].toLowerCase())
      );
      const dist = reg ? haversineKm(farmLat, farmLng, reg.lat, reg.lng) : 45;
      const transportCost = Math.round(dist * FREIGHT_PER_KM_PER_Q);
      const netRealized = m.modalPrice - transportCost;
      return {
        mandiId: m.id,
        mandiName: m.mandiName,
        distanceKm: dist,
        modalPrice: m.modalPrice,
        transportCostPerQuintal: transportCost,
        netRealizedPricePerQuintal: netRealized,
        isRecommended: false
      };
    });

    let maxNet = -1;
    let bestIdx = 0;
    comparisons.forEach((c, idx) => {
      if (c.netRealizedPricePerQuintal > maxNet) {
        maxNet = c.netRealizedPricePerQuintal;
        bestIdx = idx;
      }
    });
    if (comparisons.length > 0) {
      comparisons[bestIdx].isRecommended = true;
    }

    return { comparisons, isLive };
  }

  public static async getDecisionSupportLive(
    cropName: string = 'Soybean',
    farmLat: number = 18.4875,
    farmLng: number = 74.1332,
    state: string = 'Maharashtra'
  ): Promise<MarketDecisionSupport & { dataSource: string; isLive: boolean }> {
    const normalized =
      Object.keys(CROP_MARKET_PROFILES).find(
        (k) => k.toLowerCase() === cropName.trim().toLowerCase()
      ) || cropName;

    const profile = CROP_MARKET_PROFILES[normalized] || CROP_MARKET_PROFILES.Soybean;
    const { comparisons, isLive } = await this.getMandiComparisonLive(
      normalized,
      45,
      farmLat,
      farmLng,
      state
    );
    const bestMandi = comparisons.find((c) => c.isRecommended) || comparisons[0];
    const currentPrice = bestMandi?.modalPrice || profile.baseModalPrice;
    const forecastPrice7Days = currentPrice + profile.forecastDelta;
    const holdingCostPerWeek = profile.holdingCostPerWeek;
    const netGain = forecastPrice7Days - currentPrice - holdingCostPerWeek;

    const action = netGain > 80 ? 'HOLD_FOR_TARGET' : 'SELL_NOW';
    const rationale =
      action === 'HOLD_FOR_TARGET'
        ? `For ${normalized}, ${profile.reasonHint} are projected to lift prices from ₹${currentPrice}/Q to ₹${forecastPrice7Days}/Q over 7 days. Net gain after holding cost (₹${holdingCostPerWeek}/Q) is +₹${netGain}/Q. Recommendation: Hold stock for 7–10 days.`
        : `For ${normalized}, ${profile.reasonHint}. Holding costs (₹${holdingCostPerWeek}/Q/wk) or perishable grade loss outweigh 7-day upside. Recommendation: Sell now at ${bestMandi?.mandiName || 'nearest APMC'} (Net ₹${bestMandi?.netRealizedPricePerQuintal ?? currentPrice}/Q).`;

    return {
      cropName: normalized,
      currentModalPrice: currentPrice,
      forecastPrice7Days,
      priceTrend: profile.trend,
      action,
      rationale,
      holdingCostPerQuintalPerWeek: holdingCostPerWeek,
      netHoldingGainProjected: netGain,
      nearbyMandis: comparisons,
      isLive,
      dataSource: isLive
        ? 'Agmarknet Live (data.gov.in)'
        : 'AgriHub Regional Baseline (set DATA_GOV_IN_API_KEY for live Agmarknet)'
    };
  }

  public static getMandiPrices(cropName: string = 'Soybean'): MandiPriceRecord[] {
    const normalized =
      Object.keys(CROP_MARKET_PROFILES).find(
        (k) => k.toLowerCase() === cropName.trim().toLowerCase()
      ) || 'Soybean';

    // Use seeded records if present for Soybean, otherwise generate dynamic regional APMC quotes
    const seeded = store.mandis.filter(
      (m) => m.cropName.toLowerCase() === normalized.toLowerCase()
    );
    if (seeded.length > 0) return seeded;

    const profile = CROP_MARKET_PROFILES[normalized];
    const today = new Date().toISOString().split('T')[0];

    return REGIONAL_MANDIS.map((m) => {
      const modalPrice = Math.round((profile.baseModalPrice * m.priceFactor) / 10) * 10;
      return {
        id: `${m.id}-${normalized.toLowerCase()}`,
        mandiName: m.name,
        district: m.district,
        state: 'Maharashtra',
        cropName: normalized,
        minPrice: modalPrice - profile.spread,
        modalPrice,
        maxPrice: modalPrice + profile.spread,
        unit: 'Quintal',
        priceDate: today
      };
    });
  }

  public static getMandiComparison(
    cropName: string = 'Soybean',
    _quantityQuintals: number = 45,
    farmLat: number = 18.4875,
    farmLng: number = 74.1332
  ): MandiComparison[] {
    const FREIGHT_PER_KM_PER_Q = 3.2;
    const prices = this.getMandiPrices(cropName);

    const comparisons: MandiComparison[] = prices.map((m) => {
      const reg = REGIONAL_MANDIS.find((r) => r.name === m.mandiName);
      const dist = reg ? haversineKm(farmLat, farmLng, reg.lat, reg.lng) : 40;
      const transportCost = Math.round(dist * FREIGHT_PER_KM_PER_Q);
      const netRealized = m.modalPrice - transportCost;
      return {
        mandiId: m.id,
        mandiName: m.mandiName,
        distanceKm: dist,
        modalPrice: m.modalPrice,
        transportCostPerQuintal: transportCost,
        netRealizedPricePerQuintal: netRealized,
        isRecommended: false
      };
    });

    let maxNet = -1;
    let bestIdx = 0;
    comparisons.forEach((c, idx) => {
      if (c.netRealizedPricePerQuintal > maxNet) {
        maxNet = c.netRealizedPricePerQuintal;
        bestIdx = idx;
      }
    });

    if (comparisons.length > 0) {
      comparisons[bestIdx].isRecommended = true;
    }

    return comparisons;
  }

  public static getDecisionSupport(
    cropName: string = 'Soybean',
    farmLat: number = 18.4875,
    farmLng: number = 74.1332
  ): MarketDecisionSupport {
    const normalized =
      Object.keys(CROP_MARKET_PROFILES).find(
        (k) => k.toLowerCase() === cropName.trim().toLowerCase()
      ) || cropName;

    const profile = CROP_MARKET_PROFILES[normalized] || CROP_MARKET_PROFILES.Soybean;
    const comparisons = this.getMandiComparison(normalized, 45, farmLat, farmLng);
    const bestMandi = comparisons.find((c) => c.isRecommended) || comparisons[0];
    const currentPrice = bestMandi?.modalPrice || profile.baseModalPrice;
    const forecastPrice7Days = currentPrice + profile.forecastDelta;
    const holdingCostPerWeek = profile.holdingCostPerWeek;
    const netGain = forecastPrice7Days - currentPrice - holdingCostPerWeek;

    const action = netGain > 80 ? 'HOLD_FOR_TARGET' : 'SELL_NOW';
    const rationale =
      action === 'HOLD_FOR_TARGET'
        ? `For ${normalized}, ${profile.reasonHint} are projected to lift prices from ₹${currentPrice}/Q to ₹${forecastPrice7Days}/Q over 7 days. Net gain after holding cost (₹${holdingCostPerWeek}/Q) is +₹${netGain}/Q. Recommendation: Hold stock for 7–10 days.`
        : `For ${normalized}, ${profile.reasonHint}. Holding costs (₹${holdingCostPerWeek}/Q/wk) or perishable grade loss outweigh 7-day upside. Recommendation: Sell now at ${bestMandi?.mandiName || 'nearest APMC'} (Net ₹${bestMandi?.netRealizedPricePerQuintal ?? currentPrice}/Q).`;

    return {
      cropName: normalized,
      currentModalPrice: currentPrice,
      forecastPrice7Days,
      priceTrend: profile.trend,
      action,
      rationale,
      holdingCostPerQuintalPerWeek: holdingCostPerWeek,
      netHoldingGainProjected: netGain,
      nearbyMandis: comparisons
    };
  }
}
