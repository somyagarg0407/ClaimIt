const User = require("../models/User.model");

const getMyProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password"); // This is another layer of protection so the GET profile endpoint doesn't return the password hash.

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch profile",
      error: error.message,
    });
  }
};

const updateMyProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const {
      age,
      gender,
      state,
      annualIncome,
      occupation,
      category,
      education,
    } = req.body;

    if (age !== undefined) user.age = age;
    if (gender !== undefined) user.gender = gender;
    if (state !== undefined) user.state = state;
    if (annualIncome !== undefined) user.annualIncome = annualIncome;
    if (occupation !== undefined) user.occupation = occupation;
    if (category !== undefined) user.category = category;
    if (education !== undefined) user.education = education;

    await user.save();

    const updatedUser = user.toObject();
    delete updatedUser.password;

    res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to update profile",
      error: error.message,
    });
  }
};

module.exports = {
  getMyProfile,
  updateMyProfile,
};