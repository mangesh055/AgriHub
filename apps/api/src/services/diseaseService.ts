import { DiseaseDetectionResult, AlertSeverity } from '@agrihub/contracts';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const currentDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || process.env.AGRIHUB_ML_URL || 'http://localhost:8000';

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

    // 1. Try FastAPI microservice via HTTP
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
      }
    } catch (err) {
      // Microservice not running or unreachable, fallback to direct python runner
      console.warn(`[DiseaseService] ML HTTP service unreachable at ${ML_SERVICE_URL}, attempting direct python execution.`);
    }

    // 2. Direct Python runner fallback
    if (!mlResult) {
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

    // 3. Fail explicitly instead of returning a silent hardcoded diagnosis
    if (!mlResult) {
      throw new Error(
        'Crop disease ML inference service is unavailable. Ensure Python dependencies (torch, transformers, pillow) are installed or start services/ml/main.py on port 8000.'
      );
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
