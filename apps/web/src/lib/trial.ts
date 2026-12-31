/** Only the single-file trial supplies the embedded engine. Never enabled by a
 * URL parameter or by localStorage in the installed app. */
export const trialWasm = typeof __CARBON_TRIAL_WASM__ === 'string' ? __CARBON_TRIAL_WASM__ : '';
export const trial = !!trialWasm;
