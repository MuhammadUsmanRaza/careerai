/* CareerAI — Chart.js helpers shared by the student and admin dashboards */
(function () {
  "use strict";
  // "Ink & Ivory" palette: ink, emerald, then muted hues of equal weight
  const INK = "#151e2f", EMERALD = "#1f6a4f", GRID = "#ebe6dc";
  const PALETTE = [INK, EMERALD, "#266186", "#a8712a", "#a24f49", "#d6b174", "#6b8f80", "#a39e94"];

  if (window.Chart) {
    Chart.defaults.font.family = "Geist, system-ui, sans-serif";
    Chart.defaults.color = "#4e5664";
    Chart.defaults.borderColor = GRID;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
  }

  function el(id) {
    const canvas = document.getElementById(id);
    return canvas && window.Chart ? canvas : null;
  }

  function gradient(ctx, area) {
    const g = ctx.createLinearGradient(0, area.top, 0, area.bottom);
    g.addColorStop(0, "rgba(31, 106, 79, .16)");
    g.addColorStop(1, "rgba(31, 106, 79, 0)");
    return g;
  }

  const scoreAxis = { min: 0, max: 100, ticks: { stepSize: 25 }, grid: { color: GRID }, border: { display: false } };

  window.CareerCharts = {
    line(id, labels, values, label) {
      const canvas = el(id); if (!canvas) return;
      new Chart(canvas, {
        type: "line",
        data: { labels, datasets: [{
          label, data: values, borderColor: INK, borderWidth: 2, tension: .3, fill: true,
          pointBackgroundColor: (c) => c.dataIndex === values.length - 1 ? EMERALD : "#fefcf9",
          pointBorderColor: (c) => c.dataIndex === values.length - 1 ? EMERALD : INK,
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
                                      backgroundColor: values.map((_, i) => i === values.length - 1 ? EMERALD : INK) }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
                   scales: { y: isScore ? scoreAxis : { beginAtZero: true, ticks: { precision: 0 }, grid: { color: GRID }, border: { display: false } },
                             x: { grid: { display: false } } } },
      });
    },

    doughnut(id, labels, values, colors) {
      const canvas = el(id); if (!canvas) return;
      new Chart(canvas, {
        type: "doughnut",
        data: { labels, datasets: [{ data: values, backgroundColor: colors || PALETTE, borderWidth: 2, borderColor: "#fefcf9", hoverOffset: 6 }] },
        options: { maintainAspectRatio: false, cutout: "68%",
                   plugins: { legend: { position: "bottom", labels: { boxWidth: 8, padding: 10, font: { size: 11 } } } } },
      });
    },

    radar(id, labels, values, label) {
      const canvas = el(id); if (!canvas) return;
      new Chart(canvas, {
        type: "radar",
        data: { labels, datasets: [{ label, data: values, backgroundColor: "rgba(31, 106, 79, .14)",
                                      borderColor: EMERALD, pointBackgroundColor: EMERALD, borderWidth: 2 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
                   scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, display: false },
                                  pointLabels: { font: { size: 11, weight: "600" } },
                                  grid: { color: GRID }, angleLines: { color: GRID } } } },
      });
    },
  };
})();
