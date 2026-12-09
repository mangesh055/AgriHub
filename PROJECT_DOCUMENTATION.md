# AgriHub: Unified Smart Agriculture Decision Platform — Detailed Project Documentation

## 1. Topic & Project Overview
**Project Title:** AgriHub — Unified Smart Agriculture Decision Support System  
**Domain:** Artificial Intelligence, Computer Vision, Machine Learning, IoT Telemetry, GIS Cadastral Mapping & Agri-Market Intelligence  

AgriHub is a farmer-centric agricultural decision-support platform designed to convert multi-source farm data—soil health, hyperlocal weather, satellite/GIS parcel boundaries, leaf imagery, IoT moisture sensors, and APMC mandi prices—into clear, actionable agronomic recommendations.

### Key Problem Areas Addressed
1. **Fragmented Advisory:** Farmers often receive raw weather or soil numbers without crop-specific action plans.
2. **Delayed Disease Diagnosis:** Crop foliar diseases (such as Sugarcane Red Rot, Soybean Rust, Tomato Early/Late Blight, and Rice Blast) often cause severe yield loss before expert inspection is available.
3. **Soil Testing Gaps:** Many smallholders lack recent chemical NPK/pH lab reports; AgriHub's crop recommendation pipeline explicitly handles missing chemical values using agro-climatic microzone and weather priors.
4. **Non-Plant / Out-of-Distribution Uploads:** Standard image classifiers force a crop disease label even on unrelated photos. AgriHub integrates a CLIP-based plant/non-plant verification gate.

---

## 2. System Technology Stack

| Layer | Technologies & Libraries | Purpose |
| :--- | :--- | :--- |
| **Frontend Web App** | React 18, TypeScript, Vite 6, Tailwind CSS, React Router v6, Recharts, Leaflet, Three.js, Lucide Icons | Farmer dashboard, 3D/GIS cadastre, crop health scanner, irrigation, weather, market & assistant UI |
| **Backend API** | Node.js, Express 4, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs` | REST API, auth, farm/crop workflows, disease orchestration, unified decision engine |
| **Shared Contracts** | TypeScript (`@agrihub/contracts`) | Strongly-typed shared DTOs across web and API workspaces |
| **ML Microservice** | Python 3.13, FastAPI, Uvicorn, PyTorch, Hugging Face `transformers`, `scikit-learn`, `joblib`, Pillow | Local inference for crop recommendation & hybrid vision disease detection |
| **Cloud / Serverless Inference** | Vercel Serverless Functions (`@vercel` / `api/index.js`), Hugging Face Inference API (`router.huggingface.co`) | Production deployment without requiring a local Python runtime on Vercel |
| **Database & GIS** | Supabase (PostgreSQL + PostGIS) with in-memory store fallback | Persistent farm polygons, soil reports, crop cycles, IoT readings, and diagnosis history |

---

## 3. AI & Machine Learning Models

### 3.1 Crop Recommendation Model (`agrihub-baramati-v1.0.0`)
- **Framework & Algorithm:** `scikit-learn` `RandomForestClassifier` wrapped in a `ColumnTransformer` + `Pipeline`.
- **Target Region:** Baramati Agro-Climatic Zone (ICAR-NIASM & KVK Baramati).
- **Target Classes (8 Crops):** `bajra`, `chickpea`, `maize`, `onion`, `sorghum`, `soybean`, `sugarcane`, `wheat`.
- **Input Features (17 total):**
  - **12 Required Features:** `microzone`, `soil_type`, `season`, `temperature_avg`, `temperature_min`, `temperature_max`, `humidity_avg`, `rainfall`, `rainfall_probability`, `forecast_rainfall`, `historical_seasonal_rainfall`, `wind_speed`.
  - **5 Optional Soil Chemical Features:** `nitrogen`, `phosphorus`, `potassium`, `ph`, `organic_carbon` (preprocessed with `SimpleImputer(strategy="median", add_indicator=True)` + `StandardScaler` so predictions remain reliable even when lab soil test values are missing).
- **Verified Evaluation Metrics (`model_metadata.json`):**
  - **Test Accuracy:** `95.43%`
  - **Top-3 Accuracy:** `100.00%`
  - **Macro F1-Score:** `95.32%`
  - **Macro Precision:** `95.70%`
  - **Macro Recall:** `95.40%`

### 3.2 Hybrid Crop & Disease Detection Pipeline
AgriHub uses a **two-stage hybrid Hugging Face `transformers` architecture** implemented in `Crop recommendation/agrihub-ml/app/disease_engine.py` (for local FastAPI) and mirrored in `apps/api/src/services/diseaseService.ts` (for Vercel serverless via Hugging Face Inference API):

| Stage | Model ID (Hugging Face) | Architecture | Role & Coverage |
| :--- | :--- | :--- | :--- |
| **Stage 1: Plant Gate & General Crop Classifier** | `openai/clip-vit-base-patch32` | CLIP (`ViT-B/32`) | 1. Rejects non-plant/irrelevant images (`NON_PLANT_IMAGE` if plant score < 45%).<br>2. Identifies the crop across **23 supported crops** when `crop="auto"`. |
| **Stage 2a: Specialist Solanaceae Model** | `gianlab/swin-tiny-patch4-window7-224-finetuned-plantdisease` | Swin Transformer Tiny | Fine-grained disease classification across **15 classes** for **Tomato, Potato, and Bell Pepper**. |
| **Stage 2b: Specialist Cereal Model** | `wambugu71/crop_leaf_diseases_vit` | Vision Transformer (`ViT`) | Disease classification for **Rice** and **Wheat** (with automatic CLIP fallback if offline). |
| **Stage 2c: Zero-Shot Multi-Crop Disease Classifier** | `openai/clip-vit-base-patch32` | CLIP (`ViT-B/32`) | Crop-specific disease prompt scoring for **Sugarcane** (*Healthy, Red Rot, Rust, Mosaic Virus, Yellow Leaf Disease, Bacterial Blight*), **Soybean**, **Cotton**, **Mango**, and all other UI crops. |

**Output & Agronomic Guidance:**
Each diagnosis returns `cropDetected`, `diseaseName`, `isHealthy`, `confidencePct`, `status` (`CONFIRMED`, `UNCERTAIN`, `LOW_QUALITY_IMAGE`, or `NON_PLANT_IMAGE`), `severity`, `topCandidates`, `clinicalSymptoms`, `organicTreatments`, `chemicalControls` (CIBRC-aligned dosages & Pre-Harvest Interval notes), and `preventionTips`.

---

## 4. Datasets Information

| Dataset | Used By | Size & Structure | Details |
| :--- | :--- | :--- | :--- |
| **`baramati_agronomic_dataset.csv`** | Crop Recommendation (`RandomForestClassifier`) | `1,640` records (`1,641` lines), `17` features + `1` target (`crop`), `8` classes | Stratified 80/20 train-test split; simulates 25% random missingness on optional chemical soil features to mirror real-world NIASM/KVK farmer submissions. |
| **PlantVillage (Solanaceae subset)** | `gianlab/swin-tiny-patch4-window7-224-finetuned-plantdisease` | 15 leaf health/disease classes | Covers Bell Pepper, Potato, and Tomato bacterial, fungal, and viral leaf conditions. |
| **Crop Leaf Diseases Dataset** | `wambugu71/crop_leaf_diseases_vit` | Multi-class leaf imagery | Covers Rice, Wheat, Corn/Maize, and Potato foliar diseases. |
| **WebImageText (CLIP Pretraining)** | `openai/clip-vit-base-patch32` | 400M image-text pairs | Enables zero-shot plant/non-plant gating, 23-crop identification, and zero-shot disease scoring for Sugarcane, Cotton, Soybean, and Mango. |

---

## 5. System Architecture & Deployment Modes

1. **Local Full-Stack Mode:**
   - **Frontend (`apps/web`):** Vite dev server on `http://localhost:3000`
   - **Backend API (`apps/api`):** Express TypeScript server on `http://localhost:4000`
   - **ML Microservice (`services/ml/main.py`):** FastAPI server on `http://localhost:8000` using locally cached Hugging Face models (`openai/clip-vit-base-patch32`, `gianlab/swin-tiny-patch4-window7-224-finetuned-plantdisease`).
2. **Vercel Production Mode (`agrihub-phi.vercel.app`):**
   - `vercel.json` builds `@agrihub/contracts`, `@agrihub/api`, and `@agrihub/web`, serving static assets from `apps/web/dist` and routing `/api/*` and `/health` to `api/index.js`.
   - Because Vercel's Node.js serverless runtime does not run Python/PyTorch locally, `DiseaseService` supports:
     - **Hugging Face Inference API** directly from Node.js when `HF_TOKEN` is set in Vercel Environment Variables, **or**
     - An externally hosted Python ML server (e.g., Hugging Face Spaces Docker) via `ML_SERVICE_URL`.

---

## 6. Implemented Web Modules & API Routes

- **Frontend Pages (`apps/web/src/pages/`):** `LoginPage`, `RegisterPage`, `DashboardPage`, `FarmOnboardingPage`, `FarmsPage`, `Cadastre3DPage`, `CropPlanPage`, `CropHealthPage`, `WeatherPage`, `IrrigationPage`, `MarketPage`, `EconomicsPage`, `SchemesSeedsPage`, `AssistantPage`, `ProfilePage`.
- **Backend API Routes (`apps/api/src/routes/`):** `authRoutes`, `farmRoutes`, `cropRoutes`, `weatherRoutes`, `iotRoutes`, `marketRoutes`, `knowledgeRoutes`, `assistantRoutes`, `unifiedRoutes`.
