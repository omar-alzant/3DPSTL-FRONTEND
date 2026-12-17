// Can this browser draw 3D? Bots (Facebook's link-preview crawler…), very old phones and
// computers with graphics acceleration turned off cannot — creating the 3D view there crashes the page.
let ok;
export function hasWebGL() {
  if (ok !== undefined) return ok;
  try {
    const c = document.createElement('canvas');
    const gl = window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
    ok = !!gl;
    // free the test context right away (browsers allow only a few at a time)
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    ok = false;
  }
  return ok;
}
