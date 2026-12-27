// How everything light flies. The air drags a particle along: its own speed fades, and what is left
// is the wind, plus the rising of hot smoke or the falling of a spark. That has an exact solution, so
// a particle is written once at birth and the graphics card knows where it is at any moment. The
// picture is the same at 30, 60 and 144 frames a second, and a living particle costs no upload.

/** Share of its first speed a particle has turned into way after `t` seconds. */
export const glide = (drag: number, t: number) => (drag > 1e-3 ? (1 - Math.exp(-drag * t)) / drag : t);
/** Place along one axis: start, speed at birth, drag, speed of the air. */
export const travel = (from: number, speed: number, drag: number, air: number, t: number) =>
  from + air * t + (speed - air) * glide(drag, t);
/** Speed along one axis. */
export const speedAt = (speed: number, drag: number, air: number, t: number) =>
  air + (speed - air) * Math.exp(-drag * t);
/** Speed at which weight and drag are in balance: `air` for things that fall. */
export const sinking = (gravity: number, drag: number) => -gravity / Math.max(0.05, drag);

/** When something thrown at `speed` upwards comes down to `floor`, or Infinity. */
export function landing(y: number, speed: number, drag: number, air: number, floor: number) {
  if (y <= floor) return speed > 0 ? firstBelow(y + 1e-3, speed, drag, air, floor) : 0;
  return firstBelow(y, speed, drag, air, floor);
}
function firstBelow(y: number, speed: number, drag: number, air: number, floor: number) {
  if (air >= 0 && speed >= 0) return Infinity;
  // Step out until it is below, then close in.
  let a = 0,
    b = 0.05;
  while (travel(y, speed, drag, air, b) > floor) {
    a = b;
    b *= 1.6;
    if (b > 60) return Infinity;
  }
  for (let i = 0; i < 18; i++) {
    const m = (a + b) / 2;
    if (travel(y, speed, drag, air, m) > floor) a = m;
    else b = m;
  }
  return b;
}

export const DRIFT_GLSL = /* glsl */ `
float glide(float drag,float t){return drag>1e-3?(1.-exp(-drag*t))/drag:t;}
vec3 travel(vec3 from,vec3 speed,float drag,vec3 air,float t){return from+air*t+(speed-air)*glide(drag,t);}
vec3 speedAt(vec3 speed,float drag,vec3 air,float t){return air+(speed-air)*exp(-drag*t);}
/** Eddies: neighbours are carried the same way, so a cloud curls instead of trembling. */
vec3 eddy(vec3 p,float t){
  return vec3(sin(p.y*1.31+t*1.13+p.z*.73)+.5*sin(p.z*2.93-t*1.71+p.x),
    .7*(sin(p.z*1.17-t*.97+p.x*.81)+.5*sin(p.x*2.71+t*1.57)),
    sin(p.x*1.23+t*1.07+p.y*.93)+.5*sin(p.y*3.13+t*1.39+p.z));
}`;
