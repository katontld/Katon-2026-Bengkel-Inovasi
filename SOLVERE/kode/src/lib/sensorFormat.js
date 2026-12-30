const SENSOR_DECIMALS = {
  ph: 2,
  tds: 0,
  turbidity: 1,
  temperature: 1,
};

export function getSensorDecimals(sensor) {
  return SENSOR_DECIMALS[sensor] ?? 2;
}

export function formatSensorValue(sensor, value, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback;
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return fallback;
  return numericValue.toFixed(getSensorDecimals(sensor));
}
