import React, { useEffect, useState, useRef } from 'react';
import {
  Droplets,
  Cpu,
  Sliders,
  ArrowRight,
  Activity,
  Play,
  Square,
  Power,
  Zap
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine
} from 'recharts';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { FarmRequiredModal } from '../components/FarmRequiredModal';

export const IrrigationPage: React.FC = () => {
  const { hasFarm, primaryFarm, refreshAuth } = useAuth();
  const [showModal, setShowModal] = useState(false);
  const [latest, setLatest] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [recommendation, setRecommendation] = useState<any>(null);
  const [sliderMoisture, setSliderMoisture] = useState<number>(24);
  const [sliderTemp, setSliderTemp] = useState<number>(31);
  const [sliderHumidity, setSliderHumidity] = useState<number>(65);
  const [simulating, setSimulating] = useState(false);

  // Live Demonstration & Valve Simulation States
  const [liveStreaming, setLiveStreaming] = useState(false);
  const [valveMode, setValveMode] = useState<'AUTO' | 'MANUAL_ON' | 'MANUAL_OFF'>('AUTO');
  const currentMoistureRef = useRef<number>(24);

  const activeFarmId = primaryFarm?.id || null;

  const isValveOpen =
    valveMode === 'MANUAL_ON' ||
    (valveMode === 'AUTO' && recommendation?.decision === 'IRRIGATE');

  async function loadData(farmIdOverride?: string) {
    const targetFarmId = farmIdOverride || activeFarmId;
    if (!targetFarmId) return;
    try {
      const [lat, hist, rec] = await Promise.all([
        api.getLatestTelemetry(targetFarmId).catch(() => null),
        api.getTelemetryHistory(targetFarmId).catch(() => []),
        api.getIrrigationRecommendation(targetFarmId).catch(() => null)
      ]);
      if (lat) {
        setLatest(lat);
        setSliderMoisture(lat.soilMoisturePct);
        currentMoistureRef.current = lat.soilMoisturePct;
      }
      if (Array.isArray(hist)) setHistory(hist);
      if (rec) setRecommendation(rec);
    } catch (err) {
      console.error('Error fetching irrigation telemetry:', err);
    }
  }

  useEffect(() => {
    if (activeFarmId) {
      loadData(activeFarmId);
    }
  }, [activeFarmId]);

  async function injectReading(moisture: number, temp: number, humidity: number) {
    if (!activeFarmId) return;
    try {
      setSimulating(true);
      await api.simulateTelemetry({
        farmId: activeFarmId,
        soilMoisturePct: moisture,
        temperatureC: temp,
        humidityPct: humidity
      });
      await loadData(activeFarmId);
    } catch (err) {
      console.error('Error simulating telemetry:', err);
    } finally {
      setSimulating(false);
    }
  }

  async function handleSimulate() {
    currentMoistureRef.current = sliderMoisture;
    await injectReading(sliderMoisture, sliderTemp, sliderHumidity);
  }

  // Live ESP32 Sensor Stream Loop for Demonstration
  useEffect(() => {
    if (!liveStreaming || !activeFarmId) return;

    const timer = setInterval(async () => {
      const prev = currentMoistureRef.current;
      // If valve is open, soil moisture rises; if closed, soil gradually dries
      const delta = isValveOpen ? 3 : -2;
      const nextMoisture = Math.max(12, Math.min(78, prev + delta));
      const nextTemp = Math.round((29 + Math.random() * 4) * 10) / 10;
      const nextHumidity = Math.round(58 + Math.random() * 14);

      currentMoistureRef.current = nextMoisture;
      setSliderMoisture(nextMoisture);
      setSliderTemp(nextTemp);
      setSliderHumidity(nextHumidity);

      await injectReading(nextMoisture, nextTemp, nextHumidity);
    }, 2500);

    return () => clearInterval(timer);
  }, [liveStreaming, activeFarmId, isValveOpen]);

  const chartData = history.slice(-15).map((h) => ({
    time: new Date(h.timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }),
    moisture: h.soilMoisturePct,
    temp: h.temperatureC
  }));

  return (
    <div style={{ maxWidth: '1600px', margin: '0 auto', padding: '28px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ fontSize: '1.8rem', fontWeight: 800 }}>IoT Smart Irrigation & Telemetry Engine</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>
            Autonomous water management synthesizing capacitive soil sensors, crop growth stage, and rainfall forecasts.
          </p>
        </div>

        {hasFarm && activeFarmId && (
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              className="btn-primary"
              style={{
                background: liveStreaming ? 'rgba(239, 68, 68, 0.2)' : undefined,
                border: liveStreaming ? '1px solid #ef4444' : undefined,
                color: liveStreaming ? '#fca5a5' : undefined
              }}
              onClick={() => setLiveStreaming((s) => !s)}
            >
              {liveStreaming ? <Square size={16} /> : <Play size={16} />}
              <span>{liveStreaming ? 'Stop Live Sensor Stream' : 'Start Live Demo Stream'}</span>
            </button>
          </div>
        )}
      </div>

      {!hasFarm || !activeFarmId ? (
        <div className="glass-panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <div style={{ width: '56px', height: '56px', borderRadius: '16px', background: 'rgba(56, 189, 248, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <Droplets size={30} color="#38bdf8" />
          </div>
          <h3 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '8px' }}>
            Farm & Soil Setup Required for IoT Irrigation
          </h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem', maxWidth: '560px', margin: '0 auto 24px', lineHeight: 1.6 }}>
            Smart irrigation recommendations depend on your soil type's water-holding capacity and primary irrigation method (Drip, Sprinkler, Canal). Please register your farm details to activate telemetry controls.
          </p>
          <button className="btn-primary" onClick={() => setShowModal(true)}>
            <span>Enter Farm & Irrigation Details</span>
            <ArrowRight size={16} />
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr minmax(320px, 420px)', gap: '24px' }}>

          {/* Left Column: Decision, Chart & History */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* Decision Hero Card */}
            <div
              className="glass-panel"
              style={{
                padding: '24px',
                borderRadius: 'var(--radius-md)',
                border: recommendation?.decision === 'IRRIGATE'
                  ? '1px solid rgba(245, 158, 11, 0.4)'
                  : '1px solid rgba(16, 185, 129, 0.4)',
                background: recommendation?.decision === 'IRRIGATE'
                  ? 'rgba(245, 158, 11, 0.08)'
                  : 'rgba(16, 185, 129, 0.08)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(56, 189, 248, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Droplets size={22} color="#38bdf8" />
                  </div>
                  <div>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      Automated Agronomic Decision ({primaryFarm?.name})
                    </span>
                    <h3 style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                      Action Directive: {recommendation?.decision || 'WAIT'}
                    </h3>
                  </div>
                </div>
                <span className={recommendation?.decision === 'IRRIGATE' ? 'badge badge-warning' : 'badge badge-success'}>
                  {recommendation?.urgency || 'LOW'} URGENCY
                </span>
              </div>

              <p style={{ fontSize: '0.96rem', color: 'var(--text-heading)', lineHeight: 1.5, marginBottom: '16px' }}>
                {recommendation?.reason || 'Inject a simulated reading or start the live sensor stream to evaluate irrigation needs.'}
              </p>

              {recommendation?.decision === 'IRRIGATE' && (
                <div style={{ padding: '14px', borderRadius: 'var(--radius-sm)', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.3)', marginBottom: '16px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#fbbf24', marginBottom: '4px' }}>
                    Recommended Irrigation Dosage:
                  </div>
                  <div style={{ fontSize: '0.86rem' }}>
                    • Volume: <strong>{recommendation.waterLitersRecommended?.toLocaleString()} Liters / Acre</strong>
                    <br />
                    • Drip System Runtime: <strong>{recommendation.runTimeMinutesRecommended} Minutes</strong>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '16px', fontSize: '0.82rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                <span>Wilting Point: &lt;30%</span>
                <span>•</span>
                <span>Target Range: 40% - 60%</span>
                <span>•</span>
                <span>Field Capacity: &gt;65%</span>
              </div>
            </div>

            {/* Live Soil Moisture Trend Chart */}
            <div className="glass-panel" style={{ padding: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Activity size={18} color="#38bdf8" />
                  <span>Live Soil Moisture Trend (%)</span>
                </h3>
                {liveStreaming && (
                  <span className="badge badge-success">LIVE STREAMING (2.5s)</span>
                )}
              </div>

              {chartData.length > 0 ? (
                <div style={{ width: '100%', height: 220 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <XAxis dataKey="time" stroke="#94a3b8" fontSize={11} />
                      <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} />
                      <Tooltip />
                      <ReferenceLine y={30} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Wilting 30%', fill: '#fbbf24', fontSize: 11 }} />
                      <Area type="monotone" dataKey="moisture" stroke="#38bdf8" fill="rgba(56, 189, 248, 0.25)" strokeWidth={2.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  No telemetry points yet. Click <strong>Start Live Demo Stream</strong> or inject a simulated reading on the right.
                </div>
              )}
            </div>

            {/* Historical Telemetry Stream Table */}
            <div className="glass-panel" style={{ padding: '24px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Activity size={18} color="#10b981" />
                <span>Telemetry History (Last 8 Readings)</span>
              </h3>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)', textAlign: 'left' }}>
                      <th style={{ padding: '10px 8px' }}>Timestamp</th>
                      <th style={{ padding: '10px 8px' }}>Soil Moisture</th>
                      <th style={{ padding: '10px 8px' }}>Temperature</th>
                      <th style={{ padding: '10px 8px' }}>Humidity</th>
                      <th style={{ padding: '10px 8px' }}>Battery</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(-8).reverse().map((h) => (
                      <tr key={h.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.04)' }}>
                        <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                          {new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td style={{ padding: '10px 8px', fontWeight: 700, color: h.soilMoisturePct < 30 ? '#f87171' : '#38bdf8' }}>
                          {h.soilMoisturePct}%
                        </td>
                        <td style={{ padding: '10px 8px' }}>{h.temperatureC}°C</td>
                        <td style={{ padding: '10px 8px' }}>{h.humidityPct}%</td>
                        <td style={{ padding: '10px 8px', color: '#10b981' }}>{h.batteryPct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>

          {/* Right Column: Node Status, Solenoid Valve & Simulator */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* Active Sensor Node & Solenoid Valve Card */}
            <div className="glass-panel" style={{ padding: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Cpu size={20} color="#10b981" />
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Field Node & Valve</h3>
                </div>
                <span className="badge badge-success">ONLINE (MQTT/HTTP)</span>
              </div>

              <div style={{ padding: '16px', borderRadius: 'var(--radius-sm)', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Device Identifier:</span>
                  <span style={{ fontWeight: 600 }}>{latest?.deviceUid || 'SIMULATOR-ESP32-NODE'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Solenoid Pump Valve:</span>
                  <span style={{ fontWeight: 700, color: isValveOpen ? '#38bdf8' : '#94a3b8' }}>
                    {isValveOpen ? 'OPEN (PUMPING)' : 'CLOSED (STANDBY)'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Solar Battery:</span>
                  <span style={{ fontWeight: 600, color: '#10b981' }}>{latest?.batteryPct ?? 95}% (Charging)</span>
                </div>
              </div>

              {/* Valve Mode Selector */}
              <div style={{ marginBottom: '16px' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '8px', fontWeight: 600 }}>
                  Valve Actuator Control Mode:
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {(['AUTO', 'MANUAL_ON', 'MANUAL_OFF'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setValveMode(mode)}
                      style={{
                        padding: '8px 6px',
                        borderRadius: '8px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: valveMode === mode ? '1px solid #38bdf8' : '1px solid var(--border-subtle)',
                        background: valveMode === mode ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255,255,255,0.03)',
                        color: valveMode === mode ? '#38bdf8' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px'
                      }}
                    >
                      <Power size={12} />
                      <span>{mode === 'AUTO' ? 'AUTO' : mode === 'MANUAL_ON' ? 'FORCE ON' : 'FORCE OFF'}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Current Moisture Gauge */}
              <div style={{ textAlign: 'center', padding: '12px 0' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                  Live Volumetric Water Content
                </span>
                <div style={{ fontSize: '3.5rem', fontWeight: 800, color: '#38bdf8', letterSpacing: '-0.04em' }}>
                  {latest?.soilMoisturePct ?? sliderMoisture}%
                </div>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Capacitive Sensor Calibrated</span>
              </div>
            </div>

            {/* Interactive Hardware Simulator */}
            <div className="glass-panel" style={{ padding: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <Sliders size={20} color="#fbbf24" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Demo Telemetry Simulator</h3>
              </div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '14px' }}>
                Use quick presets or sliders to demonstrate dry-stress irrigation triggers and automated valve shutoff.
              </p>

              {/* Quick Demo Presets */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '16px' }}>
                <button
                  type="button"
                  onClick={() => { setSliderMoisture(18); setSliderTemp(34); setSliderHumidity(48); injectReading(18, 34, 48); }}
                  style={{ padding: '8px 6px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.35)', color: '#fbbf24' }}
                >
                  <Zap size={12} style={{ display: 'inline', marginRight: '4px' }} />
                  Dry (18%)
                </button>
                <button
                  type="button"
                  onClick={() => { setSliderMoisture(45); setSliderTemp(29); setSliderHumidity(65); injectReading(45, 29, 65); }}
                  style={{ padding: '8px 6px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.35)', color: '#34d399' }}
                >
                  Optimal (45%)
                </button>
                <button
                  type="button"
                  onClick={() => { setSliderMoisture(72); setSliderTemp(26); setSliderHumidity(82); injectReading(72, 26, 82); }}
                  style={{ padding: '8px 6px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#38bdf8' }}
                >
                  Wet (72%)
                </button>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                  <span>Soil Moisture:</span>
                  <strong style={{ color: '#38bdf8' }}>{sliderMoisture}%</strong>
                </div>
                <input
                  type="range"
                  min="10"
                  max="85"
                  value={sliderMoisture}
                  onChange={(e) => setSliderMoisture(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#10b981', cursor: 'pointer' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  <span>10% (Drought)</span>
                  <span>40% (Optimal)</span>
                  <span>85% (Flooded)</span>
                </div>
              </div>

              <button
                className="btn-primary"
                style={{ width: '100%', fontSize: '0.88rem' }}
                onClick={handleSimulate}
                disabled={simulating}
              >
                <span>{simulating ? 'Injecting Telemetry...' : 'Inject Simulated Reading'}</span>
                <ArrowRight size={16} />
              </button>
            </div>

          </div>

        </div>
      )}

      {/* Just-In-Time Farm Modal */}
      <FarmRequiredModal
        isOpen={showModal}
        featureName="IoT Smart Irrigation"
        featureDescription="Enter your farm acreage, soil type, and primary irrigation infrastructure to enable live sensor telemetry and automated irrigation decisions."
        onCancel={() => setShowModal(false)}
        onSuccess={() => {
          setShowModal(false);
          refreshAuth();
        }}
      />
    </div>
  );
};
