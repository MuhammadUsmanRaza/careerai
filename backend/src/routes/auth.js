"use strict";
/** Authentication API: current session, registration, login and logout. */
const { UniqueConstraintError } = require("sequelize");
const { loginRequired } = require("../lib/router");
const { HttpError } = require("../lib/http");
const { LoginForm, RegistrationForm, EDUCATION_LEVELS } = require("../schemas");
const serialize = require("../lib/serialize");

/**
 * In-memory login throttling (brute-force protection). After LOGIN_MAX_ATTEMPTS failures for the
 * same email from the same IP within LOGIN_LOCK_MINUTES, further attempts are refused. Keying on
 * (email, IP) stops guessing without letting an attacker lock a victim out everywhere.
 */
function createThrottle(config) {
  const failures = new Map();
  const windowMs = () => config.LOGIN_LOCK_MINUTES * 60000;
  const key = (email, ip) => `${String(email || "").trim().toLowerCase()}|${ip || "-"}`;
  const prune = (log, now) => { while (log.length && now - log[0] > windowMs()) log.shift(); };
  return {
    secondsLocked(email, ip) {
      const now = Date.now();
      const log = failures.get(key(email, ip)) || [];
      prune(log, now);
      if (log.length >= config.LOGIN_MAX_ATTEMPTS) return Math.floor((windowMs() - (now - log[0])) / 1000) + 1;
      return 0;
    },
    recordFailure(email, ip) {
      const k = key(email, ip);
      failures.set(k, [...(failures.get(k) || []), Date.now()]);
    },
    reset(email, ip) { failures.delete(key(email, ip)); },
    resetAll() { failures.clear(); },
  };
}

module.exports = function authRoutes({ app, router, models, config, ai }) {
  const { route } = router;
  const { User } = models;
  const throttle = createThrottle(config);
  app.locals.loginThrottle = throttle;

  /** Session state for the React app: who is logged in, the CSRF token and app settings. */
  const session = (req, extra = {}) => ({
    ok: true,
    user: serialize.currentUser(req.user),
    csrf_token: req.csrfToken(),
    app: { ai_provider: ai.providerLabel(), education_levels: EDUCATION_LEVELS },
    ...extra,
  });

  route("GET", "/api/auth/me", (req, res) => res.json(session(req)));

  route("POST", "/api/auth/register", async (req, res) => {
    if (req.user) throw new HttpError(409, "You are already logged in.");
    const form = new RegistrationForm(req).check();
    const email = form.email.data.trim().toLowerCase();
    if (await User.findOne({ where: { email } })) {
      form.addError("email", "An account with this email already exists.");
      throw form.failure();
    }
    const user = User.build({ full_name: form.full_name.data.trim(), email, role: User.ROLE_STUDENT });
    user.set_password(form.password.data);
    user.last_login_at = new Date();
    try {
      await user.save();
    } catch (e) {
      if (!(e instanceof UniqueConstraintError)) throw e;  // the same email registered concurrently
      form.addError("email", "An account with this email already exists.");
      throw form.failure();
    }
    await user.reload({ include: [{ association: "skills", include: ["skill"] }] });
    req.login(user);
    return res.status(201).json(session(req, {
      message: "Welcome to CareerAI! Start by completing your profile and adding your skills.",
    }));
  });

  route("POST", "/api/auth/login", async (req, res) => {
    if (req.user) throw new HttpError(409, "You are already logged in.");
    const form = new LoginForm(req).check();
    const email = form.email.data.trim().toLowerCase();
    const ip = req.socket.remoteAddress;
    const wait = throttle.secondsLocked(email, ip);
    if (wait) {
      throw new HttpError(429, `Too many failed login attempts. Please try again in ${Math.floor(wait / 60) + 1} minute(s).`);
    }
    const user = await User.findOne({ where: { email }, include: [{ association: "skills", include: ["skill"] }] });
    if (!user || !user.check_password(form.password.data)) {
      throttle.recordFailure(email, ip);
      throw new HttpError(401, "Invalid email or password.");
    }
    if (!user.is_active) throw new HttpError(403, "This account has been deactivated. Please contact the administrator.");
    throttle.reset(email, ip);
    req.login(user, form.remember.data);
    user.last_login_at = new Date();
    await user.save();
    return res.json(session(req, { message: `Welcome back, ${user.first_name}!` }));
  });

  route("POST", "/api/auth/logout", loginRequired, (req, res) => {
    req.logout();
    return res.json(session(req, { message: "You have been logged out." }));
  });
};
