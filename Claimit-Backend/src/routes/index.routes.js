const express = require("express");
const router = express.Router();

router.use("/users", require("./user.routes"));
router.use("/auth", require("./auth.routes"));
router.use("/schemes", require("./scheme.routes"));
router.use("/saved-schemes", require("./savedScheme.routes"));
router.use("/claims", require("./claim.routes"));

module.exports = router;