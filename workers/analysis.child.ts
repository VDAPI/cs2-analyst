/**
 * One analysis at a time, for the worker that forked this process
 * (src/lib/parsers/analysis-process.ts explains why it is a separate one).
 */
import { PrismaClient } from "@prisma/client";
import type { AnalysisArgs, AnalysisMessage } from "../src/lib/parsers/analysis-process";
import { parseAndPersistDemo } from "../src/lib/parsers/persist-demo";

const prisma = new PrismaClient();
const tell = (message: AnalysisMessage) => void process.send?.(message);

process.on("message", async (args: AnalysisArgs) => {
  try {
    const result = await parseAndPersistDemo(
      prisma,
      { ...args, followUp: false, onMatch: (matchId) => tell({ type: "match", matchId }) },
      (pct) => tell({ type: "progress", pct })
    );
    tell({ type: "done", result, rss: process.memoryUsage.rss() });
  } catch (err) {
    tell({ type: "failed", message: err instanceof Error ? err.message : String(err), rss: process.memoryUsage.rss() });
  }
});

// The worker is done with this process, or is gone itself.
process.on("disconnect", () => process.exit(0));
