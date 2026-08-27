const express = require("express");
const cors = require("cors");
const indexRoutes = require("./routes/index.routes");

const app = express();

/*
  Allow the ClaimIt frontend to communicate with the backend
  during local development.

  The frontend runs on port 5173 while the backend runs on
  port 5000, so they are different origins.
*/
app.use(
  cors({
    origin: "http://localhost:5173",
  })
);

app.use(express.json());

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to the API",
  });
});

app.use("/api", indexRoutes);

module.exports = app;