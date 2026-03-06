import { ABIDataTypes } from '@btc-vision/transaction';
import { BitcoinAbiTypes } from 'opnet';
import type { BaseContractProperties, BitcoinInterfaceAbi, CallResult } from 'opnet';

export type GetMetricsResult = CallResult<{
  totalSignals: bigint;
  highRiskSignals: bigint;
  readyStrategies: bigint;
  momentumScore: bigint;
  flowScore: bigint;
  coverageScore: bigint;
}>;

export type GetSignalsCountResult = CallResult<{ count: bigint }>;

export type GetSignalResult = CallResult<{
  pairId: number;
  signalType: number;
  level: number;
  strength: number;
  updatedAt: bigint;
}>;

export type SyncSnapshotResult = CallResult<Record<string, never>>;

export interface IAlphaRadarContract extends BaseContractProperties {
  getMetrics(): Promise<GetMetricsResult>;
  getSignalsCount(): Promise<GetSignalsCountResult>;
  getSignal(index: bigint): Promise<GetSignalResult>;
  syncSnapshot(): Promise<SyncSnapshotResult>;
}

export const ALPHA_RADAR_ABI: BitcoinInterfaceAbi = [
  {
    name: 'getMetrics',
    constant: true,
    inputs: [],
    outputs: [
      { name: 'totalSignals', type: ABIDataTypes.UINT256 },
      { name: 'highRiskSignals', type: ABIDataTypes.UINT256 },
      { name: 'readyStrategies', type: ABIDataTypes.UINT256 },
      { name: 'momentumScore', type: ABIDataTypes.UINT256 },
      { name: 'flowScore', type: ABIDataTypes.UINT256 },
      { name: 'coverageScore', type: ABIDataTypes.UINT256 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getSignalsCount',
    constant: true,
    inputs: [],
    outputs: [{ name: 'count', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getSignal',
    constant: true,
    inputs: [{ name: 'index', type: ABIDataTypes.UINT256 }],
    outputs: [
      { name: 'pairId', type: ABIDataTypes.UINT8 },
      { name: 'signalType', type: ABIDataTypes.UINT8 },
      { name: 'level', type: ABIDataTypes.UINT8 },
      { name: 'strength', type: ABIDataTypes.UINT8 },
      { name: 'updatedAt', type: ABIDataTypes.UINT256 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'syncSnapshot',
    inputs: [],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
];
