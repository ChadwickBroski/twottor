const countUnits = [
  { value: 1e12, suffix: "T" },
  { value: 1e9, suffix: "B" },
  { value: 1e6, suffix: "M" },
  { value: 1e3, suffix: "K" },
];

export function formatCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count)) return "0";
  if (count < 1e3) return String(Math.trunc(count));

  let unitIndex = countUnits.findIndex((unit) => count >= unit.value);
  let scaledCount = count / countUnits[unitIndex].value;
  let roundedCount = Math.round(scaledCount * 10) / 10;

  if (roundedCount >= 1e3 && unitIndex > 0) {
    unitIndex -= 1;
    scaledCount = count / countUnits[unitIndex].value;
    roundedCount = Math.round(scaledCount * 10) / 10;
  }

  const displayCount = Number.isInteger(roundedCount)
    ? roundedCount.toFixed(0)
    : roundedCount.toFixed(1);
  return `${displayCount}${countUnits[unitIndex].suffix}`;
}
