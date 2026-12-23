export function getTimestampMs(value) {
  if (value == null) return null;

  let timestamp;
  if (value?.toDate instanceof Function) {
    timestamp = value.toDate().getTime();
  } else if (typeof value?.seconds === "number") {
    timestamp = value.seconds * 1000 + (value.nanoseconds ?? 0) / 1e6;
  } else {
    timestamp = new Date(value).getTime();
  }
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function formatRelativeTime(value) {
  const timestamp = getTimestampMs(value);
  if (timestamp === null) return "just now";

  const seconds = Math.max(0, (Date.now() - timestamp) / 1000);
  if (seconds < 60) return `${Math.floor(seconds)} ${pluralize(seconds, "second")} ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} ${pluralize(seconds / 60, "minute")} ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} ${pluralize(seconds / 3600, "hour")} ago`;
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)} ${pluralize(seconds / 86400, "day")} ago`;
  if (seconds < 31536000) return `${Math.floor(seconds / 2592000)} ${pluralize(seconds / 2592000, "month")} ago`;
  return `${Math.floor(seconds / 31536000)} ${pluralize(seconds / 31536000, "year")} ago`;
}

function pluralize(value, unit) {
  return `${unit}${Math.floor(value) === 1 ? "" : "s"}`;
}
