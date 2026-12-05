"use strict";
/** Registration, login and logout. */
const { UniqueConstraintError } = require("sequelize");
const { render, redirect, loginRequired } = require("../lib/router");
const { safeNext } = require("../lib/http");
const { LoginForm, RegistrationForm } = require("../forms");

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

module.exports = function authRoutes({ app, router, models, config }) {
  const { route, urlFor } = router;
  const { User } = models;
  const throttle = createThrottle(config);
  app.locals.loginThrottle = throttle;
  const homeFor = (user) => urlFor(user.is_admin ? "admin.dashboard" : "dashboard.index");

  route(["GET", "POST"], "/auth/register", "auth.register", async (req, res) => {
    if (req.user) return redirect(res, homeFor(req.user));
    const form = new RegistrationForm(req);
    if (form.validate_on_submit()) {
      const email = form.email.data.trim().toLowerCase();
      if (await User.findOne({ where: { email } })) {
        form.email.errors.push("An account with this email already exists.");
      } else {
        const user = User.build({ full_name: form.full_name.data.trim(), email, role: User.ROLE_STUDENT });
        user.set_password(form.password.data);
        user.last_login_at = new Date();
        try {
          await user.save();
        } catch (e) {
          if (!(e instanceof UniqueConstraintError)) throw e;  // the same email registered concurrently
          form.email.errors.push("An account with this email already exists.");
          return render(req, res, "auth/register.html", { form });
        }
        req.login(user);
        req.flash("Welcome to CareerAI! Start by completing your profile and adding your skills.", "success");
        return redirect(res, urlFor("dashboard.profile"));
      }
    }
    return render(req, res, "auth/register.html", { form });
  });

  route(["GET", "POST"], "/auth/login", "auth.login", async (req, res) => {
    if (req.user) return redirect(res, homeFor(req.user));
    const form = new LoginForm(req);
    if (form.validate_on_submit()) {
      const email = form.email.data.trim().toLowerCase();
      const ip = req.socket.remoteAddress;
      const wait = throttle.secondsLocked(email, ip);
      if (wait) {
        req.flash(`Too many failed login attempts. Please try again in ${Math.floor(wait / 60) + 1} minute(s).`, "danger");
        return render(req, res, "auth/login.html", { form }, 429);
      }
      const user = await User.findOne({ where: { email } });
      if (!user || !user.check_password(form.password.data)) {
        throttle.recordFailure(email, ip);
        req.flash("Invalid email or password.", "danger");
      } else if (!user.is_active) {
        req.flash("This account has been deactivated. Please contact the administrator.", "danger");
      } else {
        throttle.reset(email, ip);
        req.login(user, form.remember.data);
        user.last_login_at = new Date();
        await user.save();
        req.flash(`Welcome back, ${user.first_name}!`, "success");
        return redirect(res, safeNext(typeof req.query.next === "string" ? req.query.next : null) || homeFor(user));
      }
    }
    return render(req, res, "auth/login.html", { form });
  });

  route("POST", "/auth/logout", "auth.logout", loginRequired, (req, res) => {
    req.logout();
    req.flash("You have been logged out.", "info");
    return redirect(res, urlFor("auth.login"));
  });
};
