require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 5001;
const JWT_SECRET = process.env.JWT_SECRET;
const MONGO_URI = process.env.MONGO_URI;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required. Add it to .env.");
}
if (!MONGO_URI) {
  throw new Error("MONGO_URI is required. Add it to .env.");
}

app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    passwordHash: { type: String },
    password: { type: String },
    following: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    followers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

const postSchema = new mongoose.Schema(
  {
    content: { type: String, required: true, maxlength: 500 },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    likedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    comments: [
      {
        content: { type: String, required: true, maxlength: 300 },
        author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);
const Post = mongoose.model("Post", postSchema);

function createToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, {
    expiresIn: "7d",
  });
}

function publicUser(user) {
  return { id: user.id, username: user.username };
}

async function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required." });
  }

  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET);
    const user = await User.findById(payload.id);
    if (!user) {
      return res.status(401).json({ error: "Account no longer exists." });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session." });
  }
}

function postForUser(post, user) {
  return {
    id: post.id,
    content: post.content,
    author: publicUser(post.author),
    createdAt: post.createdAt,
    likes: post.likedBy.length,
    likedByMe: post.likedBy.some((id) => id.toString() === user.id),
    comments: post.comments.map((comment) => ({
      id: comment.id,
      content: comment.content,
      author: publicUser(comment.author),
      createdAt: comment.createdAt,
    })),
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", storage: "mongodb" });
});

app.post("/api/register", async (req, res, next) => {
  try {
    const username = typeof req.body.username === "string"
      ? req.body.username.trim()
      : "";
    const password = typeof req.body.password === "string"
      ? req.body.password
      : "";

    if (username.length < 3 || username.length > 20) {
      return res.status(400).json({ error: "Username must be 3-20 characters." });
    }
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      return res.status(400).json({ error: "Username may only contain letters, numbers, and underscores." });
    }
    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({ error: "Password must be 6-72 characters." });
    }

    const existing = await User.findOne({ username: { $regex: `^${username}$`, $options: "i" } });
    if (existing) {
      return res.status(409).json({ error: "Username is already taken." });
    }

    const user = await User.create({
      username,
      passwordHash: await bcrypt.hash(password, 10),
      following: [],
      followers: [],
    });
    return res.status(201).json({
      token: createToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/login", async (req, res, next) => {
  try {
    const username = typeof req.body.username === "string"
      ? req.body.username.trim()
      : "";
    const password = typeof req.body.password === "string"
      ? req.body.password
      : "";
    const user = await User.findOne({ username: { $regex: `^${username}$`, $options: "i" } });

    const passwordHash = user?.passwordHash || user?.password;
    if (!user || !passwordHash || !(await bcrypt.compare(password, passwordHash))) {
      return res.status(401).json({ error: "Invalid username or password." });
    }
    return res.json({
      token: createToken(user),
      user: publicUser(user),
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/me", auth, async (req, res, next) => {
  try {
    const postsCount = await Post.countDocuments({ author: req.user.id });
    res.json({
      user: {
        ...publicUser(req.user),
        followersCount: req.user.followers.length,
        followingCount: req.user.following.length,
        postsCount,
      },
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/users", auth, async (req, res, next) => {
  try {
    const users = await User.find({ _id: { $ne: req.user.id } }).sort({ username: 1 });
    res.json({
      users: users.map((user) => ({
        ...publicUser(user),
        isFollowing: req.user.following.some((id) => id.toString() === user.id),
        followersCount: user.followers.length,
        followingCount: user.following.length,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/users/:id/follow", auth, async (req, res, next) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target || target.id === req.user.id) {
      return res.status(404).json({ error: "User not found." });
    }
    if (!req.user.following.some((id) => id.toString() === target.id)) {
      req.user.following.push(target.id);
      target.followers.push(req.user.id);
      await req.user.save();
      await target.save();
    }
    return res.json({ following: true });
  } catch (error) {
    return next(error);
  }
});

app.delete("/api/users/:id/follow", auth, async (req, res, next) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target || target.id === req.user.id) {
      return res.status(404).json({ error: "User not found." });
    }
    req.user.following = req.user.following.filter(
      (id) => id.toString() !== target.id
    );
    target.followers = target.followers.filter(
      (id) => id.toString() !== req.user.id
    );
    await req.user.save();
    await target.save();
    return res.json({ following: false });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/followers", auth, async (req, res, next) => {
  try {
    const followers = await User.find({ following: req.user.id }).sort({ username: 1 });
    res.json({
      users: followers.map((user) => ({
        ...publicUser(user),
        isFollowing: req.user.following.some((id) => id.toString() === user.id),
      })),
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/users/:id/profile", auth, async (req, res, next) => {
  try {
    const profile = await User.findById(req.params.id);
    if (!profile) {
      return res.status(404).json({ error: "User not found." });
    }

    const [posts, followers, following] = await Promise.all([
      Post.find({ author: profile.id })
        .populate("author", "username")
        .populate("comments.author", "username")
        .sort({ createdAt: -1 }),
      User.find({ following: profile.id }).sort({ username: 1 }),
      User.find({ _id: { $in: profile.following } }).sort({ username: 1 }),
    ]);

    res.json({
      profile: {
        ...publicUser(profile),
        followersCount: followers.length,
        followingCount: following.length,
        postsCount: posts.length,
        isFollowing: req.user.following.some((id) => id.toString() === profile.id),
      },
      followers: followers.map(publicUser),
      following: following.map(publicUser),
      posts: posts.map((post) => postForUser(post, req.user)),
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/posts", auth, async (req, res, next) => {
  try {
    let query = Post.find()
      .populate("author", "username")
      .populate("comments.author", "username")
      .sort({ createdAt: -1 });

    if (req.query.filter === "following") {
      query = query.where("author").in(req.user.following);
    }
    const posts = await query;
    res.json({ posts: posts.map((post) => postForUser(post, req.user)) });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/posts", auth, async (req, res, next) => {
  try {
    const content = typeof req.body.content === "string"
      ? req.body.content.trim()
      : "";
    if (!content || content.length > 500) {
      return res.status(400).json({ error: "Post must be 1-500 characters." });
    }
    const post = await Post.create({
      content,
      author: req.user.id,
      likedBy: [],
      comments: [],
    });
    await post.populate("author", "username");
    return res.status(201).json({ post: postForUser(post, req.user) });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/posts/:id/like", auth, async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id)
      .populate("author", "username")
      .populate("comments.author", "username");
    if (!post) {
      return res.status(404).json({ error: "Post not found." });
    }
    const existing = post.likedBy.findIndex(
      (id) => id.toString() === req.user.id
    );
    if (existing >= 0) {
      post.likedBy.splice(existing, 1);
    } else {
      post.likedBy.push(req.user.id);
    }
    await post.save();
    return res.json({ post: postForUser(post, req.user) });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/posts/:id/comments", auth, async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ error: "Post not found." });
    }
    const content = typeof req.body.content === "string"
      ? req.body.content.trim()
      : "";
    if (!content || content.length > 300) {
      return res.status(400).json({ error: "Comment must be 1-300 characters." });
    }
    post.comments.push({ content, author: req.user.id });
    await post.save();
    await post.populate("author", "username");
    await post.populate("comments.author", "username");
    return res.status(201).json({ post: postForUser(post, req.user) });
  } catch (error) {
    return next(error);
  }
});

app.use((req, res, next) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API route not found." });
  }
  if (req.method !== "GET") {
    return next();
  }
  return res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    const indexes = await User.collection.indexes();
    if (indexes.some((index) => index.name === "email_1")) {
      await User.collection.dropIndex("email_1");
      console.log("Removed legacy email index");
    }
    console.log("MongoDB Connected for CodeAlpha Social");
    app.listen(PORT, () => {
      console.log(`CodeAlpha Social Media app running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exitCode = 1;
  }
}

start();
