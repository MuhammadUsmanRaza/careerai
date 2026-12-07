/**
 * Chart.js wrapper with CareerAI's "Obsidian" palette (violet signature, bright hues on near-black).
 *   <Chart type="line" labels={[...]} values={[...]} label="Interview score" height={260} />
 * Types: line, bar (isScore for a 0–100 axis), doughnut (optional colors), radar.
 */
import { useEffect, useRef } from "react";
import ChartJS from "chart.js/auto";

const EMERALD = "#a78bfa";
const GRID = "rgba(255, 255, 255, .06)";
const SURFACE = "#0f0f17";
const PALETTE = ["#a78bfa", "#60a5fa", "#34d399", "#fbbf24", "#fb7185", "#22d3ee", "#f472b6", "#94a3b8"];

ChartJS.defaults.font.family = "Geist, system-ui, sans-serif";
ChartJS.defaults.color = "#a9a9bf";
ChartJS.defaults.borderColor = GRID;
ChartJS.defaults.plugins.legend.labels.usePointStyle = true;
Object.assign(ChartJS.defaults.plugins.tooltip, {
  backgroundColor: "#1d1d2b", borderColor: "rgba(167, 139, 250, .35)", borderWidth: 1, padding: 10, cornerRadius: 10,
});
// Only change single settings: replacing ChartJS.defaults.animation wipes Chart.js internals
ChartJS.defaults.animation.duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100;
ChartJS.defaults.animation.easing = "easeOutQuart";

const scoreAxis = { min: 0, max: 100, ticks: { stepSize: 25 }, grid: { color: GRID }, border: { display: false } };

function gradient(ctx, area) {
  const g = ctx.createLinearGradient(0, area.top, 0, area.bottom);
  g.addColorStop(0, "rgba(139, 92, 246, .35)");
  g.addColorStop(1, "rgba(139, 92, 246, 0)");
  return g;
}

function buildConfig({ type, labels, values, label, colors, isScore }) {
  const last = values.length - 1;
  switch (type) {
    case "line":
      return {
        type: "line",
        data: { labels, datasets: [{
          label, data: values, borderColor: EMERALD, borderWidth: 2.5, tension: 0.35, fill: true,
          pointBackgroundColor: (c) => (c.dataIndex === last ? "#c4b5fd" : SURFACE), pointBorderColor: EMERALD,
          pointBorderWidth: 2, pointRadius: (c) => (c.dataIndex === last ? 6 : 4),
          backgroundColor: (c) => (c.chart.chartArea ? gradient(c.chart.ctx, c.chart.chartArea) : "transparent"),
        }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: scoreAxis, x: { grid: { display: false } } } },
      };
    case "bar":
      return {
        type: "bar",
        data: { labels, datasets: [{ label, data: values, borderRadius: 8, maxBarThickness: 40,
          backgroundColor: values.map((_, i) => (i === last ? EMERALD : "rgba(129, 140, 248, .42)")) }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
          scales: { y: isScore ? scoreAxis : { beginAtZero: true, ticks: { precision: 0 }, grid: { color: GRID }, border: { display: false } },
            x: { grid: { display: false } } } },
      };
    case "doughnut":
      return {
        type: "doughnut",
        data: { labels, datasets: [{ data: values, backgroundColor: colors || PALETTE, borderWidth: 3, borderColor: SURFACE, hoverOffset: 6 }] },
        options: { maintainAspectRatio: false, cutout: "68%",
          plugins: { legend: { position: "bottom", labels: { boxWidth: 8, padding: 10, font: { size: 11 } } } } },
      };
    case "radar":
      return {
        type: "radar",
        data: { labels, datasets: [{ label, data: values, backgroundColor: "rgba(139, 92, 246, .22)", borderColor: EMERALD,
          pointBackgroundColor: EMERALD, borderWidth: 2 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
          scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, display: false }, pointLabels: { font: { size: 11, weight: "600" } },
            grid: { color: GRID }, angleLines: { color: GRID } } } },
      };
    default:
      throw new Error(`Unknown chart type ${type}`);
  }
}

export default function Chart({ height = 260, ariaLabel, ...props }) {
  const canvas = useRef(null);
  const key = JSON.stringify(props);
  useEffect(() => {
    const chart = new ChartJS(canvas.current, buildConfig(JSON.parse(key)));
    return () => chart.destroy();
  }, [key]);
  return <div style={{ height }}><canvas ref={canvas} aria-label={ariaLabel} role="img" /></div>;
}
