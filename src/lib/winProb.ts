import type { WinProbModel } from '../types';

/**
 * Computes chasing team's win probability (0..1) client-side
 * using the logistic regression coefficients trained on Cricsheet IPL chases.
 */
export function computeWinProb(
  model: WinProbModel,
  params: {
    runsNeeded: number;
    ballsLeft: number;
    wicketsLost: number;
    runsScored: number;
    ballsBowled: number;
    target: number;
  }
): number {
  const { runsNeeded, ballsLeft, wicketsLost, runsScored, ballsBowled, target } = params;

  if (runsNeeded <= 0) return 1.0;
  if (ballsLeft <= 0 || wicketsLost >= 10) return 0.0;

  const rrr = Math.min(36, (runsNeeded * 6) / ballsLeft);
  const crrModel = (runsScored + target / 20) / ((ballsBowled + 6) / 6);

  const features = [runsNeeded, ballsLeft, wicketsLost, rrr, crrModel];
  let z = model.bias;
  for (let i = 0; i < features.length; i++) {
    const standardized = (features[i] - model.mean[i]) / model.std[i];
    z += standardized * model.weights[i];
  }

  const clampedZ = Math.max(-30, Math.min(30, z));
  return 1 / (1 + Math.exp(-clampedZ));
}
