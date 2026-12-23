import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { formatCount } from "./format-count.js";
import { renderPostAvatar } from "./post-avatar.js";
import { formatRelativeTime } from "./relative-time.js";
import {
  collection,
  getCountFromServer,
  getDocs,
  getFirestore,
  getDoc,
  doc,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBCoUU_nUvDyM_m9tcGuYj-qYcmyPFWGTI",
  authDomain: "twottor.firebaseapp.com",
  projectId: "twottor",
  storageBucket: "twottor.firebasestorage.app",
  messagingSenderId: "927372546363",
  appId: "1:927372546363:web:9e28e525b643c507c8a71e",
  measurementId: "G-9LS15S9KYW",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const sidebar = document.querySelector(".sidebar");
const toggle = document.querySelector(".sidebar-toggle");
const accountButton = document.querySelector(".nav-link.user");
const profileMenu = document.getElementById("profile-menu");
const profileMenuSettings = document.getElementById("profile-menu-settings");
const profileMenuLogout = document.getElementById("profile-menu-logout");
const navLinks = [...document.querySelectorAll(".nav-links .nav-link")];
const overviewView = document.getElementById("overview-view");
const contentView = document.getElementById("content-view");
const followersView = document.getElementById("followers-view");
const repliesView = document.getElementById("replies-view");
const replyList = document.getElementById("reply-list");
const replyPagination = document.getElementById("reply-pagination");
const replyReadFilter = document.getElementById("reply-read-filter");
const replyAuthorFilter = document.getElementById("reply-author-filter");
const usernameSpan = document.getElementById("usernameSpan");
const sidebarStudioSummary = document.getElementById("sidebarStudioSummary");
const lastTenDaysViews = document.getElementById("lastTenDaysViews");
const viewsComparison = document.getElementById("viewsComparison");
const viewsDifferenceLabel = document.getElementById("viewsDifference");
const viewsDifferenceIcon = document.getElementById("viewsDifferenceIcon");
const approvalRate = document.getElementById("approvalRate");
const approvalProgress = document.getElementById("approvalProgress");
const approvalFill = document.getElementById("approvalFill");
const approvalLikes = document.getElementById("approvalLikes");
const approvalDislikes = document.getElementById("approvalDislikes");
const topFivePostsList = document.getElementById("top5posts");
const topPostTitle = document.getElementById("topPost");
const topPostDate = document.getElementById("topPostDate");
const topPostViews = document.getElementById("topPostViews");
const topPostLikes = document.getElementById("topPostLikes");
const topPostDislikes = document.getElementById("topPostDislikes");
const audienceFollowers = document.getElementById("audienceFollowers");

const postContainer = document.getElementById("post-container");
const postPagination = document.getElementById("post-pagination");
const followerList = document.getElementById("follower-list");
const followerPagination = document.getElementById("follower-pagination");
const ITEMS_PER_PAGE = 25;
let replyItems = [];
let seenReplyIds = new Set();
let followedUserIds = new Set();
let displayedReplyCount = ITEMS_PER_PAGE;

function getReadReplyId(postId, replyId) {
  return `${postId}_${replyId}`;
}

function renderReplies(resetPagination = false) {
  if (resetPagination) displayedReplyCount = ITEMS_PER_PAGE;
  const selectedReadState = replyReadFilter.dataset.value;
  const followersOnly = replyAuthorFilter.dataset.value === "followers";
  const visibleReplies = replyItems.filter((item) => {
    const isSeen = seenReplyIds.has(item.readId);
    return isSeen === (selectedReadState === "seen")
      && (!followersOnly || followedUserIds.has(item.reply.uid));
  });

  if (!visibleReplies.length) {
    const emptyMessage = replyItems.length === 0
      ? "No replies to your posts yet."
      : selectedReadState === "unseen"
        ? "No unseen replies."
        : "No seen replies match these filters.";
    replyList.innerHTML = `<p class="profile-empty">${emptyMessage}</p>`;
    replyPagination.innerHTML = "";
    return;
  }

  replyList.innerHTML = visibleReplies.slice(0, displayedReplyCount).map(({ post, reply, readId, authorProfile }) => {
    const username = reply.username || reply.userEmail || "User";
    const handle = reply.handle || reply.userEmail?.split("@")[0] || "user";
    const readButton = seenReplyIds.has(readId)
      ? ""
      : `<button class="reply-mark-read" type="button" data-read-reply="${escapeInsightsText(readId)}">
          <i class="fa-regular fa-circle-check" aria-hidden="true"></i> Mark as read
        </button>`;
    return `
      <article class="post">
        <header class="post-header people-row-header">
          ${renderPostAvatar(authorProfile, username)}
          <div class="post-author-identity">
            <strong>${escapeInsightsText(username)} ·</strong>
            <span>@${escapeInsightsText(handle)} · ${formatPostAge(reply.createdAt)}</span>
          </div>
        </header>
        <p class="post-content">${escapeInsightsText(reply.text)}</p>
        <p class="profile-handle">
          <i class="fa-solid fa-reply" aria-hidden="true"></i>
          Replied to your post: “${escapeInsightsText(post.text || "Post text unavailable")}”
        </p>
        ${readButton}
      </article>
    `;
  }).join("");
  replyPagination.innerHTML = visibleReplies.length > displayedReplyCount
    ? '<button class="show-more-posts" type="button">Show more</button>'
    : "";
}

async function loadReplies(user, profile) {
  try {
    followedUserIds = new Set(
      Array.isArray(profile.followers)
        ? profile.followers.filter((uid) => typeof uid === "string")
        : [],
    );
    const [postsSnapshot, readSnapshot] = await Promise.all([
      getDocs(query(collection(db, "posts"), where("uid", "==", user.uid))),
      getDocs(collection(db, "users", user.uid, "readReplies")),
    ]);
    seenReplyIds = new Set(readSnapshot.docs.map((readDocument) => readDocument.id));
    const posts = postsSnapshot.docs.map((postDocument) => ({
      id: postDocument.id,
      ...postDocument.data(),
    }));
    const repliesByPost = await Promise.all(posts.map(async (post) => {
      const repliesSnapshot = await getDocs(
        collection(db, "posts", post.id, "replies"),
      );
      return repliesSnapshot.docs.map((replyDocument) => {
        const reply = replyDocument.data();
        return {
          post,
          reply,
          replyId: replyDocument.id,
          readId: getReadReplyId(post.id, replyDocument.id),
          createdAt: getPostTimestamp(reply.createdAt),
        };
      });
    }));
    const loadedReplies = repliesByPost.flat();
    const replyAuthorIds = [...new Set(
      loadedReplies.map(({ reply }) => reply.uid).filter(Boolean),
    )];
    const replyAuthorSnapshots = await Promise.allSettled(
      replyAuthorIds.map((uid) => getDoc(doc(db, "users", uid))),
    );
    const replyAuthors = new Map();
    replyAuthorSnapshots.forEach((result, index) => {
      if (result.status === "fulfilled" && result.value.exists()) {
        replyAuthors.set(replyAuthorIds[index], result.value.data());
      }
    });
    replyItems = loadedReplies
      .map((item) => ({
        ...item,
        authorProfile: replyAuthors.get(item.reply.uid) ?? item.reply,
      }))
      .sort((first, second) => second.createdAt - first.createdAt);
    renderReplies(true);
  } catch (error) {
    console.error("Unable to load replies:", error);
    replyList.innerHTML =
      '<p class="profile-empty">Unable to load replies. Please try again later.</p>';
  }
}

function setupReplyFilter(filter, trigger, menu) {
  const options = [...menu.querySelectorAll(".app-dropdown-option")];

  trigger.addEventListener("click", () => {
    const isOpen = menu.hidden;
    menu.hidden = !isOpen;
    trigger.setAttribute("aria-expanded", String(isOpen));
  });

  options.forEach((option) => option.addEventListener("click", () => {
    filter.dataset.value = option.dataset.value;
    trigger.querySelector("span").textContent = option.textContent;
    options.forEach((item) => {
      item.setAttribute("aria-selected", String(item === option));
    });
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    renderReplies(true);
  }));

  document.addEventListener("click", (event) => {
    if (!filter.contains(event.target)) {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }
  });
}

setupReplyFilter(
  replyReadFilter,
  document.getElementById("reply-read-trigger"),
  document.getElementById("reply-read-menu"),
);
setupReplyFilter(
  replyAuthorFilter,
  document.getElementById("reply-author-trigger"),
  document.getElementById("reply-author-menu"),
);

replyPagination.addEventListener("click", (event) => {
  if (!event.target.closest(".show-more-posts")) return;
  displayedReplyCount += ITEMS_PER_PAGE;
  renderReplies();
});

replyList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-read-reply]");
  if (!button) return;

  const readId = button.dataset.readReply;
  const item = replyItems.find((replyItem) => replyItem.readId === readId);
  if (!item) return;

  button.disabled = true;
  try {
    await setDoc(doc(db, "users", auth.currentUser.uid, "readReplies", readId), {
      postId: item.post.id,
      replyId: item.replyId,
      readAt: serverTimestamp(),
    });
    seenReplyIds.add(readId);
    renderReplies();
  } catch (error) {
    console.error("Unable to mark reply as read:", error);
    button.disabled = false;
    button.innerHTML = '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Try marking as read again';
  }
});

function closeProfileMenu() {
  profileMenu.classList.remove("is-open");
  accountButton.setAttribute("aria-expanded", "false");
}

accountButton.setAttribute("aria-haspopup", "menu");
accountButton.setAttribute("aria-expanded", "false");
accountButton.addEventListener("click", (event) => {
  event.preventDefault();
  const isOpen = profileMenu.classList.toggle("is-open");
  accountButton.setAttribute("aria-expanded", String(isOpen));
});

profileMenuSettings.addEventListener("click", () => {
  closeProfileMenu();
  window.location.href = "index.html?openSettings=1";
});

profileMenuLogout.addEventListener("click", async () => {
  profileMenuLogout.disabled = true;
  try {
    await signOut(auth);
    window.location.replace("landing.html");
  } catch (error) {
    console.error("Unable to log out:", error);
    profileMenuLogout.disabled = false;
    profileMenuLogout.querySelector("span").textContent = "Unable to log out. Try again";
  }
});

profileMenu.querySelectorAll(".profile-menu-item").forEach((item) => {
  if (item === profileMenuSettings || item === profileMenuLogout) return;
  item.addEventListener("click", closeProfileMenu);
});

document.addEventListener("click", (event) => {
  if (!profileMenu.contains(event.target) && !accountButton.contains(event.target)) {
    closeProfileMenu();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeProfileMenu();
});

function getPublishedAt(createdAt) {
  if (createdAt?.toDate instanceof Function) {
    return createdAt.toDate().getTime();
  }
  if (typeof createdAt?.seconds === "number") {
    return createdAt.seconds * 1000 + (createdAt.nanoseconds ?? 0) / 1e6;
  }
  return new Date(createdAt).getTime();
}

function getPostTimestamp(createdAt) {
  const timestamp = getPublishedAt(createdAt);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function formatPostAge(createdAt) {
  return formatRelativeTime(createdAt);
}

function escapeInsightsText(value) {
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

function renderFollower(follower) {
  const handle = follower.handle ?? follower.email?.split("@")[0] ?? "user";
  return `
    <article class="post follower-account">
      <div class="left"><!-- Left part -->
        ${renderPostAvatar(follower, follower.username)}
        <span>
          ${escapeInsightsText(follower.username)} ·
          <span class="profile-handle" style="margin:0;">@${escapeInsightsText(handle)} · ${follower.totalFollowers} Followers</span>
        </span>
      </div>
      <div class="right"><!-- Right part -->
        <button class="view-profile-button" type="button" data-profile-handle="${escapeInsightsText(handle)}"><i class="fa-solid fa-arrow-up-right-from-square"></i> View Profile</button>
      </div>
    </article>
  `;
}

function updateNavigation() {
  const currentView = window.location.hash || "#overview";
  overviewView.hidden = currentView !== "#overview";
  contentView.hidden = currentView !== "#content";
  followersView.hidden = currentView !== "#followers";
  repliesView.hidden = currentView !== "#replies";
  navLinks.forEach((link) => {
    const isActive = link.hash === currentView;
    link.classList.toggle("active", isActive);
    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

window.addEventListener("hashchange", updateNavigation);
updateNavigation();

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.replace("landing.html");
    return;
  }

  if (usernameSpan) {
    usernameSpan.textContent = user.email ?? "";
  }

  let profile = {};
  if (sidebarStudioSummary) {
    const userSnapshot = await getDoc(doc(db, "users", user.uid));


    if (userSnapshot.exists()) {
      profile = userSnapshot.data();

      const followerIds = Array.isArray(profile.followers)
        ? [...new Set(profile.followers.filter(
          (followerId) => typeof followerId === "string" && followerId.trim(),
        ))]
        : [];
      try {
        const followerSnapshots = [];
        for (let index = 0; index < followerIds.length; index += 10) {
          followerSnapshots.push(...await Promise.all(
            followerIds.slice(index, index + 10).map((followerId) =>
              getDoc(doc(db, "users", followerId)),
            ),
          ));
        }
        const followerAccounts = followerSnapshots
          .filter((followerSnapshot) => followerSnapshot.exists())
          .map((followerSnapshot) => ({
            uid: followerSnapshot.id,
            ...followerSnapshot.data(),
          }));
        const followersWithUsernames = followerAccounts
          .filter((follower) =>
            typeof follower.username === "string" && follower.username.length > 0);
        const initiallyVisibleFollowers = followersWithUsernames.slice(0, ITEMS_PER_PAGE);
        followerList.innerHTML = followersWithUsernames.length
          ? initiallyVisibleFollowers.map(renderFollower).join("")
          : '<p class="profile-empty">No followers yet.</p>';
        followerPagination.innerHTML = followersWithUsernames.length > ITEMS_PER_PAGE
          ? '<button class="show-more-posts" type="button">Show more</button>'
          : "";

        followerList.onclick = (event) => {
          const button = event.target.closest(".view-profile-button");
          if (button) {
            window.location.href = getProfileUrl(button.dataset.profileHandle);
          }
        };

        let displayedFollowerCount = initiallyVisibleFollowers.length;
        const showMoreFollowersButton =
          followerPagination.querySelector(".show-more-posts");
        showMoreFollowersButton?.addEventListener("click", () => {
          showMoreFollowersButton.disabled = true;
          showMoreFollowersButton.textContent = "Loading...";
          const followersToRender = followersWithUsernames.slice(
            displayedFollowerCount,
            displayedFollowerCount + ITEMS_PER_PAGE,
          );
          followerList.innerHTML += followersToRender.map(renderFollower).join("");
          displayedFollowerCount += followersToRender.length;
          if (displayedFollowerCount >= followersWithUsernames.length) {
            showMoreFollowersButton.remove();
          } else {
            showMoreFollowersButton.disabled = false;
            showMoreFollowersButton.textContent = "Show more";
          }
        });
      } catch (error) {
        console.error("Unable to load follower accounts:", error);
        followerList.innerHTML =
          '<p class="profile-empty">Unable to load followers.</p>';
        followerPagination.innerHTML = "";
      }

      document.getElementById("studio-total-views").textContent =
        formatCount(profile.totalViews ?? 0);
      document.getElementById("studio-total-likes").textContent =
        formatCount(profile.totalLikes ?? 0);
      document.getElementById("studio-total-dislikes").textContent =
        formatCount(profile.totalDislikes ?? 0);
      document.getElementById("studio-total-followers").textContent =
        formatCount(profile.totalFollowers ?? 0);

      document.getElementById("totalViews").textContent =
        formatCount(profile.totalViews ?? 0);
      document.getElementById("totalLikes").textContent =
        formatCount(profile.totalLikes ?? 0);
      document.getElementById("totalDislikes").textContent =
        formatCount(profile.totalDislikes ?? 0);
      document.getElementById("totalFollowers").textContent =
        formatCount(profile.totalFollowers ?? 0);
      if (audienceFollowers) {
        audienceFollowers.textContent =
          formatCount(profile.totalFollowers ?? 0);
      }

      const likeCount = Number.isSafeInteger(profile.totalLikes) && profile.totalLikes > 0
        ? profile.totalLikes
        : 0;
      const dislikeCount = Number.isSafeInteger(profile.totalDislikes) && profile.totalDislikes > 0
        ? profile.totalDislikes
        : 0;
      const reactionCount = likeCount + dislikeCount;
      const approvalPercentage = reactionCount
        ? Math.round((likeCount / reactionCount) * 100)
        : 0;

      approvalRate.textContent = reactionCount ? `${approvalPercentage}%` : "—";
      approvalLikes.textContent = formatCount(likeCount);
      approvalDislikes.textContent = formatCount(dislikeCount);
      approvalFill.style.width = `${approvalPercentage}%`;
      approvalProgress.style.backgroundColor = reactionCount
        ? "#dc2626"
        : "var(--secondary-border)";
      approvalProgress.setAttribute("aria-valuenow", String(approvalPercentage));
      approvalProgress.setAttribute(
        "aria-valuetext",
        reactionCount ? `${approvalPercentage}% approval rate` : "No reactions yet",
      );

        try {
          const postsSnapshot = await getDocs(
            query(collection(db, "posts"), where("uid", "==", user.uid)),
          );
          const posts = postsSnapshot.docs
            .map((postDocument) => {
              const post = postDocument.data();
              return { ...post, publishedAt: getPublishedAt(post.createdAt) };
            })
            .filter((post) => Number.isFinite(post.publishedAt))
            .sort((first, second) => first.publishedAt - second.publishedAt);

          console.log(
            "Top 5 posts by views:",
            [...posts]
              .sort((first, second) =>
                (Number.isSafeInteger(second.viewCount) ? second.viewCount : 0)
                  - (Number.isSafeInteger(first.viewCount) ? first.viewCount : 0)
                || second.publishedAt - first.publishedAt)
              .slice(0, 5)
              .map(({ text, viewCount, publishedAt }) => ({
                text,
                views: Number.isSafeInteger(viewCount) ? viewCount : 0,
                publishedAt: new Date(publishedAt).toLocaleString(),
              })),
          );
          const mostViewedPost = [...posts].sort(
            (a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0)
          )[0];
          const topPost = mostViewedPost ?? null;
          if (topPost) {
            topPostTitle.innerHTML = `${topPost.text ?? "Post text unavailable"}`;
            topPostDate.innerHTML = `Posted on ${new Date(topPost.publishedAt).toLocaleString()}`;
            topPostViews.textContent =
              `${formatCount(topPost.viewCount ?? 0)} views`;
            topPostLikes.textContent = formatCount(
              Number.isSafeInteger(topPost.likeCount) ? topPost.likeCount : 0,
            );
            topPostDislikes.textContent = formatCount(
              Number.isSafeInteger(topPost.dislikeCount) ? topPost.dislikeCount : 0,
            );
          }

          for (const post of [...posts]
            .sort((first, second) =>
              (Number.isSafeInteger(second.viewCount) ? second.viewCount : 0)
                - (Number.isSafeInteger(first.viewCount) ? first.viewCount : 0)
              || second.publishedAt - first.publishedAt)
            .slice(0, 5)) {
            topFivePostsList.innerHTML += `
              <div class="top-post">
                <p class="post-text">${post.text}</p>
                <p class="post-views">${formatCount(post.viewCount ?? 0)} views</p>
              </div>
              <div class="progress-container top-post-progress">
                <div class="progress-fill progress-fill--posts" style="height: 100%; width: ${mostViewedPost?.viewCount ? ((post.viewCount ?? 0) / mostViewedPost.viewCount) * 100 : 0}%; background-color: var(--primary); border-radius: 9999px; transition: width 0.4s ease;"></div>
              </div>

            `;
          }
          const now = Date.now();
          const tenDaysInMs = 10 * 86400000;
          const getViewsForPeriod = (start, end) =>
            posts.reduce((total, post) => {
              if (post.publishedAt < start || post.publishedAt >= end) return total;
              return total + (
                Number.isSafeInteger(post.viewCount) && post.viewCount > 0
                  ? post.viewCount
                  : 0
              );
            }, 0);

          const last10DaysViews = getViewsForPeriod(now - tenDaysInMs, now + 1);
          const previous10DaysViews = getViewsForPeriod(now - 2 * tenDaysInMs, now - tenDaysInMs);
          const viewsDifference = last10DaysViews - previous10DaysViews;

          console.log("Post view totals by publication period:", {
            last10DaysViews,
            previous10DaysViews,
            viewsDifference,
          });

          lastTenDaysViews.textContent = formatCount(last10DaysViews);
          const isDarkTheme = document.documentElement.classList.contains("dark-mode");
          viewsComparison.style.color = viewsDifference > 0
            ? (isDarkTheme ? "#5bd995" : "#16834a")
            : viewsDifference < 0
              ? (isDarkTheme ? "#ff777b" : "#c0393b")
              : "var(--secondary)";
          viewsDifferenceIcon.className = viewsDifference > 0
            ? "fa-solid fa-arrow-up"
            : viewsDifference < 0
              ? "fa-solid fa-arrow-down"
              : "fa-solid fa-minus";
          const formattedViewsDifference = formatCount(Math.abs(viewsDifference));
          viewsDifferenceLabel.textContent = viewsDifference > 0
            ? `+${formattedViewsDifference} vs previous 10 days`
            : viewsDifference < 0
              ? `-${formattedViewsDifference} vs previous 10 days`
              : "No change vs previous 10 days";

          const xValues = [];
          const yValues = [];
          let cumulativeViews = 0;
          const firstPublishedAt = posts[0]?.publishedAt;

          posts.forEach((post) => {
            cumulativeViews += Number.isSafeInteger(post.viewCount) && post.viewCount > 0
              ? post.viewCount
              : 0;
            xValues.push((post.publishedAt - firstPublishedAt) / 86400000);
            yValues.push(cumulativeViews);
          });
          const xAxisMax = posts.length
            ? Math.max(
              1,
              xValues[xValues.length - 1],
              (Date.now() - firstPublishedAt) / 86400000,
            )
            : undefined;

          const ctx = document.getElementById("myChart");
          const chartTheme = getComputedStyle(document.documentElement);
          const chartLineColor = chartTheme.getPropertyValue("--primary").trim() || "#1da1f2";
          const chartFillColor =
            `rgb(${chartTheme.getPropertyValue("--primary-rgb").trim()} / 0.14)`;
          const chartBackgroundColor = "#182630";
          const chartTextColor = "#94a3b8";

          new Chart(ctx, {
            type: "scatter",
            data: {
              datasets: [{
                showLine: true,
                fill: true,
                backgroundColor: chartFillColor,
                borderColor: chartLineColor,
                borderWidth: 3,
                tension: 0,
                pointRadius: 4,
                pointHoverRadius: 7,
                pointHitRadius: 12,
                pointBackgroundColor: chartLineColor,
                pointBorderColor: chartBackgroundColor,
                pointBorderWidth: 2,
                data: xValues.map((x, index) => ({
                  x,
                  y: yValues[index],
                  postNumber: index + 1,
                  publishedAt: posts[index].publishedAt,
                  text: posts[index].text || "Post text unavailable",
                  postViews: Number.isSafeInteger(posts[index].viewCount) && posts[index].viewCount > 0
                    ? posts[index].viewCount
                    : 0,
                })),
              }],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              font: { family: "Nunito", size: 12 },
              interaction: { mode: "nearest", intersect: true },
              scales: {
                x: {
                  max: xAxisMax,
                  border: { display: false },
                  grid: { display: false, drawTicks: false },
                  ticks: {
                    color: chartTextColor,
                    padding: 10,
                    maxTicksLimit: 8,
                    callback: (value) => Number.isFinite(firstPublishedAt)
                      ? new Date(
                        firstPublishedAt + Number(value) * 86400000,
                      ).toLocaleDateString(undefined, { day: "numeric", month: "short" })
                      : "",
                  },
                  title: {
                    display: false,
                    color: chartTextColor,
                    font: { family: "Nunito", size: 12, weight: "bold" },
                  },
                },
                y: {
                  beginAtZero: true,
                  border: { display: false },
                  grid: {
                    color: "rgba(148,163,184,0.35)",
                    borderDash: [5, 7],
                    drawTicks: false,
                  },
                  ticks: {
                    color: chartTextColor,
                    padding: 10,
                    maxTicksLimit: 7,
                    callback: (value) => new Intl.NumberFormat(undefined, {
                      notation: "compact",
                      maximumFractionDigits: 1,
                    }).format(value),
                  },
                  title: {
                    display: false,
                    color: chartTextColor,
                    font: { family: "Nunito", size: 12, weight: "bold" },
                  },
                },
              },
              plugins: {
                legend: { display: false },
                title: {
                  display: true,
                  text: "",
                  color: chartTextColor,
                  font: { family: "Nunito", size: 16, weight: "bold" },
                  padding: { bottom: 20 },
                },
                tooltip: {
                  position: "nearest",
                  backgroundColor: chartBackgroundColor,
                  titleColor: "#f8fafc",
                  bodyColor: "#f8fafc",
                  borderColor: chartLineColor,
                  borderWidth: 1,
                  padding: 12,
                  cornerRadius: 10,
                  displayColors: false,
                  caretPadding: 8,
                  boxPadding: 4,
                  titleMarginBottom: 8,
                  bodySpacing: 4,
                  titleFont: { family: "Nunito", size: 14, weight: "bold" },
                  bodyFont: { family: "Nunito", size: 12 },
                  callbacks: {
                    title: (items) => items[0].raw.text,
                    label: (context) => {
                      const { publishedAt, postViews, y } = context.raw;
                      return [
                        `Views: ${postViews.toLocaleString()}`,
                        `Published: ${new Date(publishedAt).toLocaleString()}`,
                        `Cumulative views: ${y.toLocaleString()}`,
                      ];
                    },
                  },
                },
              },
            },
            plugins: [{
              id: "mobileTooltipPlacement",
              afterEvent(chart) {
                const tooltipOptions = chart.options.plugins.tooltip;
                if (!window.matchMedia("(max-width: 640px)").matches) {
                  if (tooltipOptions.yAlign === undefined) return;
                  tooltipOptions.yAlign = undefined;
                  requestAnimationFrame(() => chart.update("none"));
                  return;
                }

                requestAnimationFrame(() => {
                  const activeElement = chart.tooltip?.getActiveElements()[0]?.element;
                  if (!activeElement) return;

                  const pointY = activeElement.tooltipPosition().y;
                  const spaceAbove = pointY;
                  const spaceBelow = chart.height - pointY;
                  const neededSpace = chart.tooltip.height + 16;
                  let yAlign;
                  if (spaceBelow >= neededSpace && spaceBelow > spaceAbove) {
                    yAlign = "top";
                  } else if (spaceAbove >= neededSpace || spaceAbove >= spaceBelow) {
                    yAlign = "bottom";
                  } else {
                    yAlign = "top";
                  }

                  if (tooltipOptions.yAlign !== yAlign) {
                    tooltipOptions.yAlign = yAlign;
                    chart.update("none");
                  }
                });
              },
            }],
          });
        } catch (error) {
          console.error("Unable to load the user's post performance:", error);
        }
    }
    
    try {
      const postsSnapshot = await getCountFromServer(
        query(collection(db, "posts"), where("uid", "==", user.uid)),
      );
      document.getElementById("studio-total-posts").textContent =
        formatCount(postsSnapshot.data().count);
      document.getElementById("totalPosts").textContent =
        formatCount(postsSnapshot.data().count);
    } catch (error) {
      console.error("Unable to load the user's post count:", error);
      document.getElementById("studio-total-posts").textContent = "—";
      document.getElementById("totalPosts").textContent = "—";
    }

    void loadReplies(user, profile);

    try {
      const postsSnapshot = await getDocs(
        query(collection(db, "posts"), where("uid", "==", user.uid)),
      );
      const replyCounts = await Promise.all(
        postsSnapshot.docs.map((postDocument) =>
          getCountFromServer(
            collection(db, "posts", postDocument.id, "replies"),
          ),
        ),
      );
      const replyCount = replyCounts.reduce(
        (total, snapshot) => total + snapshot.data().count,
        0,
      );
      document.getElementById("studio-total-replies").textContent =
        formatCount(replyCount);
      const totalReplies = document.getElementById("totalReplies");
      if (totalReplies) {
        totalReplies.textContent = formatCount(replyCount);
      }
    } catch (error) {
      console.error("Unable to load the user's reply count:", error);
      document.getElementById("studio-total-replies").textContent = "—";
      const totalReplies = document.getElementById("totalReplies");
      if (totalReplies) {
        totalReplies.textContent = "—";
      }
    }
    const postsSnapshot = await getDocs(
      query(collection(db, "posts"), where("uid", "==", user.uid)),
    );

    const allPosts = postsSnapshot.docs
      .map((postDoc) => ({ id: postDoc.id, ...postDoc.data() }))
      .sort((firstPost, secondPost) =>
        getPostTimestamp(secondPost.createdAt) - getPostTimestamp(firstPost.createdAt));

    if (allPosts.length === 0) {
      postContainer.innerHTML = '<p class="profile-empty">No posts yet.</p>';
      return;
    }

    const authorName = profile.username ?? user.displayName ?? user.email ?? "User";
    const authorHandle = profile.handle ?? user.email?.split("@")[0] ?? "user";
    const likedPostIds = new Set(profile.likedPosts ?? []);
    const dislikedPostIds = new Set(profile.dislikedPosts ?? []);
    let displayedPostCount = 0;
    const ownerBadges = authorHandle === "abhay"
      ? ' <i class="fa-solid fa-user-tie profile-badge" aria-label="Owner" title="Owner"></i> <i class="fa-solid fa-code profile-badge" aria-label="Developer" title="Developer"></i>'
      : "";

    postContainer.innerHTML = "";
    postPagination.innerHTML = allPosts.length > ITEMS_PER_PAGE
      ? '<button class="show-more-posts" type="button">Show more</button>'
      : "";

    const renderPost = (post, replies) => {
      const replyCount = replies === null ? "—" : formatCount(replies);
      const dislikes = formatCount(Number.isSafeInteger(post.dislikeCount) ? post.dislikeCount : 0);
      const likes = formatCount(Number.isSafeInteger(post.likeCount) ? post.likeCount : 0);
      const views = formatCount(Number.isSafeInteger(post.viewCount) ? post.viewCount : 0);
      const isDisliked = dislikedPostIds.has(post.id);
      const isLiked = likedPostIds.has(post.id);

      return `
        <article class="post" data-post-id="${escapeInsightsText(post.id)}">
          <header class="post-header people-row-header">
            ${renderPostAvatar(profile, authorName)}
            <div class="post-author-identity">
              <strong>${escapeInsightsText(authorName)}${ownerBadges} ·</strong>
              <span>@${escapeInsightsText(authorHandle)} · ${formatPostAge(post.createdAt)}</span>
            </div>
          </header>
          <p class="post-content">${escapeInsightsText(post.text)}</p>
          <footer class="profile-post-actions">
            <span aria-label="Replies: ${replyCount}" title="Replies: ${replyCount}"><i class="fa-solid fa-reply"></i> ${replyCount}</span>
            <span aria-label="Dislikes: ${dislikes}" title="Dislikes: ${dislikes}"><i class="fa-${isDisliked ? "solid" : "regular"} fa-thumbs-down"></i> ${dislikes}</span>
            <span class="${isLiked ? "is-liked" : ""}" aria-label="Likes: ${likes}" title="Likes: ${likes}"><i class="fa-${isLiked ? "solid" : "regular"} fa-thumbs-up"></i> ${likes}</span>
            <span aria-label="Views: ${views}" title="Views: ${views}"><i class="fa-regular fa-eye"></i> ${views}</span>
          </footer>
        </article>
      `;
    };

    const showMoreButton = postPagination.querySelector(".show-more-posts");
    const renderNextPosts = async () => {
      const postsToRender = allPosts.slice(
        displayedPostCount,
        displayedPostCount + ITEMS_PER_PAGE,
      );
      let replyCounts;
      try {
        const replyCountSnapshots = await Promise.all(
          postsToRender.map((post) =>
            getCountFromServer(collection(db, "posts", post.id, "replies")),
          ),
        );
        replyCounts = replyCountSnapshots.map((snapshot) => snapshot.data().count);
      } catch (error) {
        console.error("Unable to load reply counts for posts:", error);
        replyCounts = postsToRender.map(() => null);
      }

      postContainer.innerHTML += postsToRender
        .map((post, index) => renderPost(post, replyCounts[index]))
        .join("");
      displayedPostCount += postsToRender.length;
      if (displayedPostCount >= allPosts.length) {
        showMoreButton?.remove();
      }
    };

    showMoreButton?.addEventListener("click", async () => {
      showMoreButton.disabled = true;
      showMoreButton.textContent = "Loading...";
      await renderNextPosts();
      if (showMoreButton.isConnected) {
        showMoreButton.disabled = false;
        showMoreButton.textContent = "Show more";
      }
    });

    await renderNextPosts();
  }
});

const THEMES = {
  classic: { dark: false, primary: "#1DA1F2" },
  matrix: { dark: true, primary: "#00d957" },
  fire: { dark: true, primary: "#ff5a1f" },
  "serika-dark": { dark: true, primary: "#e2b714" },
  aurora: { dark: true, primary: "#8b5cf6" },
  github: { dark: false, primary: "#0969da" },
  dracula: { dark: true, primary: "#bd93f9" },
  ocean: { dark: true, primary: "#22d3ee" },
};

const faviconLink = document.querySelector('link[rel="icon"]');
let faviconSvg;

async function updateFavicon(color) {
  if (!faviconSvg) {
    faviconSvg = await fetch("assets/favicon.svg").then((response) => response.text());
  }
  const themedSvg = faviconSvg.replace(/fill="[^"]+"/, 'fill="' + color + '"');
  faviconLink.href = "data:image/svg+xml," + encodeURIComponent(themedSvg);
}

function syncThemeMode(isDarkMode) {
  document.body.classList.toggle("dark-mode", isDarkMode);
  document.documentElement.classList.toggle("dark-mode", isDarkMode);
  toggle.style.backgroundColor = isDarkMode ? "var(--surface-dark)" : "#ffffff";
  toggle.style.borderColor = isDarkMode ? "var(--surface-dark-border)" : "var(--secondary-border)";
}

function applyTheme(themeName) {
  const migratedTheme = themeName === "x" ? "serika-dark" : themeName;
  const selectedTheme = THEMES[migratedTheme] ? migratedTheme : "classic";
  document.documentElement.dataset.theme = selectedTheme;
  localStorage.setItem("theme", selectedTheme);
  syncThemeMode(THEMES[selectedTheme].dark);
  updateFavicon(THEMES[selectedTheme].primary);
}

const savedTheme = localStorage.getItem("theme");
const savedDarkMode = localStorage.getItem("darkMode");
applyTheme(savedTheme || "classic");
if (savedDarkMode === "enabled" || savedDarkMode === "disabled") {
  syncThemeMode(savedDarkMode === "enabled");
}

toggle.addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("collapsed");
  const version = document.getElementById("desktop-version");

  if (version) {
    version.style.display = collapsed ? "none" : "block";
  }

  document.body.classList.toggle("sidebar-collapsed", collapsed);
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
});
