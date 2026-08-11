const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
    },

    age: {
      type: Number,
      min: 0,
    },

    gender: {
      type: String,
      trim: true,
    },

    state: {
      type: String,
      trim: true,
    },

    annualIncome: {
      type: Number,
      min: 0,
    },

    occupation: {
      type: String,
      trim: true,
    },

    category: {
      type: String,
      trim: true,
    },

    education: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("User", userSchema);