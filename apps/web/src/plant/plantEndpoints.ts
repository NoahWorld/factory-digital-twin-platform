// Test ports are selected at build time only. A query string cannot redirect
// a normal page to a different model, host or command service.
export const rehearsal=import.meta.env.MODE==="smt-rehearsal";
export const plantOrigin=rehearsal?"http://127.0.0.1:5174":"http://127.0.0.1:5173";
export const plantApi=rehearsal?"http://127.0.0.1:18871/v1/":"http://127.0.0.1:18861/v1/";
export const videoIdentity=rehearsal?"http://127.0.0.1:18872/v1/video":"http://127.0.0.1:18862/v1/video";
export const videoWhep=rehearsal?"http://127.0.0.1:8899/plant/whep":"http://127.0.0.1:8889/plant/whep";
