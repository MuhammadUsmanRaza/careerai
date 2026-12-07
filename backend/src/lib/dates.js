"use strict";
/** Date formatting used for chart labels (stored times are UTC; the React app shows local time). */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");

/** strftime subset (%d %b %Y %H %M %S %m %y), in UTC. */
function strftime(d, fmt) {
  return fmt.replace(/%([dbYHMSmy])/g, (_, c) => ({
    d: pad(d.getUTCDate()), b: MONTHS[d.getUTCMonth()], Y: d.getUTCFullYear(), H: pad(d.getUTCHours()),
    M: pad(d.getUTCMinutes()), S: pad(d.getUTCSeconds()), m: pad(d.getUTCMonth() + 1), y: String(d.getUTCFullYear()).slice(2),
  })[c]);
}

module.exports = { strftime };
