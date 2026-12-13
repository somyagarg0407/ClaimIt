const express = require("express");
const router = express.Router();

router.use("/users", require("./user.routes"));
router.use("/auth", require("./auth.routes"));
router.use("/schemes", require("./scheme.routes"));
router.use("/saved-schemes", require("./savedScheme.routes"));
router.use("/claims", require("./claim.routes"));
router.use("/notifications", require("./notification.routes"));
router.use("/eligibility", require("./eligibility.routes"));
router.use("/ai", require("./ai.routes"));

module.exports = router;