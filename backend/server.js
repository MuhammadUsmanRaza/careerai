"use strict";
/**
 * CareerAI API server entry point.
 *
 *   npm start          (production-style)
 *   npm run dev        (restarts on file changes)
 */
const { createApp } = require("./src/app");

const app = createApp(process.env.NODE_ENV || "development");
const { HOST, PORT } = app.locals.config;

app.locals.db.sequelize.authenticate()
  .then(() => {
    // Express 5 passes listen errors (e.g. port already in use) to this callback
    app.listen(PORT, HOST, (err) => {
      if (err) {
        console.error(err.code === "EADDRINUSE"
          ? `Port ${PORT} is already in use. Stop the other server or set PORT in .env.`
          : `Could not start the server: ${err.message}`);
        process.exit(1);
      }
      console.log(`CareerAI API running on http://${HOST}:${PORT}`);
    });
  })
  .catch((err) => {
    console.error(`Could not connect to the database: ${err.message}`);
    console.error("Check the MYSQL_* settings in .env and run `npm run init-db` first.");
    process.exit(1);
  });
