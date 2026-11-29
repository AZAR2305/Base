// Hand-maintained ABIs for external contracts (not generated from our Foundry build).
import { parseAbi } from 'viem';

/** Chainlink Data Feeds V3 (Coinbase tokenized-stock NAV feeds, sequencer uptime feed). */
export const aggregatorV3Abi = parseAbi([
  'function decimals() view returns (uint8)',
  'function description() view returns (string)',
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
]);

/** B20 token precompile — the subset we read. */
export const b20Abi = parseAbi([
  'function multiplier() view returns (uint256)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
]);

/** B20Factory precompile (0xB20f000000000000000000000000000000000000 on Base). */
export const b20FactoryAbi = parseAbi(['function isB20(address token) view returns (bool)']);
