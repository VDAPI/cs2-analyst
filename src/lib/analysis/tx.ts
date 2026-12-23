/**
 * Options for the transactions that store an analysis. Two analyses in one
 * process take turns on the event loop, and a CPU-heavy step of one (decoding,
 * detectors) can hold the other's open transaction past Prisma's default 5 s,
 * which failed that step.
 */
export const ANALYSIS_TX = { timeout: 60_000, maxWait: 30_000 };
