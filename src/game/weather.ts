// Weather that rolls in and out. It dims the light, thickens the haze and loosens the grip.
export type WeatherKind = 'clear' | 'rain' | 'snow' | 'fog' | 'dust';
export const WEATHER: Record<
  WeatherKind,
  { label: string; fog: number; dim: number; grip: number; tint: number }
> = {
  clear: { label: 'Clear', fog: 1, dim: 1, grip: 1, tint: 0xffffff },
  rain: { label: 'Rain', fog: 1.8, dim: 0.62, grip: 0.8, tint: 0x8796a6 },
  snow: { label: 'Snow', fog: 2.1, dim: 0.78, grip: 0.7, tint: 0xd5dde6 },
  fog: { label: 'Fog', fog: 4.6, dim: 0.76, grip: 0.94, tint: 0xc3c8cc },
  dust: { label: 'Dust storm', fog: 4.2, dim: 0.74, grip: 0.92, tint: 0xc99a5e },
};
const order: WeatherKind[] = ['clear', 'snow', 'clear', 'fog', 'clear', 'rain', 'clear', 'dust'];
export function weatherState() {
  return { kind: 'clear' as WeatherKind, next: 1, left: 210, amount: 0, pinned: false };
}
export type Weather = ReturnType<typeof weatherState>;
export function setWeather(w: Weather, kind: WeatherKind, seconds = 240) {
  if (w.kind !== kind) w.amount = 0;
  w.kind = kind;
  w.left = seconds;
}
export function stepWeather(w: Weather, dt: number) {
  w.left -= dt;
  if (w.left < 9) w.amount = Math.max(0, w.amount - dt / 9);
  else w.amount = w.kind === 'clear' ? 0 : Math.min(1, w.amount + dt / 9);
  if (w.left > 0) return;
  setWeather(w, order[w.next % order.length], w.next % 2 ? 150 : 210);
  w.next++;
}
export const gripOf = (w: Weather) => 1 - (1 - WEATHER[w.kind].grip) * w.amount;
