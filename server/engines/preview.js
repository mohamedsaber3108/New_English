// Engines registered with status 'preview' (ENL-ENG-01 follow-up). Shared by the server registry and the admin UI.
// The engines contract (docs/ADMIN_AI_CONTRACT.json $defs.engineStatus) has additionalProperties: false, so the HTTP
// response cannot carry a status field; the admin card keys its "preview" badge on this id list instead of parsing the
// description text. Pure module (no Node APIs) so the browser bundle can import it. tests/engines.test.mjs checks that
// this list and the registered statuses agree.
export const PREVIEW_ENGINE_IDS = Object.freeze([]);
export const isPreviewEngine = id => PREVIEW_ENGINE_IDS.includes(id);
