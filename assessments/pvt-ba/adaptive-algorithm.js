/**
 * PVT-BA Adaptive Algorithm
 *
 * Bayesian sequential decision algorithm based on:
 *   Basner M. "Ultra-short objective alertness assessment: an adaptive
 *   duration version of the 3 minute PVT (PVT-BA) accurately tracks
 *   changes in psychomotor vigilance induced by sleep restriction."
 *   Sleep Advances. 2022;3(1):zpac038.
 *
 * Classifies vigilance performance into HIGH, MEDIUM, or LOW categories.
 * Uses odds-form Bayesian updates (equations 1-5 from the paper) with
 * likelihood ratios computed only for HIGH and LOW; MEDIUM is derived
 * as the residual probability.
 */

export const Classification = Object.freeze({
  HIGH: "HIGH",
  MEDIUM: "MEDIUM",
  LOW: "LOW",
});

/**
 * Likelihood ratios from the PVT-BA paper (Figure 1, Basner 2022).
 * Per the paper, only LRs for HIGH and LOW are used.
 * Rows = 6 time bins (each 30 s within the 3-minute test).
 *
 * LR > 1 means the event is more likely under that category.
 * LR < 1 means the event is less likely under that category.
 *
 * The paper gives these only as a plot. The values were measured from the
 * vector markers of Figure 1 in the published PDF (log axis fitted to its
 * gridlines). They span the ranges stated in the Results:
 *   - LpFS increased LOW likelihood 3-5x, decreased HIGH by 75-85%
 *   - Non-LpFS decreased LOW likelihood by 22-43%, increased HIGH by 22-40%
 *   - LRs during first 30s were closer to 1 (less informative)
 */
export const LIKELIHOOD_RATIOS = [
  // 0-30s (bin 0) — less informative early on
  { lpfs: { HIGH: 0.246, LOW: 3.090 }, nonLpfs: { HIGH: 1.220, LOW: 0.776 } },
  // 30-60s (bin 1)
  { lpfs: { HIGH: 0.161, LOW: 4.436 }, nonLpfs: { HIGH: 1.369, LOW: 0.615 } },
  // 60-90s (bin 2)
  { lpfs: { HIGH: 0.167, LOW: 4.365 }, nonLpfs: { HIGH: 1.403, LOW: 0.586 } },
  // 90-120s (bin 3)
  { lpfs: { HIGH: 0.163, LOW: 4.215 }, nonLpfs: { HIGH: 1.349, LOW: 0.639 } },
  // 120-150s (bin 4)
  { lpfs: { HIGH: 0.165, LOW: 4.419 }, nonLpfs: { HIGH: 1.386, LOW: 0.594 } },
  // 150-180s (bin 5)
  { lpfs: { HIGH: 0.144, LOW: 4.921 }, nonLpfs: { HIGH: 1.397, LOW: 0.574 } },
];

export class AdaptiveAlgorithm {
  constructor(decisionThreshold = 0.99619) {
    this.decisionThreshold = decisionThreshold;
    this.posteriors = { HIGH: 1 / 3, MEDIUM: 1 / 3, LOW: 1 / 3 };
    this.lpfsCount = 0;
    this.trialCount = 0;
    this._classification = null;
    this._stopped = false;
  }

  /**
   * Update posteriors using the odds-form Bayesian approach from the paper.
   *
   * Algorithm per the paper (equations 1-5):
   *  1. Compute prior odds for HIGH and LOW
   *  2. Multiply by LR to get posterior odds
   *  3. Convert back to posterior probability
   *  4. MEDIUM = 1 - HIGH - LOW
   *  5. If cumulative LpFS > 6: set HIGH = 0, rescale MEDIUM and LOW
   *  6. If cumulative LpFS > 16: stop, classify LOW
   *  7. Check decision threshold
   *
   * @param {boolean} isLpfs - whether this trial was a lapse or false start
   * @param {number} timeBin - 0-based time bin index (0-5), clamped to 5
   * @param {boolean} canStop - false while the test must keep running; the
   *   posteriors are still updated, but no decision is taken
   */
  update(isLpfs, timeBin, canStop = true) {
    if (this._stopped) return;

    this.trialCount++;
    if (isLpfs) this.lpfsCount++;

    const bin = Math.min(Math.max(timeBin, 0), 5);
    const lr = LIKELIHOOD_RATIOS[bin][isLpfs ? "lpfs" : "nonLpfs"];

    // Equations 1-2 in one step. The same result as going through the odds,
    // but still defined when a long run has pushed a posterior to 0 or 1.
    const posterior = (prior, ratio) => (prior * ratio) / (prior * ratio + (1 - prior));
    this.posteriors.HIGH = posterior(this.posteriors.HIGH, lr.HIGH);
    this.posteriors.LOW = posterior(this.posteriors.LOW, lr.LOW);

    // Equation 3: MEDIUM is the residual
    this.posteriors.MEDIUM = Math.max(
      0,
      1 - this.posteriors.HIGH - this.posteriors.LOW,
    );

    // Equations 4-5: if cumulative LpFS > 6, HIGH is impossible
    if (this.lpfsCount > 6) {
      this.posteriors.HIGH = 0;
      const medLowSum = this.posteriors.MEDIUM + this.posteriors.LOW;
      if (medLowSum > 0) {
        this.posteriors.MEDIUM = this.posteriors.MEDIUM / medLowSum;
        this.posteriors.LOW = this.posteriors.LOW / medLowSum;
      }
    }

    // If cumulative LpFS > 16, the result can only be LOW
    if (this.lpfsCount > 16) {
      this.posteriors = { HIGH: 0, MEDIUM: 0, LOW: 1 };
      if (canStop) {
        this._classification = Classification.LOW;
        this._stopped = true;
      }
      return;
    }

    if (!canStop) return;

    // Check decision threshold
    for (const cat of [
      Classification.HIGH,
      Classification.MEDIUM,
      Classification.LOW,
    ]) {
      if (this.posteriors[cat] >= this.decisionThreshold) {
        this._classification = cat;
        this._stopped = true;
        return;
      }
    }
  }

  shouldStop() {
    return this._stopped;
  }

  /**
   * Returns the classification. If the algorithm hasn't stopped via
   * threshold, classifies based on raw LpFS count (always correct
   * per the paper since the full 3 min elapsed).
   */
  getClassification() {
    if (this._classification) return this._classification;

    if (this.lpfsCount <= 6) return Classification.HIGH;
    if (this.lpfsCount <= 16) return Classification.MEDIUM;
    return Classification.LOW;
  }

  getPosteriors() {
    return { ...this.posteriors };
  }

  getLpfsCount() {
    return this.lpfsCount;
  }

  getTrialCount() {
    return this.trialCount;
  }

  /**
   * Computes the 0-based time bin for a given elapsed time in ms.
   * Each bin is 30 seconds. Returns 0-5 (clamped).
   */
  static timeBinFromElapsed(elapsedMs) {
    return Math.min(Math.floor(elapsedMs / 30000), 5);
  }
}
