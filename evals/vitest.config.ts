import { defineConfig } from "vitest/config";
import base from "../vitest.config";

// The eval suite: real model calls, long timeouts, run only on request.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ["evals/run.eval.ts"],
    setupFiles: ["evals/setup.ts"],
    testTimeout: 600_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
