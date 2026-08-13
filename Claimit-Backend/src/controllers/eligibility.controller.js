const {
  getEligibleSchemes,
} = require("../services/eligibility.service");

const getMyEligibleSchemes = async (req, res) => {
  try {
    const result = await getEligibleSchemes(req.user._id);

    return res.status(200).json({
      success: true,
      message: "Eligible schemes fetched successfully.",
      data: result.schemes,
    });
  } catch (error) {
    console.error(error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Internal Server Error.",
    });
  }
};

module.exports = {
  getMyEligibleSchemes,
};