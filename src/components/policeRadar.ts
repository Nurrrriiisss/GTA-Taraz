// A distinct striped crossbar stays legible against dark streets or a light map.
export function drawCheckpoint(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#101825';
  ctx.fillRect(-8, -4, 16, 8);
  ctx.fillStyle = '#ffcb54';
  for (const x of [-7, -2, 3]) {
    ctx.beginPath();
    ctx.moveTo(x, 2.5);
    ctx.lineTo(x + 2, -2.5);
    ctx.lineTo(x + 4.5, -2.5);
    ctx.lineTo(x + 2.5, 2.5);
    ctx.fill();
  }
  ctx.restore();
}
