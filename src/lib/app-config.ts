/** Public, non-secret settings that static pages may read at build time. */
export function appName(): string {
  return process.env.APP_NAME?.trim() || "إحياء";
}
