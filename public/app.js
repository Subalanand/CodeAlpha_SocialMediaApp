const authView = document.querySelector("#auth-view");
const socialView = document.querySelector("#social-view");
const authForm = document.querySelector("#auth-form");
const authError = document.querySelector("#auth-error");
const authTitle = document.querySelector("#auth-title");
const authSubtitle = document.querySelector("#auth-subtitle");
const authSubmit = document.querySelector("#auth-submit");
const usernameInput = document.querySelector("#username");
const passwordInput = document.querySelector("#password");
const currentUser = document.querySelector("#current-user");
const accountAvatar = document.querySelector("#account-avatar");
const profileAvatar = document.querySelector("#profile-avatar");
const profileName = document.querySelector("#profile-name");
const profileCard = document.querySelector("#profile-card");
const profilePosts = document.querySelector("#profile-posts");
const profileFollowers = document.querySelector("#profile-followers");
const composerAvatar = document.querySelector("#composer-avatar");
const followerList = document.querySelector("#follower-list");
const followersCount = document.querySelector("#followers-count");
const profileModal = document.querySelector("#profile-modal");
const profilePanelAvatar = document.querySelector("#profile-panel-avatar");
const profilePanelName = document.querySelector("#profile-panel-name");
const profilePanelPosts = document.querySelector("#profile-panel-posts");
const profilePanelFollowers = document.querySelector("#profile-panel-followers");
const profilePanelFollowing = document.querySelector("#profile-panel-following");
const profileFollowerList = document.querySelector("#profile-follower-list");
const profileFollowingList = document.querySelector("#profile-following-list");
const profileFollow = document.querySelector("#profile-follow");
const profilePostsContainer = document.querySelector("#profile-posts");
const userList = document.querySelector("#user-list");
const userSearch = document.querySelector("#user-search");
const postsContainer = document.querySelector("#posts");
const postForm = document.querySelector("#post-form");
const postContent = document.querySelector("#post-content");
const postCount = document.querySelector("#post-count");
const feedError = document.querySelector("#feed-error");
const toastContainer = document.querySelector("#toast-container");

let authMode = "login";
let token = localStorage.getItem("chatterly_token");
let currentAccount = null;
let feedFilter = "all";
let allUsers = [];
let openProfileId = null;

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function initials(username) {
  return username
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 2)
    .toUpperCase() || "C";
}

function showToast(message, type = "success") {
  const toast = el("div", `toast ${type}`, message);
  toastContainer.append(toast);
  requestAnimationFrame(() => toast.classList.add("show"));
  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 220);
  }, 2600);
}

function showSkeletons() {
  postsContainer.innerHTML = `
    <div class="post-card skeleton-card"><span class="skeleton avatar"></span><span class="skeleton line wide"></span><span class="skeleton line"></span><span class="skeleton line short"></span></div>
    <div class="post-card skeleton-card"><span class="skeleton avatar"></span><span class="skeleton line wide"></span><span class="skeleton line"></span><span class="skeleton line short"></span></div>
  `;
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { ...options, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed.");
  return body;
}

function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.authMode === mode);
  });
  authTitle.textContent = mode === "login" ? "Welcome back" : "Create an account";
  authSubtitle.textContent = mode === "login"
    ? "Log in to see what your community is sharing."
    : "Choose a username and start sharing.";
  authSubmit.textContent = mode === "login" ? "Log in" : "Register";
  passwordInput.autocomplete = mode === "login" ? "current-password" : "new-password";
  authError.textContent = "";
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  authError.textContent = "";
  authSubmit.disabled = true;
  authSubmit.textContent = authMode === "login" ? "Logging in..." : "Registering...";
  try {
    const body = await api(`/api/${authMode}`, {
      method: "POST",
      body: JSON.stringify({
        username: usernameInput.value,
        password: passwordInput.value,
      }),
    });
    token = body.token;
    currentAccount = body.user;
    localStorage.setItem("chatterly_token", token);
    await showSocialView();
    showToast(authMode === "login" ? "Welcome back!" : "Account created!");
  } catch (error) {
    authError.textContent = error.message;
  } finally {
    authSubmit.disabled = false;
    setAuthMode(authMode);
  }
});

document.querySelector("#logout").addEventListener("click", () => {
  token = null;
  currentAccount = null;
  allUsers = [];
  localStorage.removeItem("chatterly_token");
  socialView.classList.add("hidden");
  authView.classList.remove("hidden");
  authForm.reset();
  setAuthMode("login");
});

postContent.addEventListener("input", () => {
  postCount.textContent = `${postContent.value.length} / 500`;
});

postForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  feedError.textContent = "";
  try {
    await api("/api/posts", {
      method: "POST",
      body: JSON.stringify({ content: postContent.value }),
    });
    postForm.reset();
    postCount.textContent = "0 / 500";
    await loadPosts();
    showToast("Post published");
  } catch (error) {
    feedError.textContent = error.message;
  }
});

document.querySelectorAll("[data-feed-filter]").forEach((button) => {
  button.addEventListener("click", async () => {
    feedFilter = button.dataset.feedFilter;
    document.querySelectorAll("[data-feed-filter]").forEach((item) => {
      item.classList.toggle("active", item === button);
    });
    await loadPosts();
  });
});

userSearch.addEventListener("input", () => renderUsers());

async function showSocialView() {
  authView.classList.add("hidden");
  socialView.classList.remove("hidden");
  currentUser.textContent = `@${currentAccount.username}`;
  const avatar = initials(currentAccount.username);
  accountAvatar.textContent = avatar;
  profileAvatar.textContent = avatar;
  profileName.textContent = `@${currentAccount.username}`;
  composerAvatar.textContent = avatar;
  await Promise.all([loadUsers(), loadPosts(), loadProfile(), loadFollowers()]);
}

async function loadProfile() {
  try {
    const body = await api("/api/me");
    profilePosts.textContent = body.user.postsCount;
    profileFollowers.textContent = body.user.followersCount;
    profileName.textContent = `@${body.user.username}`;
  } catch (error) {
    feedError.textContent = error.message;
  }
}

async function loadFollowers() {
  try {
    const body = await api("/api/followers");
    followerList.replaceChildren();
    followersCount.textContent = body.users.length;
    if (!body.users.length) {
      followerList.append(el("p", "empty compact", "No followers yet."));
      return;
    }
    body.users.slice(0, 5).forEach((user) => {
      const row = el("div", "follower-row");
      row.append(
        el("span", "mini-avatar", initials(user.username)),
        el("strong", "", `@${user.username}`)
      );
      row.addEventListener("click", () => openProfile(user.id));
      followerList.append(row);
    });
  } catch (error) {
    feedError.textContent = error.message;
  }
}

async function loadUsers() {
  try {
    allUsers = (await api("/api/users")).users;
    renderUsers();
  } catch (error) {
    feedError.textContent = error.message;
  }
}

function renderUsers() {
  const query = userSearch.value.trim().toLowerCase();
  const filtered = allUsers.filter((user) => user.username.toLowerCase().includes(query));
  userList.replaceChildren();
  if (!filtered.length) {
    userList.append(el("p", "empty compact", "No people found."));
    return;
  }

  filtered.forEach((user) => {
    const row = el("div", "user-row");
    const identity = el("div", "user-identity");
    identity.append(
      el("span", "mini-avatar", initials(user.username)),
      el("strong", "", `@${user.username}`)
    );
    identity.addEventListener("click", () => openProfile(user.id));
    const button = el("button", `follow-button${user.isFollowing ? " following" : ""}`);
    button.textContent = user.isFollowing ? "Following" : "Follow";
    button.addEventListener("click", async (event) => {
      event.stopPropagation();
      button.disabled = true;
      try {
        await api(`/api/users/${user.id}/follow`, {
          method: user.isFollowing ? "DELETE" : "POST",
        });
        await loadUsers();
        if (feedFilter === "following") await loadPosts();
        showToast(user.isFollowing ? "Unfollowed" : "Now following");
      } catch (error) {
        feedError.textContent = error.message;
      }
    });
    row.append(identity, button);
    userList.append(row);
  });
}

async function openProfile(userId) {
  openProfileId = userId;
  profileModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
  profilePanelName.textContent = "Loading profile...";
  profilePostsContainer.replaceChildren();
  try {
    const body = await api(`/api/users/${userId}/profile`);
    const profile = body.profile;
    profilePanelAvatar.textContent = initials(profile.username);
    profilePanelName.textContent = `@${profile.username}`;
    profilePanelPosts.textContent = profile.postsCount;
    profilePanelFollowers.textContent = profile.followersCount;
    profilePanelFollowing.textContent = profile.followingCount;
    profileFollow.hidden = profile.id === currentAccount.id;
    profileFollow.textContent = profile.isFollowing ? "Following" : "Follow";
    profileFollow.classList.toggle("following", profile.isFollowing);
    renderRelations(profileFollowerList, body.followers);
    renderRelations(profileFollowingList, body.following);
    profilePostsContainer.replaceChildren();
    if (!body.posts.length) {
      profilePostsContainer.append(el("p", "empty compact", "No posts yet."));
    } else {
      body.posts.forEach((post) => profilePostsContainer.append(createPost(post)));
    }
  } catch (error) {
    showToast(error.message, "error");
  }
}

function renderRelations(container, users) {
  container.replaceChildren();
  if (!users.length) {
    container.append(el("p", "empty compact", "No one here yet."));
    return;
  }
  users.forEach((user) => {
    const row = el("button", "relation-user");
    row.type = "button";
    row.append(
      el("span", "mini-avatar", initials(user.username)),
      el("strong", "", `@${user.username}`)
    );
    row.addEventListener("click", () => openProfile(user.id));
    container.append(row);
  });
}

function closeProfile() {
  profileModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
  openProfileId = null;
}

document.querySelector("#profile-close").addEventListener("click", closeProfile);
document.querySelector("#profile-backdrop").addEventListener("click", closeProfile);
profileCard.addEventListener("click", () => openProfile(currentAccount.id));

profileFollow.addEventListener("click", async () => {
  if (!openProfileId) return;
  profileFollow.disabled = true;
  try {
    const method = profileFollow.classList.contains("following") ? "DELETE" : "POST";
    await api(`/api/users/${openProfileId}/follow`, { method });
    await Promise.all([loadUsers(), loadFollowers(), loadProfile()]);
    await openProfile(openProfileId);
    showToast(method === "POST" ? "Now following" : "Unfollowed");
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    profileFollow.disabled = false;
  }
});

async function loadPosts() {
  showSkeletons();
  try {
    const query = feedFilter === "following" ? "?filter=following" : "";
    const body = await api(`/api/posts${query}`);
    postsContainer.replaceChildren();
    if (!body.posts.length) {
      const message = feedFilter === "following"
        ? "Follow someone to see their posts here."
        : "No posts yet. Share the first one.";
      postsContainer.append(el("div", "empty", message));
      return;
    }
    body.posts.forEach((post) => postsContainer.append(createPost(post)));
  } catch (error) {
    feedError.textContent = error.message;
  }
}

function createPost(post) {
  const card = el("article", "post-card");
  const head = el("div", "post-head");
  const identity = el("div", "post-identity");
  identity.append(
    el("span", "post-avatar", initials(post.author.username)),
    el("span", "post-author", `@${post.author.username}`)
  );
  identity.addEventListener("click", () => openProfile(post.author.id));
  head.append(
    identity,
    el("time", "post-time", new Date(post.createdAt).toLocaleString())
  );
  card.append(head, el("p", "post-content", post.content));

  const actions = el("div", "post-actions");
  const like = el("button", post.likedByMe ? "liked" : "");
  like.textContent = `${post.likedByMe ? "♥" : "♡"} ${post.likes}`;
  like.addEventListener("click", async () => {
    like.disabled = true;
    try {
      await api(`/api/posts/${post.id}/like`, { method: "POST" });
      await loadPosts();
    } catch (error) {
      feedError.textContent = error.message;
    }
  });
  actions.append(like);
  card.append(actions);

  const comments = el("div", "comments");
  post.comments.forEach((comment) => {
    const item = el("div", "comment");
    item.append(
      el("span", "comment-avatar", initials(comment.author.username)),
      el("strong", "", `@${comment.author.username}`),
      document.createTextNode(comment.content)
    );
    comments.append(item);
  });
  card.append(comments);

  const commentForm = el("form", "comment-form");
  const commentInput = el("input");
  commentInput.type = "text";
  commentInput.maxLength = 300;
  commentInput.placeholder = "Write a comment...";
  commentInput.required = true;
  const commentButton = el("button", "", "Comment");
  commentButton.type = "submit";
  commentForm.append(commentInput, commentButton);
  commentForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    commentButton.disabled = true;
    try {
      await api(`/api/posts/${post.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ content: commentInput.value }),
      });
      await loadPosts();
      showToast("Comment added");
    } catch (error) {
      feedError.textContent = error.message;
    }
  });
  card.append(commentForm);
  return card;
}

async function restoreSession() {
  if (!token) return;
  try {
    currentAccount = (await api("/api/me")).user;
    await showSocialView();
  } catch {
    token = null;
    localStorage.removeItem("chatterly_token");
  }
}

restoreSession();
