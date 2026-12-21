function escapeAttribute(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export function renderPostAvatar(profile, name) {
  const photoURL = typeof profile?.photoURL === "string" ? profile.photoURL.trim() : "";
  if (/^https?:\/\//i.test(photoURL)) {
    return `<img class="post-avatar post-avatar-image" src="${escapeAttribute(photoURL)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
  }

  const initial = String(name ?? "").trim().charAt(0).toUpperCase() || "U";
  return `<span class="post-avatar" aria-hidden="true">${escapeAttribute(initial)}</span>`;
}
