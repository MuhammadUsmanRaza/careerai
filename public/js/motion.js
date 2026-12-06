/* CareerAI — motion helpers: scroll reveal, count-up numbers, card spotlight, glass top bar.
   All of it is progressive: without JavaScript (or with reduced motion) the page is complete and static. */
(function () {
  "use strict";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Glass top bar once the page scrolls
  const topbar = document.querySelector(".topbar");
  if (topbar) {
    const onScroll = function () { topbar.classList.toggle("scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // Spotlight that follows the pointer on interactive cards
  document.querySelectorAll(".tile, .qa, .steps .step, a.card, .card.hover-lift, .stat-card, .stats-strip .stat")
    .forEach(function (el) {
      el.setAttribute("data-spotlight", "");
      el.addEventListener("pointermove", function (e) {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", (e.clientX - r.left) + "px");
        el.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });

  if (reduce) return;

  // Count-up for big numbers ("82", "4", "100%"); the final value is already in the HTML
  function countUp(el) {
    const node = Array.prototype.find.call(el.childNodes, function (n) {
      return n.nodeType === 3 && /\d/.test(n.textContent);
    });
    if (!node) return;
    const m = node.textContent.match(/^(\s*)(\d{1,6})(.*)$/s);
    if (!m) return;
    const target = parseInt(m[2], 10);
    if (!target) return;
    const start = performance.now(), duration = 1100;
    node.textContent = m[1] + "0" + m[3];
    (function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      node.textContent = m[1] + Math.round(target * eased) + m[3];
      if (t < 1) requestAnimationFrame(frame);
    })(start);
  }
  const COUNTERS = ".stats-strip .stat-v, .stat-card .stat-value, .hero-trust b, .mock-kpi b, .score-ring .score-text strong, .completion-ring span, [data-count]";
  const counters = document.querySelectorAll(COUNTERS);

  // Scroll reveal: only content BELOW the fold is hidden first, so nothing on screen ever flickers
  const candidates = document.querySelectorAll(
    ".section-head, .bento .tile, .steps .step, .cta-band, .footer, .product, " +
    ".content > .row > [class*='col'] > .card, .content > .card, .content > section, .content > nav, .content > .row > [class*='col'], " +
    ".activity-item, .roadmap-item"
  );
  const fold = window.innerHeight; // anything even partly on screen at load is never hidden
  const io = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      io.unobserve(el);
      el.classList.add("in");
      el.querySelectorAll(COUNTERS).forEach(countUp);
      // Drop the classes after the transition so no transform lingers (fixed children, sticky, etc.)
      setTimeout(function () { el.classList.remove("reveal", "in"); el.style.removeProperty("--reveal-delay"); }, 1400);
    });
  }, { rootMargin: "0px 0px -4% 0px", threshold: 0.06 }) : null;

  const seen = new Set();
  candidates.forEach(function (el) {
    if (seen.has(el)) return;
    // Skip nested candidates: the outer one already animates them
    for (let p = el.parentElement; p; p = p.parentElement) { if (seen.has(p)) return; }
    seen.add(el);
    if (!io || el.getBoundingClientRect().top < fold) return;
    const siblings = Array.prototype.filter.call(el.parentElement ? el.parentElement.children : [], function (s) {
      return s.matches && s.matches(el.tagName.toLowerCase());
    });
    const index = Math.max(0, siblings.indexOf(el));
    el.style.setProperty("--reveal-delay", ((index % 4) * 0.08) + "s");
    el.classList.add("reveal");
    io.observe(el);
  });

  // Numbers already on screen count up now; hidden ones count when revealed
  counters.forEach(function (el) {
    if (!el.closest(".reveal")) countUp(el);
  });
})();
