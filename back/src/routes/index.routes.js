const express = require("express");
const router = express.Router();

router.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

router.use("/users", require("./user.routes"));
router.use("/auth", require("./auth.routes"));
router.use("/schemes", require("./scheme.routes"));
router.use("/saved-schemes", require("./savedScheme.routes"));
router.use("/claims", require("./claim.routes"));
router.use("/notifications", require("./notification.routes"));
router.use("/eligibility", require("./eligibility.routes"));
router.use("/ai", require("./ai.routes"));
router.use("/contact", require("./contact.routes"));

module.exports = router;