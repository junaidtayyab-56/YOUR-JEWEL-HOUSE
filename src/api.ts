// API entry point used by every page and component.
//
// In this standalone build the "API" is the Supabase service layer in
// src/services/api.ts — same method names and response shapes the UI
// was built against, implemented directly on Supabase (no custom
// backend server). See src/services/api.ts for the full contract.

export { api, type ApiResponse, type ApiResponses } from "./services/api";
