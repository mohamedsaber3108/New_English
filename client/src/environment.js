// One environment rule for the console's environment bar (ADM-5, client/src/adminShell.js) and for usage-event
// traffic (ADM-11, server/events.js trafficOf). Pure, no imports, so the server can import it too (as it does data.js).
// The name is APP_ENV when set (it names the copy, e.g. staging), else NODE_ENV, else development. Only the known test
// copies are not production; every other name (production, prod, live, eu-1 ...) is production, because it may hold
// real data.
export const TEST_COPIES = ['development', 'test', 'staging', 'local'];
export const environmentName = (env = {}) => String(env.APP_ENV || env.NODE_ENV || 'development').toLowerCase();
export const isProduction = name => !TEST_COPIES.includes(String(name || 'development').toLowerCase());
