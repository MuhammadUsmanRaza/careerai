/* CareerAI — Chart.js helpers shared by the student and admin dashboards */
(function () {
  "use strict";
  // "Obsidian" palette: violet signature, then bright hues that read well on near-black
  const INK = "#818cf8", EMERALD = "#a78bfa", GRID = "rgba(255, 255, 255, .06)", SURFACE = "#0f0f17";
  const PALETTE = ["#a78bfa", "#60a5fa", "#34d399", "#fbbf24", "#fb7185", "#22d3ee", "#f472b6", "#94a3b8"];

  if (window.Chart) {
    Chart.defaults.font.family = "Geist, system-ui, sans-serif";
    Chart.defaults.color = "#a9a9bf";
    Chart.defaults.borderColor = GRID;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.tooltip.backgroundColor = "#1d1d2b";
    Chart.defaults.plugins.tooltip.borderColor = "rgba(167, 139, 250, .35)";
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 10;
    // Charts draw themselves in smoothly, unless the user asked for reduced motion
    // Only change single settings: replacing Chart.defaults.animation wipes Chart.js internals ("this._fn is not
    // a function" when a chart animates)
    Chart.defaults.animation.duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100;
    Chart.defaults.animation.easing = "easeOutQuart";
  }

  function el(id) {
    const canvas = document.getElementById(id);
    return canvas && window.Chart ? canvas : null;
  }

  function gradient(ctx, area) {
    const g = ctx.createLinearGradient(0, area.top, 0, area.bottom);
    g.addColorStop(0, "rgba(139, 92, 246, .35)");
    g.addColorStop(1, "rgba(139, 92, 246, 0)");
    return g;
  }

  const scoreAxis = { min: 0, max: 100, ticks: { stepSize: 25 }, grid: { color: GRID }, border: { display: false } };

  window.CareerCharts = {
    line(id, labels, values, label) {
      const canvas = el(id); if (!canvas) return;
      new Chart(canvas, {
        type: "line",
        data: { labels, datasets: [{
          label, data: values, borderColor: EMERALD, borderWidth: 2.5, tension: .35, fill: true,
          pointBackgroundColor: (c) => c.dataIndex === values.length - 1 ? "#c4b5fd" : SURFACE,
          pointBorderColor: EMERALD,
          pointBorderWidth: 2, pointRadius: (c) => c.dataIndex === values.length - 1 ? 6 : 4,
          backgroundColor: (c) => c.chart.chartArea ? gradient(c.chart.ctx, c.chart.chartArea) : "transparent",
        }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
                   scales: { y: scoreAxis, x: { grid: { display: false } } } },
      });
    },

    bar(id, labels, values, label, isScore) {
      const canvas = el(id); if (!canvas) return;
      new Chart(canvas, {
        type: "bar",
        data: { labels, datasets: [{ label, data: values, borderRadius: 8, maxBarThickness: 40,
                                      backgroundColor: values.map((_, i) => i === values.length - 1 ? EMERALD : "rgba(129, 140, 248, .42)") }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
                   scales: { y: isScore ? scoreAxis : { beginAtZero: true, ticks: { precision: 0 }, grid: { color: GRID }, border: { display: false } },
                             x: { grid: { display: false } } } },
      });
    },

    doughnut(id, labels, values, colors) {
      const canvas = el(id); if (!canvas) return;
      new Chart(canvas, {
        type: "doughnut",
        data: { labels, datasets: [{ data: values, backgroundColor: colors || PALETTE, borderWidth: 3, borderColor: SURFACE, hoverOffset: 6 }] },
        options: { maintainAspectRatio: false, cutout: "68%",
                   plugins: { legend: { position: "bottom", labels: { boxWidth: 8, padding: 10, font: { size: 11 } } } } },
      });
    },

    radar(id, labels, values, label) {
      const canvas = el(id); if (!canvas) return;
      new Chart(canvas, {
        type: "radar",
        data: { labels, datasets: [{ label, data: values, backgroundColor: "rgba(139, 92, 246, .22)",
                                      borderColor: EMERALD, pointBackgroundColor: EMERALD, borderWidth: 2 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
                   scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, display: false },
                                  pointLabels: { font: { size: 11, weight: "600" } },
                                  grid: { color: GRID }, angleLines: { color: GRID } } } },
      });
    },
  };
})();
