import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDocs,
  getFirestore,
  increment,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { notification } from "./notification.js";
import { formatCount } from "./format-count.js";
import { renderPostAvatar } from "./post-avatar.js";

const firebaseConfig = {
    apiKey: "AIzaSyBCoUU_nUvDyM_m9tcGuYj-qYcmyPFWGTI",
    authDomain: "twottor.firebaseapp.com",
    projectId: "twottor",
    storageBucket: "twottor.firebasestorage.app",
    messagingSenderId: "927372546363",
    appId: "1:927372546363:web:9e28e525b643c507c8a71e",
    measurementId: "G-9LS15S9KYW"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const cacheKey = "twottor.leaderboard.users.v2";
let cachedUsers;
let usersRequest;

function readCachedUsers() {
  try {
    const savedUsers = localStorage.getItem(cacheKey);
    if (savedUsers !== null) {
      const parsedUsers = JSON.parse(savedUsers);
      if (Array.isArray(parsedUsers)) cachedUsers = parsedUsers;
    }
  } catch (error) {
    console.warn("Unable to read cached leaderboard users:", error);
  }

  return cachedUsers;
}

function fetchUsers() {
  if (!usersRequest) {
    usersRequest = getDocs(collection(db, "users"))
      .then((snapshot) => snapshot.docs.map((userDoc) => ({
        uid: userDoc.id,
        ...userDoc.data(),
      })))
      .then((users) => {
        cachedUsers = users;
        localStorage.setItem(cacheKey, JSON.stringify(users));
        return users;
      })
      .catch((error) => {
        usersRequest = undefined;
        throw error;
      })
      .finally(() => {
        usersRequest = undefined;
      });
  }

  return usersRequest;
}

async function initializeMissingUserTotals(users) {
  const usersMissingTotals = users.filter((user) =>
    ![user.totalLikes, user.totalDislikes, user.totalViews]
      .every((value) => Number.isSafeInteger(value) && value >= 0),
  );
  if (usersMissingTotals.length === 0) return users;

  const postsSnapshot = await getDocs(collection(db, "posts"));
  const totalsByUser = new Map();
  postsSnapshot.docs.forEach((postDocument) => {
    const post = postDocument.data();
    if (!post.uid) return;

    const totals = totalsByUser.get(post.uid) ?? {
      totalLikes: 0,
      totalDislikes: 0,
      totalViews: 0,
    };
    totals.totalLikes += Number.isSafeInteger(post.likeCount) && post.likeCount > 0 ? post.likeCount : 0;
    totals.totalDislikes += Number.isSafeInteger(post.dislikeCount) && post.dislikeCount > 0 ? post.dislikeCount : 0;
    totals.totalViews += Number.isSafeInteger(post.viewCount) && post.viewCount > 0 ? post.viewCount : 0;
    totalsByUser.set(post.uid, totals);
  });

  const updatedUsers = users.map((user) => {
    if (!usersMissingTotals.some((missingUser) => missingUser.uid === user.uid)) return user;
    return {
      ...user,
      ...(totalsByUser.get(user.uid) ?? { totalLikes: 0, totalDislikes: 0, totalViews: 0 }),
    };
  });

  for (let start = 0; start < usersMissingTotals.length; start += 450) {
    const batch = writeBatch(db);
    usersMissingTotals.slice(start, start + 450).forEach((user) => {
      const updatedUser = updatedUsers.find((candidate) => candidate.uid === user.uid);
      batch.update(doc(db, "users", user.uid), {
        totalLikes: updatedUser.totalLikes,
        totalDislikes: updatedUser.totalDislikes,
        totalViews: updatedUser.totalViews,
      });
    });
    await batch.commit();
  }

  cachedUsers = updatedUsers;
  localStorage.setItem(cacheKey, JSON.stringify(updatedUsers));
  return updatedUsers;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function getProfileUrl(handle) {
  const basePath = location.hostname.endsWith("github.io") ? "/twottor/" : "/";
  return `${basePath}user/${encodeURIComponent(handle || "user")}`;
}

function setLeaderboardFollowState(button, isFollowing, animate = false) {
  button.classList.toggle("is-following", isFollowing);
  button.setAttribute("aria-pressed", String(isFollowing));
  button.querySelector(".profile-follow-label").textContent = isFollowing ? "Following" : "Follow";
  button.querySelector(".profile-follow-icon").innerHTML = isFollowing
    ? '<i class="fa-solid fa-check"></i>'
    : '<i class="fa-solid fa-plus"></i>';
  if (animate) {
    button.classList.remove("is-animating");
    void button.offsetWidth;
    button.classList.add("is-animating");
  }
}

async function saveLeaderboardFollow(person, users, button, followersCountElement) {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (!currentUser) return window.alert("Please log in before following people.");
  if (currentUser.uid === person.uid) return;

  const currentProfile = users.find((user) => user.uid === currentUser.uid) || {};
  const following = new Set(Array.isArray(currentProfile.following) ? currentProfile.following : []);
  const isFollowing = !following.has(person.uid);
  const previousFollowerCount = Number(person.totalFollowers ?? person.followers?.length ?? 0);
  button.disabled = true;
  if (isFollowing) following.add(person.uid); else following.delete(person.uid);
  currentProfile.following = [...following];
  setLeaderboardFollowState(button, isFollowing, true);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "users", currentUser.uid), {
      following: isFollowing ? arrayUnion(person.uid) : arrayRemove(person.uid),
    });
    batch.update(doc(db, "users", person.uid), {
      followers: isFollowing ? arrayUnion(currentUser.uid) : arrayRemove(currentUser.uid),
      totalFollowers: increment(isFollowing ? 1 : -1),
    });
    await batch.commit();
    person.totalFollowers = Math.max(0, previousFollowerCount + (isFollowing ? 1 : -1));
    followersCountElement.querySelector(".people-stat-value").textContent = formatCount(person.totalFollowers);
  } catch (error) {
    if (isFollowing) following.delete(person.uid); else following.add(person.uid);
    currentProfile.following = [...following];
    setLeaderboardFollowState(button, !isFollowing);
    console.error("Unable to save leaderboard follow:", error);
  } finally {
    button.disabled = false;
  }
}

async function printUsersOnLeaderboardEntry() {
  if (window.location.hash !== "#leaderboard") return;
  const leaderboardView = document.getElementById("leaderboard-view");

  try {
    const usersUnsorted = await initializeMissingUserTotals(await fetchUsers());
    await auth.authStateReady();
    const currentUser = auth.currentUser;
    const currentProfile = usersUnsorted.find((user) => user.uid === currentUser?.uid) || {};
    const score = (user) =>
      (user.totalLikes ?? 0) - (user.totalDislikes ?? 0)
      + Math.log1p(user.totalViews ?? 0)
      + (Math.log1p(Number(user.totalFollowers ?? user.followers?.length ?? 0)) * 1.25);
    const users = [...usersUnsorted].sort((a, b) => score(b) - score(a));

    leaderboardView.querySelectorAll(".post").forEach((element) => element.remove());
    users.forEach((user, index) => {
      const userElement = document.createElement("article");
      userElement.classList.add("post", "people-result");
      const totalLikes = Number.isSafeInteger(user.totalLikes) ? user.totalLikes : 0;
      const totalDislikes = Number.isSafeInteger(user.totalDislikes) ? user.totalDislikes : 0;
      const totalViews = Number.isSafeInteger(user.totalViews) ? user.totalViews : 0;
      const totalFollowers = Number.isSafeInteger(user.totalFollowers)
        ? user.totalFollowers
        : (Array.isArray(user.followers) ? user.followers.length : 0);
      const isFollowing = Array.isArray(currentProfile.following) && currentProfile.following.includes(user.uid);
      userElement.innerHTML = `
        <header class="people-row-header">
          ${renderPostAvatar(user, user.username)}
          <div class="people-row-identity">
            <a href="${getProfileUrl(user.handle)}" target="_blank" rel="noopener noreferrer" class="post-header"><strong>#${index + 1} ${escapeHtml(user.username || "User")}
            ${user.handle === "abhay" ? ' <i class="fa-solid fa-user-tie profile-badge" aria-label="Owner" title="Owner"></i>' : ""}
            ${user.handle === "abhay" ? ' <i class="fa-solid fa-code profile-badge" aria-label="Developer" title="Developer"></i>' : ""} · </strong></a>
            <span>@${escapeHtml(user.handle || "user")}</span>
          </div>
          <button class="profile-follow people-follow-button" type="button" aria-pressed="${isFollowing}" ${currentUser?.uid === user.uid ? "disabled" : ""}>
            <span class="profile-follow-icon" aria-hidden="true"><i class="fa-solid fa-${isFollowing ? "check" : "plus"}"></i></span>
            <span class="profile-follow-label">${isFollowing ? "Following" : "Follow"}</span>
          </button>
        </header>
        <div class="leaderboard-stats">
          <span><i class="fa-solid fa-eye" aria-hidden="true"></i> <span class="people-stat-value">${formatCount(totalViews)}</span><span class="people-stat-label">views</span></span>
          <span><i class="fa-solid fa-thumbs-up" aria-hidden="true"></i> <span class="people-stat-value">${formatCount(totalLikes)}</span><span class="people-stat-label">likes</span></span>
          <span><i class="fa-solid fa-thumbs-down" aria-hidden="true"></i> <span class="people-stat-value">${formatCount(totalDislikes)}</span><span class="people-stat-label">dislikes</span></span>
          <span><i class="fa-solid fa-user-group" aria-hidden="true"></i> <span class="people-stat-value">${formatCount(totalFollowers)}</span><span class="people-stat-label">followers</span></span>
        </div>
      `;
      const followButton = userElement.querySelector(".people-follow-button");
      const followersCountElement = userElement.querySelector(".leaderboard-stats > span:last-child");
      followButton.classList.toggle("is-following", isFollowing);
      followButton.addEventListener("click", () => {
        void saveLeaderboardFollow(user, users, followButton, followersCountElement);
      });
      followButton.addEventListener("animationend", () => followButton.classList.remove("is-animating"));
      leaderboardView.append(userElement);
    });
  } catch (error) {
    console.error("Unable to load leaderboard users:", error);
    notification("Unable to load the leaderboard.", "failure");
  }
}

window.addEventListener("hashchange", printUsersOnLeaderboardEntry);
void printUsersOnLeaderboardEntry();
