/**
 * Integration placeholder for the JD/Apply module owned by another team member.
 * Their route is /portal/jobs/:jdId. Until that branch lands, EventModal
 * disables the View JD button rather than linking into a 404.
 */
export const JD_ROUTE_AVAILABLE = false;
export const jdRoute = (jdId) => `/portal/jobs/${jdId}`;
