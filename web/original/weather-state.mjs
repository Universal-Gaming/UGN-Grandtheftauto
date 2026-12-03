export const WEATHER_PROFILES = Object.freeze({
  clear: { clouds: .13, rain: 0, fog: .0007, sunlight: 3.1, ambient: 1.1, wind: 1.5 },
  overcast: { clouds: .78, rain: 0, fog: .0016, sunlight: 1.25, ambient: 1.0, wind: 4 },
  rain: { clouds: .93, rain: .72, fog: .0028, sunlight: .65, ambient: .85, wind: 7 },
  storm: { clouds: 1, rain: 1, fog: .0035, sunlight: .35, ambient: .72, wind: 12 },
  fog: { clouds: .64, rain: 0, fog: .007, sunlight: .9, ambient: .9, wind: 1 }
});
const sequence = ['clear', 'overcast', 'rain', 'storm', 'overcast', 'fog', 'clear'];
const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
const smooth = n => n * n * (3 - 2 * n);

// Solar-time approximation for the configured season and latitude, not a live
// weather feed or a claim of survey-grade astronomical accuracy. x=east,z=south.
export function solarDirection(hour, latitude = 40.7128, dayOfYear = 172) {
  const r = Math.PI / 180, declination = 23.44 * r * Math.sin(2 * Math.PI * (284 + dayOfYear) / 365);
  const angle = (hour - 12) * 15 * r, lat = latitude * r;
  return {
    x: -Math.cos(declination) * Math.sin(angle),
    y: Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(angle),
    z: Math.sin(lat) * Math.cos(declination) * Math.cos(angle) - Math.cos(lat) * Math.sin(declination)
  };
}

export class WeatherClock {
  constructor({ weather = 'clear', hour = 16, dayLengthMinutes = 48, dayCycle = true, weatherCycle = true, weatherPeriod = 180 } = {}) {
    this.hour = ((Number(hour) || 0) % 24 + 24) % 24;
    this.dayLengthMinutes = Math.max(1, dayLengthMinutes);
    this.dayCycle = dayCycle; this.weatherCycle = weatherCycle; this.weatherPeriod = Math.max(10, weatherPeriod);
    this.elapsed = 0; this.weatherElapsed = 0; this.sequenceIndex = 0;
    this.type = Object.hasOwn(WEATHER_PROFILES, weather) ? weather : 'clear';
    this.current = { ...WEATHER_PROFILES[this.type], wetness: ['rain', 'storm'].includes(this.type) ? .8 : 0 };
    this.from = { ...this.current }; this.target = { ...WEATHER_PROFILES[this.type] }; this.progress = 1; this.duration = 12;
  }
  transitionTo(type, duration = 12) {
    if (!Object.hasOwn(WEATHER_PROFILES, type)) throw new RangeError(`Unknown weather: ${type}`);
    if (!Number.isFinite(duration) || duration < 0) throw new RangeError('Weather duration must be nonnegative.');
    this.type = type; this.from = { ...this.current }; this.target = { ...WEATHER_PROFILES[type] };
    this.duration = duration; this.progress = duration ? 0 : 1; this.weatherElapsed = 0;
    if (!duration) Object.assign(this.current, this.target);
    return this.snapshot();
  }
  configure(settings = {}) {
    if (Object.hasOwn(settings, 'hour') && Number.isFinite(Number(settings.hour))) this.hour = ((Number(settings.hour) % 24) + 24) % 24;
    for (const key of ['dayCycle', 'weatherCycle']) if (typeof settings[key] === 'boolean') this[key] = settings[key];
    if (Number.isFinite(Number(settings.dayLengthMinutes))) this.dayLengthMinutes = Math.max(1, Number(settings.dayLengthMinutes));
    if (settings.weather && settings.weather !== this.type) this.transitionTo(settings.weather);
  }
  update(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Weather delta must be finite and nonnegative.');
    this.elapsed += seconds;
    if (this.dayCycle) this.hour = (this.hour + seconds * 24 / (this.dayLengthMinutes * 60)) % 24;
    if (this.weatherCycle) {
      this.weatherElapsed += seconds;
      if (this.weatherElapsed >= this.weatherPeriod) {
        this.sequenceIndex = (this.sequenceIndex + 1) % sequence.length;
        this.transitionTo(sequence[this.sequenceIndex], 24);
      }
    }
    this.progress = Math.min(1, this.progress + seconds / Math.max(.001, this.duration));
    const blend = smooth(this.progress);
    for (const key of Object.keys(this.target)) this.current[key] = this.from[key] + (this.target[key] - this.from[key]) * blend;
    const wetTarget = clamp(this.current.rain * 1.4);
    const rate = wetTarget > this.current.wetness ? .09 : .012;
    this.current.wetness += Math.sign(wetTarget - this.current.wetness) * Math.min(Math.abs(wetTarget - this.current.wetness), seconds * rate);
    return this.snapshot();
  }
  snapshot() {
    const sun = solarDirection(this.hour);
    const daylight = smooth(clamp((sun.y + .055) / .25));
    return { type: this.type, hour: this.hour, elapsed: this.elapsed, transition: this.progress, ...this.current, sun, daylight, night: daylight < .15 };
  }
}
