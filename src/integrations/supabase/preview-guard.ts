// Deployment safety guard. The expected project reference is public, not a key.
// Production uses the unchanged normal environment. Preview fails closed.
export const IA27_STAGING_URL = 'https://xluwgoylroukhqfgbuwa.supabase.co';
export function assertIsolatedPreview(url: string | undefined, buildFlag: string | undefined, runtimeContext?: string) {
  const context = runtimeContext ?? (typeof process !== 'undefined' ? process.env?.CONTEXT : undefined);
  if (buildFlag === 'true' || context === 'deploy-preview') {
    if (url?.replace(/\/$/, '') !== IA27_STAGING_URL) {
      throw new Error('Isolated AuditNexa preview is misconfigured. Refusing to connect to a non-staging database.');
    }
  }
}
