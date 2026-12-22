// Whether this computer has a graphics card to draw with. Without one the browser draws 3D on the
// processor, which slows everything else down, so Relay shows a flat globe and pictures of people.
let has
export function graphicsCard() {
  if (has != null) return has
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return has = false
  const info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return has = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)
}
