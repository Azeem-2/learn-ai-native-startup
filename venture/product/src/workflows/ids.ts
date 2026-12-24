// Step 19 writes this with colons, but Cloudflare allows only letters, digits, _ and - in a run's ID.
export const closeId = (companyId: string, period: string) => `company_${companyId}_close_${period}`;
export interface IngestParams { companyId: string; documentId: string }
export const ingestId = (p: IngestParams) => `company_${p.companyId}_ingest_${p.documentId}`;
export interface DreamParams { companyId: string; week: string }
export const dreamId = (p: DreamParams) => `company_${p.companyId}_dream_${p.week}`;
