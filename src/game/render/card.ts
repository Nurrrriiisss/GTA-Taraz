// What is known about the graphics card.
// Browsers put the name into a long line, for example
// "ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028A1) Direct3D11 vs_5_0 ps_5_0, D3D11)".

/** The card that draws for this very context. A laptop with two cards may give another context to the other one. */
export function cardOf(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}
/** The name as it stands on the box. */
export function cardName(line: string): string {
  const inside = /^ANGLE \((.*)\)$/.exec(line)?.[1],
    name = inside ? (inside.split(', ')[1] ?? inside) : line;
  return name
    .replace(/^ANGLE Metal Renderer: /, '')
    .replace(/ \(0x[0-9a-f]+\)/i, '')
    .replace(/ (Direct3D|D3D|OpenGL|Vulkan).*$/, '')
    .trim();
}
/** There is no card, the processor draws. */
export const isSoftware = (line: string) => /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(line);
/** The browser speaks to the card through Direct3D, so this is Windows. */
export const isDirect3D = (line: string) => /Direct3D|D3D/.test(line);
/** Part of the processor, with the slow memory of the computer. */
export const isBuiltIn = (line: string) => /Intel(?!.*Arc)|Radeon(\(TM\))? (Vega|Graphics)/i.test(line);

/** 'lost' while it may still come back, 'gone' when it did not, 'back' when the picture is there again. */
export type CardState = 'lost' | 'gone' | 'back';
