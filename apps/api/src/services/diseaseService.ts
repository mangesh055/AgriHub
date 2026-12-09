import { DiseaseDetectionResult, AlertSeverity } from '@agrihub/contracts';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const currentDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();

const ML_SERVICE_URL =
  process.env.ML_SERVICE_URL ||
  process.env.AGRIHUB_ML_URL ||
  (!process.env.VERCEL ? 'http://localhost:8000' : '');

const HF_API_BASE = 'https://router.huggingface.co/hf-inference/models';
const CLIP_MODEL_ID = 'openai/clip-vit-base-patch32';
const PLANTVILLAGE_MODEL_ID = 'gianlab/swin-tiny-patch4-window7-224-finetuned-plantdisease';
const RICE_WHEAT_MODEL_ID = 'wambugu71/crop_leaf_diseases_vit';

const CROP_PROMPTS: Array<{ key: string; display: string; prompt: string }> = [
  { key: 'Sugarcane', display: 'Sugarcane (Saccharum officinarum)', prompt: 'a close-up photo of a sugarcane plant leaf' },
  { key: 'Soybean', display: 'Soybean (Glycine max)', prompt: 'a close-up photo of a soybean plant leaf' },
  { key: 'Cotton', display: 'Bt Cotton (Gossypium hirsutum)', prompt: 'a close-up photo of a cotton plant leaf' },
  { key: 'Rice', display: 'Rice (Oryza sativa)', prompt: 'a close-up photo of a rice paddy plant leaf' },
  { key: 'Maize', display: 'Maize / Corn (Zea mays)', prompt: 'a close-up photo of a maize or corn plant leaf' },
  { key: 'Tomato', display: 'Tomato (Solanum lycopersicum)', prompt: 'a close-up photo of a tomato plant leaf' },
  { key: 'Potato', display: 'Potato (Solanum tuberosum)', prompt: 'a close-up photo of a potato plant leaf' },
  { key: 'Wheat', display: 'Wheat (Triticum aestivum)', prompt: 'a close-up photo of a wheat plant leaf' },
  { key: 'Pepper', display: 'Bell Pepper (Capsicum annuum)', prompt: 'a close-up photo of a bell pepper or chili plant leaf' },
  { key: 'Grape', display: 'Grape (Vitis vinifera)', prompt: 'a close-up photo of a grapevine leaf' },
  { key: 'Mango', display: 'Mango (Mangifera indica)', prompt: 'a close-up photo of a mango tree leaf' },
  { key: 'okra', display: 'Okra / Bhindi (Abelmoschus esculentus)', prompt: 'a close-up photo of an okra or bhindi plant leaf' },
  { key: 'Brinjal', display: 'Brinjal / Eggplant (Solanum melongena)', prompt: 'a close-up photo of a brinjal or eggplant leaf' },
  { key: 'pomrgranet', display: 'Pomegranate / Dalimb (Punica granatum)', prompt: 'a close-up photo of a pomegranate plant leaf' },
  { key: 'Cucumber', display: 'Cucumber (Cucumis sativus)', prompt: 'a close-up photo of a cucumber plant leaf' },
  { key: 'Apple', display: 'Apple (Malus domestica)', prompt: 'a close-up photo of an apple tree leaf' },
  { key: 'Banana', display: 'Banana (Musa acuminata)', prompt: 'a close-up photo of a banana plant leaf' },
  { key: 'Citrus', display: 'Citrus / Sweet Lime (Citrus sinensis)', prompt: 'a close-up photo of a citrus, lemon, or orange leaf' },
  { key: 'Papaya', display: 'Papaya (Carica papaya)', prompt: 'a close-up photo of a papaya plant leaf' },
  { key: 'Strawberry', display: 'Strawberry (Fragaria × ananassa)', prompt: 'a close-up photo of a strawberry plant leaf' },
  { key: 'Watermelon', display: 'Watermelon (Citrullus lanatus)', prompt: 'a close-up photo of a watermelon plant leaf' },
];

const DISEASE_PROMPTS: Record<string, Array<{ key: string; prompt: string }>> = {
  Sugarcane: [
    { key: 'Healthy', prompt: 'a healthy green sugarcane leaf with no spots or disease' },
    { key: 'Red_Rot', prompt: 'a sugarcane leaf showing red rot disease with reddish-brown lesions along the midrib' },
    { key: 'Rust', prompt: 'a sugarcane leaf with orange-brown rust pustules and spots' },
    { key: 'Mosaic_Virus', prompt: 'a sugarcane leaf with mosaic virus showing yellow-green mottled streaks' },
    { key: 'Yellow_Leaf_Disease', prompt: 'a sugarcane leaf with yellowing midrib and chlorotic leaf tip' },
    { key: 'Bacterial_Blight', prompt: 'a sugarcane leaf with pale streaks, wilting, and bacterial blight' },
  ],
  Soybean: [
    { key: 'Healthy', prompt: 'a healthy green soybean leaf with no spots or disease' },
    { key: 'Downy_mildew', prompt: 'a soybean leaf with pale yellow spots and downy mildew' },
    { key: 'Frogeye_leaf_spot', prompt: 'a soybean leaf with circular brown-bordered frogeye leaf spots' },
    { key: 'Rust', prompt: 'a soybean leaf with reddish-brown rust pustules' },
    { key: 'Bacterial_blight', prompt: 'a soybean leaf with dark angular water-soaked bacterial blight lesions' },
  ],
  Cotton: [
    { key: 'Healthy', prompt: 'a healthy green cotton leaf with no spots or disease' },
    { key: 'Bacterial_blight', prompt: 'a cotton leaf with angular dark water-soaked bacterial blight spots' },
    { key: 'Curl_virus', prompt: 'a cotton leaf showing upward curling, thickened veins, and leaf curl virus' },
    { key: 'Alternaria_leaf_spot', prompt: 'a cotton leaf with brown concentric Alternaria leaf spots' },
    { key: 'Fusarium_wilt', prompt: 'a cotton leaf showing yellowing and wilting from Fusarium wilt' },
  ],
};

function stripDataUrlPrefix(imageBase64: string): string {
  return imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
}

async function hfZeroShotImage(
  token: string,
  base64Raw: string,
  candidateLabels: string[]
): Promise<Array<{ label: string; score: number }>> {
  const res = await fetch(`${HF_API_BASE}/${CLIP_MODEL_ID}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'x-wait-for-model': 'true',
    },
    body: JSON.stringify({
      inputs: base64Raw,
      parameters: { candidate_labels: candidateLabels },
    }),
  });
  if (!res.ok) {
    throw new Error(`HuggingFace CLIP API error (${res.status}): ${await res.text()}`);
  }
  return (await res.json()) as Array<{ label: string; score: number }>;
}

async function hfClassifyImage(
  token: string,
  modelId: string,
  base64Raw: string
): Promise<Array<{ label: string; score: number }>> {
  const buffer = Buffer.from(base64Raw, 'base64');
  const res = await fetch(`${HF_API_BASE}/${modelId}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/octet-stream',
      'x-wait-for-model': 'true',
    },
    body: buffer,
  });
  if (!res.ok) {
    throw new Error(`HuggingFace ${modelId} API error (${res.status}): ${await res.text()}`);
  }
  return (await res.json()) as Array<{ label: string; score: number }>;
}

async function diagnoseWithHuggingFaceApi(
  imageBase64: string,
  cropRequested: string
): Promise<any> {
  const token = process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY;
  if (!token || !imageBase64) return null;

  const base64Raw = stripDataUrlPrefix(imageBase64);

  // 1. Plant vs Non-Plant Gate
  const plantPrompt = 'a photo of a plant leaf, crop foliage, or agricultural plant';
  const nonPlantPrompt = 'a photo of a person, animal, vehicle, building, indoor object, or blank solid color without plant leaves';
  const gate = await hfZeroShotImage(token, base64Raw, [plantPrompt, nonPlantPrompt]);
  const plantEntry = gate.find((g) => g.label === plantPrompt);
  const plantProb = Math.round((plantEntry?.score ?? 0) * 1000) / 10;

  if ((plantEntry?.score ?? 0) < 0.45) {
    return {
      is_plant: false,
      crop_detected: 'Unrecognized / Non-Plant Image',
      disease_name: 'Unable to identify plant leaf',
      is_healthy: false,
      confidence_pct: plantProb,
      status: 'NON_PLANT_IMAGE',
      severity: 'LOW',
      warning_title: 'Non-Plant / Irrelevant Image Detected',
      warning_message: 'The uploaded photograph does not appear to be an agricultural crop or leaf specimen.',
      guidance_tip: 'Please upload a well-lit, close-up photo of an actual crop leaf.',
      clinical_symptoms: ['The uploaded image does not appear to contain a clear plant leaf.'],
      organic_treatments: [],
      chemical_controls: [],
      prevention_tips: ['Ensure the leaf fills most of the frame and is in sharp focus.'],
      top_candidates: [],
      model_source: `HuggingFace Inference API: ${CLIP_MODEL_ID}`,
    };
  }

  // 2. General Crop Classification (if auto)
  const reqClean = (cropRequested || 'auto').trim().toLowerCase();
  let matchedCrop = reqClean !== 'auto' && reqClean !== 'unknown'
    ? CROP_PROMPTS.find((c) => c.key.toLowerCase() === reqClean || c.display.toLowerCase().includes(reqClean))
    : undefined;

  if (!matchedCrop) {
    const cropScores = await hfZeroShotImage(token, base64Raw, CROP_PROMPTS.map((c) => c.prompt));
    const bestPrompt = cropScores[0]?.label;
    matchedCrop = CROP_PROMPTS.find((c) => c.prompt === bestPrompt) || CROP_PROMPTS[0];
  }

  // 3. Disease Classification
  let diseaseRaw = 'Healthy';
  let confidencePct = 0;
  let modelUsed = CLIP_MODEL_ID;
  let topCandidates: Array<{ class_name: string; raw_class: string; probability_pct: number }> = [];

  if (['Tomato', 'Potato', 'Pepper'].includes(matchedCrop.key)) {
    modelUsed = PLANTVILLAGE_MODEL_ID;
    const preds = await hfClassifyImage(token, modelUsed, base64Raw);
    const top = preds[0];
    confidencePct = Math.round((top?.score ?? 0) * 1000) / 10;
    const parts = (top?.label || 'Healthy').split('___');
    diseaseRaw = parts[1] || parts[0] || 'Healthy';
    topCandidates = preds.slice(0, 4).map((p) => ({
      class_name: p.label.replace(/___/g, ' - ').replace(/_/g, ' '),
      raw_class: p.label,
      probability_pct: Math.round(p.score * 1000) / 10,
    }));
  } else if (['Rice', 'Wheat'].includes(matchedCrop.key)) {
    modelUsed = RICE_WHEAT_MODEL_ID;
    const preds = await hfClassifyImage(token, modelUsed, base64Raw);
    const top = preds[0];
    confidencePct = Math.round((top?.score ?? 0) * 1000) / 10;
    const parts = (top?.label || 'Healthy').split('___');
    diseaseRaw = parts[1] || parts[0] || 'Healthy';
    topCandidates = preds.slice(0, 4).map((p) => ({
      class_name: p.label.replace(/___/g, ' - ').replace(/_/g, ' '),
      raw_class: p.label,
      probability_pct: Math.round(p.score * 1000) / 10,
    }));
  } else {
    const cropLabel = matchedCrop.key.replace(/_/g, ' ');
    const candidates = DISEASE_PROMPTS[matchedCrop.key] || [
      { key: 'Healthy', prompt: `a healthy vibrant green ${cropLabel} leaf with no spots or disease` },
      { key: 'Leaf_Spot', prompt: `a ${cropLabel} leaf with brown or black fungal leaf spots` },
      { key: 'Blight', prompt: `a ${cropLabel} leaf with large necrotic blight patches and dried margins` },
      { key: 'Powdery_Mildew', prompt: `a ${cropLabel} leaf with white powdery fungal mildew coating` },
      { key: 'Rust', prompt: `a ${cropLabel} leaf with orange or reddish-brown rust pustules` },
      { key: 'Mosaic_Virus', prompt: `a ${cropLabel} leaf with mottled yellow-green mosaic virus patterns` },
    ];
    const scores = await hfZeroShotImage(token, base64Raw, candidates.map((c) => c.prompt));
    const top = scores[0];
    const matchedDis = candidates.find((c) => c.prompt === top?.label) || candidates[0];
    diseaseRaw = matchedDis.key;
    confidencePct = Math.round((top?.score ?? 0) * 1000) / 10;
    topCandidates = scores.slice(0, 4).map((s) => {
      const c = candidates.find((cand) => cand.prompt === s.label);
      const dName = (c?.key || 'Unknown').replace(/_/g, ' ');
      return {
        class_name: `${cropLabel} - ${dName}`,
        raw_class: `${matchedCrop!.key}___${c?.key || 'Unknown'}`,
        probability_pct: Math.round(s.score * 1000) / 10,
      };
    });
  }

  const isHealthy = diseaseRaw.toLowerCase().includes('healthy');
  const friendlyDisease = diseaseRaw.replace(/_/g, ' ').trim();

  return {
    is_plant: true,
    crop_detected: matchedCrop.display,
    disease_name: isHealthy
      ? `Healthy ${matchedCrop.key.replace(/_/g, ' ')} Leaf`
      : `${matchedCrop.key.replace(/_/g, ' ')} ${friendlyDisease}`,
    is_healthy: isHealthy,
    confidence_pct: confidencePct,
    status: confidencePct >= 55 ? 'CONFIRMED' : 'UNCERTAIN',
    severity: isHealthy ? 'LOW' : 'HIGH',
    clinical_symptoms: isHealthy
      ? ['Uniform green leaf lamina with no visible fungal lesions or chlorosis']
      : [`Visible foliar symptoms consistent with ${friendlyDisease} on ${matchedCrop.key.replace(/_/g, ' ')}`],
    organic_treatments: isHealthy
      ? ['Maintain routine bi-weekly preventive neem oil (3,000 ppm) @ 2ml/L']
      : ['Foliar spray of Trichoderma harzianum or Pseudomonas fluorescens @ 5g/L', 'Cold-pressed Neem Oil (10,000 ppm) @ 3ml/L'],
    chemical_controls: isHealthy
      ? ['No chemical fungicides required for healthy specimens']
      : ['Carbendazim 12% + Mancozeb 63% WP @ 2g/L or Azoxystrobin + Difenoconazole @ 1ml/L (verify with local KVK)'],
    prevention_tips: [
      'Ensure proper canopy spacing and avoid overhead irrigation during humid weather',
      'Remove and destroy severely infected leaves to limit spore spread',
    ],
    top_candidates: topCandidates,
    model_source: `HuggingFace Inference API: ${modelUsed}`,
  };
}

function findEngineScript(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'AgriHub/Crop recommendation/agrihub-ml/app/disease_engine.py'),
    path.resolve(process.cwd(), 'Crop recommendation/agrihub-ml/app/disease_engine.py'),
    path.resolve(process.cwd(), '../Crop recommendation/agrihub-ml/app/disease_engine.py'),
    path.resolve(process.cwd(), '../../Crop recommendation/agrihub-ml/app/disease_engine.py'),
    path.resolve(currentDir, '../../../Crop recommendation/agrihub-ml/app/disease_engine.py'),
    path.resolve(currentDir, '../../../../Crop recommendation/agrihub-ml/app/disease_engine.py'),
    path.resolve(currentDir, '../../Crop recommendation/agrihub-ml/app/disease_engine.py'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

export class DiseaseService {
  /**
   * Diagnoses crop disease using the HuggingFace ConvNeXt multi-crop model.
   * Priority:
   * 1. FastAPI microservice endpoint (/api/v1/diagnose-disease)
   * 2. Direct local Python execution of disease_engine.py
   * 3. Agronomic fallback if model environment is not reachable
   */
  public static async diagnose(
    cropCycleId: string | undefined,
    farmId: string,
    imageFileName: string = 'leaf_sample.jpg',
    imageBase64?: string,
    crop: string = 'auto'
  ): Promise<DiseaseDetectionResult & { topCandidates?: any[]; modelSource?: string }> {
    let mlResult: any = null;
    let lastFailureReason = '';

    // 1. Try FastAPI microservice via HTTP (if configured or running locally)
    if (ML_SERVICE_URL) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);

        const endpoint = `${ML_SERVICE_URL}/api/v1/diagnose-disease`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image: imageBase64 || imageFileName,
            crop: crop || 'auto',
            farm_id: farmId,
            crop_cycle_id: cropCycleId
          }),
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          mlResult = await res.json();
        } else {
          lastFailureReason = `ML_SERVICE_URL returned HTTP ${res.status}`;
        }
      } catch (err: any) {
        lastFailureReason = err?.message || `ML HTTP service unreachable at ${ML_SERVICE_URL}`;
        console.warn(`[DiseaseService] ML HTTP service unreachable at ${ML_SERVICE_URL}.`);
      }
    }

    // 2. Try Hugging Face Inference API directly (ideal for Vercel serverless)
    if (!mlResult && imageBase64) {
      try {
        mlResult = await diagnoseWithHuggingFaceApi(imageBase64, crop);
      } catch (hfErr: any) {
        lastFailureReason = hfErr?.message || 'Hugging Face Inference API call failed';
        console.error('[DiseaseService] Hugging Face Inference API failed:', hfErr);
      }
    }

    // 3. Direct Python runner fallback (local dev only)
    if (!mlResult && !process.env.VERCEL) {
      const scriptPath = findEngineScript();
      if (scriptPath) {
        let tempImagePath = '';
        try {
          if (imageBase64 && imageBase64.startsWith('data:image')) {
            const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
            tempImagePath = path.join(os.tmpdir(), `agrihub_leaf_${Date.now()}.jpg`);
            fs.writeFileSync(tempImagePath, Buffer.from(base64Data, 'base64'));
          } else if (imageBase64) {
            tempImagePath = path.join(os.tmpdir(), `agrihub_leaf_${Date.now()}.jpg`);
            fs.writeFileSync(tempImagePath, Buffer.from(imageBase64, 'base64'));
          } else {
            tempImagePath = imageFileName;
          }

          const { stdout, stderr } = await execFileAsync(
            'python',
            [scriptPath, '--image', tempImagePath, '--crop', crop || 'auto'],
            {
              encoding: 'utf-8',
              timeout: 45000,
              maxBuffer: 15 * 1024 * 1024
            }
          );

          if (stdout) {
            const lines = stdout.trim().split('\n');
            const jsonText = lines.slice(lines.findIndex(l => l.trim().startsWith('{'))).join('\n');
            mlResult = JSON.parse(jsonText);
          } else if (stderr) {
            console.error('[DiseaseService] Python execution warning:', stderr);
          }
        } catch (execErr) {
          console.error('[DiseaseService] Direct python execution failed:', execErr);
        } finally {
          if (tempImagePath && tempImagePath.startsWith(os.tmpdir()) && fs.existsSync(tempImagePath)) {
            try { fs.unlinkSync(tempImagePath); } catch {}
          }
        }
      }
    }

    // 4. Fail explicitly instead of returning a silent hardcoded diagnosis
    if (!mlResult) {
      const hint = process.env.VERCEL
        ? 'Set HF_TOKEN (Hugging Face API token) or ML_SERVICE_URL in Vercel Environment Variables and redeploy.'
        : 'Start services/ml/main.py on port 8000, or set HF_TOKEN in .env.';
      const detail = lastFailureReason ? ` (${lastFailureReason})` : '';
      throw new Error(`Crop disease ML inference service is unavailable${detail}. ${hint}`);
    }

    const isPlant = mlResult.is_plant !== false;
    const isNonPlant = !isPlant || mlResult.status === 'NON_PLANT_IMAGE' || mlResult.status === 'IRRELEVANT_IMAGE';

    const confidencePct = isNonPlant ? 0 : mlResult.confidence_pct;
    const isHealthy = isNonPlant ? false : mlResult.is_healthy;
    const cropDetected = isNonPlant
      ? 'Non-Plant / Irrelevant Specimen'
      : mlResult.crop_detected;
    const diseaseName = isNonPlant
      ? 'No Crop Foliage Detected'
      : mlResult.disease_name;
    const severity: AlertSeverity = isNonPlant ? 'LOW' : ((mlResult.severity as AlertSeverity) || (isHealthy ? 'LOW' : 'HIGH'));
    const status: 'CONFIRMED' | 'UNCERTAIN' | 'LOW_QUALITY_IMAGE' | 'NON_PLANT_IMAGE' | 'IRRELEVANT_IMAGE' =
      isNonPlant ? 'NON_PLANT_IMAGE' : (mlResult.status || (confidencePct >= 70 ? 'CONFIRMED' : 'UNCERTAIN'));

    return {
      id: randomUUID(),
      cropCycleId: cropCycleId || null,
      farmId,
      imageUrl: imageBase64 ? imageBase64 : `/uploads/diagnoses/${imageFileName}`,
      cropDetected,
      diseaseName,
      isHealthy,
      confidencePct,
      severity,
      status,
      isPlant: !isNonPlant,
      warningTitle: mlResult.warning_title || (isNonPlant ? 'Non-Plant / Irrelevant Image Detected' : undefined),
      warningMessage: mlResult.warning_message || (isNonPlant ? 'The uploaded photograph does not appear to be an agricultural crop or leaf specimen.' : undefined),
      guidanceTip: mlResult.guidance_tip || (isNonPlant ? 'Please upload a clear photograph of an actual crop leaf, stalk, or affected plant canopy.' : undefined),
      clinicalSymptoms: mlResult.clinical_symptoms || [],
      organicTreatments: isNonPlant ? [] : (mlResult.organic_treatments || []),
      chemicalControls: isNonPlant ? [] : (mlResult.chemical_controls || []),
      preventionTips: mlResult.prevention_tips || [],
      disclaimer: mlResult.disclaimer ||
        'AI agronomic recommendation powered by HuggingFace leaf analysis. Always cross-verify with your local Krishi Vigyan Kendra (KVK) or extension officer before mass chemical application.',
      topCandidates: mlResult.top_candidates || [],
      modelSource: mlResult.model_source || 'HuggingFace: openai/clip-vit-base-patch32',
      createdAt: new Date().toISOString()
    };
  }
}
