import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { getContract } from 'opnet';
import { networks as btcNetworks } from '@btc-vision/bitcoin';
import { AddressTypes, AddressVerificator } from '@btc-vision/transaction';
import { motion } from 'motion/react';
import {
  Activity,
  Bell,
  CandlestickChart,
  Check,
  CircleAlert,
  Copy,
  Compass,
  ExternalLink,
  Filter,
  RefreshCw,
  Shield,
  TrendingUp,
  Wallet,
  Waves,
  Zap,
} from 'lucide-react';
import { ALPHA_RADAR_ABI, type IAlphaRadarContract } from './abi/AlphaRadarABI';

type SignalLevel = 'low' | 'medium' | 'high';
type RuntimeStatus = 'idle' | 'loading' | 'live' | 'empty' | 'invalid' | 'error';
type Timeframe = '6h' | '24h' | '7d';
type NavSection = 'hero' | 'data' | 'strategies' | 'alerts' | 'contract';

type Strategy = {
  name: string;
  edge: string;
  rr: string;
  confidence: number;
  status: 'ready' | 'monitoring' | 'paused';
};

type SignalItem = {
  pair: string;
  type: string;
  level: SignalLevel;
  strength: number;
  note: string;
  updatedAt: string;
};

type Metrics = {
  totalSignals: number;
  highRisk: number;
  readyStrategies: number;
  momentumScore: number;
  flowScore: number;
  coverageScore: number;
};

const DEFAULT_CONTRACT_ADDRESS = (import.meta.env.VITE_CONTRACT_ADDRESS || '').trim();
const CONTRACT_OVERRIDE_KEY = 'alpha_radar_contract_address';
const REFRESH_INTERVAL = 30_000;

const PAIRS = ['MOTO/tBTC', 'PILL/tBTC', 'USDO/tBTC', 'OP20 Index', 'TAP/tBTC'] as const;
const SIGNAL_TYPES = ['Flow Spike', 'Vol Compression', 'Risk Expansion', 'Momentum Break'] as const;
const LEVELS: SignalLevel[] = ['low', 'medium', 'high'];

const DEMO_METRICS: Metrics = {
  totalSignals: 12,
  highRisk: 3,
  readyStrategies: 5,
  momentumScore: 82,
  flowScore: 74,
  coverageScore: 79,
};

const DEMO_SIGNALS: SignalItem[] = [
  { pair: 'MOTO/tBTC', type: 'Flow Spike', level: 'high', strength: 91, note: 'Large maker sweep on chain depth.', updatedAt: 'Block #742901' },
  { pair: 'PILL/tBTC', type: 'Vol Compression', level: 'medium', strength: 68, note: 'Narrowing bands, watch breakout.', updatedAt: 'Block #742896' },
  { pair: 'OP20 Index', type: 'Risk Expansion', level: 'low', strength: 45, note: 'Funding spread still controlled.', updatedAt: 'Block #742882' },
];

const strategies: Strategy[] = [
  { name: 'Basis Snap v2', edge: '+4.2%', rr: '1:2.6', confidence: 91, status: 'ready' },
  { name: 'Momentum Fade', edge: '+2.1%', rr: '1:1.4', confidence: 68, status: 'monitoring' },
  { name: 'Liquidity Reclaim', edge: '+5.8%', rr: '1:3.2', confidence: 95, status: 'ready' },
  { name: 'Gamma Drift', edge: '-0.9%', rr: '1:0.8', confidence: 34, status: 'paused' },
];

function navTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
}

function getSdkNetwork(network: { network?: string } | null | undefined) {
  switch (network?.network) {
    case 'testnet': return btcNetworks.testnet;
    case 'mainnet': return btcNetworks.bitcoin;
    case 'regtest': return btcNetworks.regtest;
    default: return null;
  }
}

function isValidContractAddress(address: string, network: { network?: string } | null | undefined): boolean {
  const sdkNetwork = getSdkNetwork(network);
  if (!sdkNetwork || !address) return false;
  const detected = AddressVerificator.detectAddressType(address, sdkNetwork);
  return detected === AddressTypes.P2OP || detected === AddressTypes.P2PK;
}

function tinyLinePath(values: number[]): { line: string; area: string; high: number; low: number } {
  const high = Math.max(...values);
  const low = Math.min(...values);
  const range = Math.max(1, high - low);
  const points = values.map((value, idx) => {
    const x = (idx / (values.length - 1)) * 100;
    const y = ((high - value) / range) * 70 + 12;
    return { x, y };
  });
  const line = points.map((point, idx) => `${idx === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
  return { line, area: `${line} L100,90 L0,90 Z`, high, low };
}

function TinyChart({ values, timeframe }: { values: number[]; timeframe: Timeframe }) {
  const { line, area, high, low } = useMemo(() => tinyLinePath(values), [values]);

  return (
    <div className="card chart-wrap">
      <div className="chart-head">
        <div>
          <p className="eyebrow">Alpha Pulse</p>
          <h3>Signal Momentum Curve</h3>
        </div>
        <span className="chip success">Live composite</span>
      </div>
      <svg viewBox="0 0 100 90" className="chart-svg" aria-label="Signal momentum">
        <defs>
          <linearGradient id="lineGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(70, 255, 220, 0.45)" />
            <stop offset="100%" stopColor="rgba(70, 255, 220, 0.03)" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#lineGlow)" />
        <path d={line} fill="none" stroke="rgba(70,255,220,1)" strokeWidth="1.8" />
      </svg>
      <div className="legend-row">
        <span>Window: {timeframe}</span>
        <span>Peak: {high}</span>
        <span>Low: {low}</span>
      </div>
    </div>
  );
}

function FlowHeatmap({ intensity }: { intensity: number }) {
  const rows = 4;
  const cols = 6;
  const grid = Array.from({ length: rows * cols }, (_, idx) => {
    const wave = Math.sin((idx + intensity) * 0.7);
    return Math.max(14, Math.min(94, Math.round(((wave + 1) / 2) * 100)));
  });

  return (
    <div className="card heatmap-wrap" id="data">
      <div className="chart-head">
        <div>
          <p className="eyebrow">Liquidity Flow</p>
          <h3>Route Heatmap</h3>
        </div>
        <button className="ghost-btn" type="button">
          <Filter size={14} /> Filter
        </button>
      </div>
      <div className="heat-grid" role="img" aria-label="Liquidity heatmap">
        {grid.map((value, idx) => {
          const alpha = Math.max(0.18, value / 100);
          return (
            <div
              key={idx}
              className="heat-cell"
              style={{ background: `rgba(255, 180, 75, ${alpha})` }}
              title={`Cell ${idx + 1}: ${value}`}
            >
              {value}
            </div>
          );
        })}
      </div>
      <p className="muted small">Higher intensity = stronger OP_20 volume migration across tracked routes.</p>
    </div>
  );
}

function StrategyTable({ readyStrategies }: { readyStrategies: number }) {
  return (
    <div className="card table-wrap" id="strategies">
      <div className="chart-head">
        <div>
          <p className="eyebrow">Execution</p>
          <h3>Strategy Board</h3>
        </div>
        <span className="chip success">Ready now: {readyStrategies}</span>
      </div>

      <div className="table-head">
        <span>Name</span>
        <span>Edge</span>
        <span>R:R</span>
        <span>Confidence</span>
        <span>Status</span>
      </div>
      {strategies.map((row) => (
        <div key={row.name} className="table-row">
          <span>{row.name}</span>
          <span className={row.edge.startsWith('+') ? 'up' : 'down'}>{row.edge}</span>
          <span>{row.rr}</span>
          <span>{row.confidence}%</span>
          <span className={`badge ${row.status}`}>{row.status}</span>
        </div>
      ))}
    </div>
  );
}

function SignalFeed({
  signals,
  pairOptions,
  levelFilter,
  pairFilter,
  timeframe,
  onLevelFilterChange,
  onPairFilterChange,
  onTimeframeChange,
}: {
  signals: SignalItem[];
  pairOptions: readonly string[];
  levelFilter: 'all' | SignalLevel;
  pairFilter: 'all' | string;
  timeframe: Timeframe;
  onLevelFilterChange: (value: 'all' | SignalLevel) => void;
  onPairFilterChange: (value: 'all' | string) => void;
  onTimeframeChange: (value: Timeframe) => void;
}) {
  const toneClass = (level: SignalLevel) => {
    if (level === 'high') return 'danger';
    if (level === 'medium') return 'warn';
    return 'safe';
  };

  return (
    <div className="card feed-wrap" id="alerts">
      <div className="chart-head">
        <div>
          <p className="eyebrow">Alerts</p>
          <h3>Signal Feed</h3>
        </div>
        <Bell size={16} className="icon-muted" />
      </div>
      <div className="feed-filters">
        <div className="filter-group">
          <button type="button" className={`filter-chip ${levelFilter === 'all' ? 'active' : ''}`} onClick={() => onLevelFilterChange('all')}>All</button>
          <button type="button" className={`filter-chip ${levelFilter === 'high' ? 'active' : ''}`} onClick={() => onLevelFilterChange('high')}>High</button>
          <button type="button" className={`filter-chip ${levelFilter === 'medium' ? 'active' : ''}`} onClick={() => onLevelFilterChange('medium')}>Medium</button>
          <button type="button" className={`filter-chip ${levelFilter === 'low' ? 'active' : ''}`} onClick={() => onLevelFilterChange('low')}>Low</button>
        </div>
        <div className="filter-group">
          <button type="button" className={`filter-chip ${timeframe === '6h' ? 'active' : ''}`} onClick={() => onTimeframeChange('6h')}>6h</button>
          <button type="button" className={`filter-chip ${timeframe === '24h' ? 'active' : ''}`} onClick={() => onTimeframeChange('24h')}>24h</button>
          <button type="button" className={`filter-chip ${timeframe === '7d' ? 'active' : ''}`} onClick={() => onTimeframeChange('7d')}>7d</button>
        </div>
        <select value={pairFilter} onChange={(event) => onPairFilterChange(event.target.value)}>
          <option value="all">All pairs</option>
          {pairOptions.map((pair) => <option key={pair} value={pair}>{pair}</option>)}
        </select>
      </div>
      <div className="feed-list">
        {signals.length === 0 && (
          <article className="feed-item">
            <p className="feed-title">No rows for current filters.</p>
            <p className="muted small">Try another pair, level, or timeframe.</p>
          </article>
        )}
        {signals.map((signal, idx) => (
          <article key={`${signal.pair}-${signal.type}-${idx}`} className="feed-item">
            <div>
              <p className="feed-title">{signal.pair}</p>
              <p className="muted small">{signal.type}</p>
            </div>
            <span className={`chip ${toneClass(signal.level)}`}>{signal.level}</span>
            <p className="muted small feed-note">{signal.note}</p>
            <p className="muted tiny">Strength: {signal.strength} · {signal.updatedAt}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const {
    publicKey,
    provider,
    address,
    network,
    signer,
    walletAddress,
    walletBalance,
    walletType,
    openConnectModal,
    disconnect,
  } = useWalletConnect();

  const isConnected = publicKey !== null;
  const isOpWallet = walletType === 'OP_WALLET';
  const sdkNetwork = getSdkNetwork(network);
  const onOpnetTestnet = network?.network === 'testnet';

  const [contractAddress, setContractAddress] = useState(DEFAULT_CONTRACT_ADDRESS);
  const [contractInput, setContractInput] = useState(DEFAULT_CONTRACT_ADDRESS);
  const [metrics, setMetrics] = useState<Metrics>(DEMO_METRICS);
  const [signals, setSignals] = useState<SignalItem[]>(DEMO_SIGNALS);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus>('idle');
  const [runtimeHint, setRuntimeHint] = useState('Connect wallet and set contract to enter live mode.');
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [levelFilter, setLevelFilter] = useState<'all' | SignalLevel>('all');
  const [pairFilter, setPairFilter] = useState<'all' | string>('all');
  const [timeframe, setTimeframe] = useState<Timeframe>('24h');
  const [lastSyncAt, setLastSyncAt] = useState('Never');
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSection>('hero');

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const contractAddressValid = isValidContractAddress(contractAddress, network);

  const scrollToSection = useCallback((id: NavSection) => {
    navTo(id);
    setActiveSection(id);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem(CONTRACT_OVERRIDE_KEY)?.trim();
    if (saved) {
      setContractAddress(saved);
      setContractInput(saved);
    }
  }, []);

  useEffect(() => {
    const sections: NavSection[] = ['hero', 'data', 'strategies', 'alerts', 'contract'];

    const updateActive = () => {
      let current: NavSection = 'hero';
      for (const id of sections) {
        const element = document.getElementById(id);
        if (!element) continue;
        if (element.getBoundingClientRect().top - 140 <= 0) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    return () => window.removeEventListener('scroll', updateActive);
  }, []);

  const fetchLiveData = useCallback(async () => {
    if (!provider || !sdkNetwork || !contractAddress || !contractAddressValid) return;

    setLoading(true);
    setRuntimeStatus('loading');
    setRuntimeHint('Reading signal snapshot from chain...');

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contract = getContract<IAlphaRadarContract>(contractAddress, ALPHA_RADAR_ABI, provider as any, sdkNetwork);
      const metricsResult = await contract.getMetrics();
      if (metricsResult.revert) {
        setRuntimeStatus('error');
        setRuntimeHint(`getMetrics reverted: ${metricsResult.revert}`);
        return;
      }

      const countResult = await contract.getSignalsCount();
      const count = countResult.revert ? 0 : Number(countResult.properties.count);

      const nextMetrics: Metrics = {
        totalSignals: Number(metricsResult.properties.totalSignals),
        highRisk: Number(metricsResult.properties.highRiskSignals),
        readyStrategies: Number(metricsResult.properties.readyStrategies),
        momentumScore: Number(metricsResult.properties.momentumScore),
        flowScore: Number(metricsResult.properties.flowScore),
        coverageScore: Number(metricsResult.properties.coverageScore),
      };

      const fetchedSignals: SignalItem[] = [];
      for (let i = 0; i < count; i++) {
        const signalResult = await contract.getSignal(BigInt(i));
        if (signalResult.revert) continue;
        const signal = signalResult.properties;
        const level = LEVELS[Math.max(0, Math.min(2, Number(signal.level)))] || 'low';
        const pair = PAIRS[Number(signal.pairId) % PAIRS.length];
        const type = SIGNAL_TYPES[Number(signal.signalType) % SIGNAL_TYPES.length];
        fetchedSignals.push({
          pair,
          type,
          level,
          strength: Number(signal.strength),
          note: `On-chain signal #${i + 1} tracked by AlphaRadar contract.`,
          updatedAt: `Block #${signal.updatedAt.toString()}`,
        });
      }

      setMetrics(nextMetrics);
      setSignals(fetchedSignals.length > 0 ? fetchedSignals : DEMO_SIGNALS);
      setLastSyncAt(new Date().toLocaleTimeString());

      if (count > 0) {
        setRuntimeStatus('live');
        setRuntimeHint(`Live mode. Synced ${count} signal rows from contract.`);
      } else {
        setRuntimeStatus('empty');
        setRuntimeHint('Contract responded, but no signal rows yet. Showing demo placeholders.');
      }
    } catch (error) {
      console.error('AlphaRadar live fetch failed', error);
      setRuntimeStatus('error');
      setRuntimeHint(error instanceof Error ? error.message : 'Failed to fetch live contract data.');
    } finally {
      setLoading(false);
    }
  }, [provider, sdkNetwork, contractAddress, contractAddressValid]);

  useEffect(() => {
    if (!contractAddress) {
      setRuntimeStatus('idle');
      setRuntimeHint('Set contract address to enable live AlphaRadar mode.');
      return;
    }
    if (!contractAddressValid) {
      setRuntimeStatus('invalid');
      setRuntimeHint('Contract address format is invalid for current OPNet network.');
      return;
    }
    if (!provider || !sdkNetwork) {
      setRuntimeStatus('idle');
      setRuntimeHint('Connect wallet on OPNet Testnet to read live data.');
      return;
    }

    fetchLiveData();
    intervalRef.current = setInterval(fetchLiveData, REFRESH_INTERVAL);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [provider, sdkNetwork, contractAddress, contractAddressValid, fetchLiveData]);

  const applyContractAddress = useCallback(() => {
    const next = contractInput.trim();
    setContractAddress(next);
    if (typeof window !== 'undefined') {
      if (next) window.localStorage.setItem(CONTRACT_OVERRIDE_KEY, next);
      else window.localStorage.removeItem(CONTRACT_OVERRIDE_KEY);
    }
    setNotice({ type: 'success', text: next ? 'Contract address updated.' : 'Contract address cleared.' });
  }, [contractInput]);

  const copyContractAddress = useCallback(async () => {
    if (!contractAddress) {
      setNotice({ type: 'error', text: 'No contract address to copy.' });
      return;
    }

    try {
      await navigator.clipboard.writeText(contractAddress);
      setCopiedAddress(true);
      setNotice({ type: 'success', text: 'Contract address copied.' });
      setTimeout(() => setCopiedAddress(false), 1200);
    } catch {
      setNotice({ type: 'error', text: 'Clipboard copy failed.' });
    }
  }, [contractAddress]);

  const syncSnapshot = useCallback(async () => {
    const walletReady = Boolean(
      provider &&
      address &&
      walletBalance &&
      sdkNetwork &&
      onOpnetTestnet &&
      contractAddress &&
      contractAddressValid &&
      (isOpWallet || signer)
    );

    if (!walletReady || !provider || !address || !walletBalance || !sdkNetwork) {
      setNotice({ type: 'error', text: 'Wallet not ready. Connect OP_WALLET on OPNet Testnet first.' });
      return;
    }

    setActionLoading(true);
    try {
      const senderAddress = walletAddress || address.p2tr(sdkNetwork);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contract = getContract<IAlphaRadarContract>(contractAddress, ALPHA_RADAR_ABI, provider as any, sdkNetwork, address as any);
      const callResult = await contract.syncSnapshot();

      if (callResult.revert) {
        setNotice({ type: 'error', text: `syncSnapshot reverted: ${callResult.revert}` });
        return;
      }

      await callResult.sendTransaction({
        signer: (isOpWallet ? null : signer) as any, // eslint-disable-line @typescript-eslint/no-explicit-any
        mldsaSigner: null,
        refundTo: senderAddress,
        sender: senderAddress,
        network: sdkNetwork,
        maximumAllowedSatToSpend: BigInt(walletBalance.confirmed),
        feeRate: 2,
      });

      setNotice({ type: 'success', text: 'Sync transaction sent. Refreshing snapshot...' });
      setTimeout(fetchLiveData, 3000);
    } catch (error) {
      console.error('syncSnapshot failed', error);
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Sync transaction failed.' });
    } finally {
      setActionLoading(false);
    }
  }, [provider, address, walletBalance, sdkNetwork, onOpnetTestnet, contractAddress, contractAddressValid, isOpWallet, signer, walletAddress, fetchLiveData]);

  const filteredSignals = useMemo(() => (
    signals.filter((item) => {
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      if (pairFilter !== 'all' && item.pair !== pairFilter) return false;
      return true;
    })
  ), [signals, levelFilter, pairFilter]);

  const chartSeries = useMemo(() => {
    const points = timeframe === '6h' ? 6 : timeframe === '24h' ? 9 : 12;
    const base = Math.max(30, Math.min(96, Math.round((metrics.momentumScore + metrics.flowScore) / 2)));
    const signalWeight = Math.min(9, filteredSignals.length * 2);

    return Array.from({ length: points }, (_, idx) => {
      const phase = (idx / Math.max(1, points - 1)) * Math.PI * 1.45;
      const swing = Math.round(Math.sin(phase) * (8 + signalWeight / 3));
      const drift = Math.round((idx - points / 2) * 0.8);
      return Math.max(18, Math.min(99, base + swing + drift));
    });
  }, [timeframe, metrics.momentumScore, metrics.flowScore, filteredSignals.length]);

  const runtimeTag = {
    idle: { label: 'Idle', className: 'chip muted-chip' },
    loading: { label: 'Syncing', className: 'chip warn' },
    live: { label: 'Live', className: 'chip success' },
    empty: { label: 'No Rows', className: 'chip warn' },
    invalid: { label: 'Invalid Contract', className: 'chip danger' },
    error: { label: 'RPC/Contract Error', className: 'chip danger' },
  }[runtimeStatus];

  return (
    <div className="app-shell">
      <div className="noise" aria-hidden />
      <header className="topbar">
        <button type="button" className="brand" onClick={() => scrollToSection('hero')}>
          <div className="brand-icon"><Compass size={16} /></div>
          <div>
            <p className="eyebrow">OPNet Intelligence</p>
            <strong>AlphaRadar</strong>
          </div>
        </button>

        <nav className="nav" role="tablist" aria-label="AlphaRadar sections">
          <button type="button" className={activeSection === 'hero' ? 'active' : ''} onClick={() => scrollToSection('hero')}>Overview</button>
          <button type="button" className={activeSection === 'data' ? 'active' : ''} onClick={() => scrollToSection('data')}>Flows</button>
          <button type="button" className={activeSection === 'strategies' ? 'active' : ''} onClick={() => scrollToSection('strategies')}>Strategies</button>
          <button type="button" className={activeSection === 'alerts' ? 'active' : ''} onClick={() => scrollToSection('alerts')}>Alerts</button>
          <button type="button" className={activeSection === 'contract' ? 'active' : ''} onClick={() => scrollToSection('contract')}>Contract</button>
        </nav>

        <div className="toolbar">
          <span className={runtimeTag.className}>{runtimeTag.label}</span>
          {isConnected ? (
            <button type="button" className="wallet-btn" onClick={disconnect}>
              <Wallet size={14} />
              {walletAddress ? `${walletAddress.slice(0, 7)}...${walletAddress.slice(-5)}` : 'Connected'}
            </button>
          ) : (
            <button type="button" className="wallet-btn cta" onClick={openConnectModal}>
              <Zap size={14} /> Connect Wallet
            </button>
          )}
        </div>
      </header>

      <main>
        <section className="hero" id="hero">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
          >
            <p className="eyebrow">Week 2 · The DeFi Signal</p>
            <h1>DeFi signal terminal for OPNet traders.</h1>
            <p className="muted">
              Aggregate flow, risk, and strategy confidence in one command center.
              Built for fast conviction and clean execution.
            </p>
            <div className="hero-cta">
              <button type="button" className="primary" onClick={() => scrollToSection('data')}>
                <CandlestickChart size={16} /> Open Terminal
              </button>
              <button type="button" className="secondary" onClick={() => scrollToSection('alerts')}>
                <CircleAlert size={16} /> View Alerts
              </button>
              <button type="button" className="ghost-btn" onClick={syncSnapshot} disabled={actionLoading}>
                <RefreshCw size={14} className={actionLoading ? 'spin' : ''} />
                {actionLoading ? 'Syncing...' : 'On-chain Sync'}
              </button>
            </div>
            <p className="muted small runtime-note">{runtimeHint}</p>
            <p className="muted tiny">Last sync: {lastSyncAt}</p>
            {notice && (
              <p className={`notice ${notice.type}`}>{notice.text}</p>
            )}
          </motion.div>

          <div className="stats-grid">
            <div className="card mini">
              <p className="eyebrow">Signals</p>
              <h3>{metrics.totalSignals}</h3>
            </div>
            <div className="card mini">
              <p className="eyebrow">High Risk</p>
              <h3>{metrics.highRisk}</h3>
            </div>
            <div className="card mini">
              <p className="eyebrow">Ready Systems</p>
              <h3>{metrics.readyStrategies}</h3>
            </div>
            <div className="card mini">
              <p className="eyebrow">Wallet</p>
              <h3>{walletBalance ? `${(Number(walletBalance.confirmed) / 1e8).toFixed(4)} tBTC` : 'Not linked'}</h3>
            </div>
          </div>
        </section>

        <section className="grid-two">
          <TinyChart values={chartSeries} timeframe={timeframe} />
          <FlowHeatmap intensity={metrics.flowScore} />
        </section>

        <section className="grid-two">
          <StrategyTable readyStrategies={metrics.readyStrategies} />
          <SignalFeed
            signals={filteredSignals}
            pairOptions={PAIRS}
            levelFilter={levelFilter}
            pairFilter={pairFilter}
            timeframe={timeframe}
            onLevelFilterChange={setLevelFilter}
            onPairFilterChange={setPairFilter}
            onTimeframeChange={setTimeframe}
          />
        </section>

        <section className="contract-row" id="contract">
          <div className="card contract-card">
            <div className="chart-head">
              <div>
                <p className="eyebrow">Contract Source</p>
                <h3>Live AlphaRadar Address</h3>
              </div>
              {loading && <span className="chip warn">Refreshing</span>}
            </div>

            <div className="contract-controls">
              <input
                type="text"
                value={contractInput}
                onChange={(event) => setContractInput(event.target.value)}
                placeholder="opt1s..."
                className="contract-input"
              />
              <button type="button" className="ghost-btn" onClick={applyContractAddress}>Apply</button>
              <button type="button" className="ghost-btn" onClick={copyContractAddress}>
                {copiedAddress ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
              </button>
            </div>
            <p className="muted small break">Current: {contractAddress || 'not set'}</p>
            {contractAddress && (
              <a
                className="explorer-link"
                target="_blank"
                rel="noopener"
                href={`https://testnet.opscan.org/account/${contractAddress}`}
              >
                Open in Explorer <ExternalLink size={14} />
              </a>
            )}
          </div>
        </section>

        <section className="footer-cta">
          <div className="card big">
            <div>
              <p className="eyebrow">Next move</p>
              <h3>Turn signals into execution.</h3>
              <p className="muted">Connect OP_WALLET and ship strategy decisions with data-backed confidence.</p>
            </div>
            <div className="stacked">
              <button type="button" className="primary">
                <Shield size={16} /> Export Risk Snapshot
              </button>
              <button type="button" className="secondary">
                <Activity size={16} /> Open Live Session
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-grid">
          <div className="footer-col">
            <p className="eyebrow">Product</p>
            <button type="button" onClick={() => scrollToSection('hero')}>Overview</button>
            <button type="button" onClick={() => scrollToSection('data')}>Flow Terminal</button>
            <button type="button" onClick={() => scrollToSection('contract')}>Contract Panel</button>
          </div>
          <div className="footer-col">
            <p className="eyebrow">Insights</p>
            <button type="button" onClick={() => scrollToSection('strategies')}>Strategy Board</button>
            <button type="button" onClick={() => scrollToSection('alerts')}>Signal Feed</button>
            <span className="muted tiny">Last sync: {lastSyncAt}</span>
          </div>
          <div className="footer-col">
            <p className="eyebrow">Community</p>
            <a href="https://x.com/satescrow" target="_blank" rel="noopener">X / Twitter</a>
            <a href="https://discord.gg/XPKX83yw" target="_blank" rel="noopener">Discord</a>
            <a href="https://t.me/+_oMz2BVklSFhYzY6" target="_blank" rel="noopener">Telegram</a>
          </div>
          <div className="footer-col">
            <p className="eyebrow">Ecosystem</p>
            <a href="https://faucet.opnet.org/" target="_blank" rel="noopener">OPNet Faucet</a>
            <a href="https://opnet.org/" target="_blank" rel="noopener">OPNet</a>
            <span className="muted tiny"><Waves size={12} /> Built on OPNet</span>
          </div>
        </div>
        <div className="footer-line">
          <span><TrendingUp size={14} /> AlphaRadar</span>
          <span>DeFi Signal Stack</span>
        </div>
      </footer>
    </div>
  );
}
