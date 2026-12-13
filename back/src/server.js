require("dotenv").config();

const app = require("./app");
const connectDB = require("./config/db");
const { startNotificationSchedulers } = require("./services/scheduler.service");

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    startNotificationSchedulers();
  });
};

startServer();