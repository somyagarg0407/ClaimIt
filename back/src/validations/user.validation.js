const validateUserProfile = (req, res, next) => {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({
      success: false,
      code: "INVALID_REQUEST_BODY",
      message: "Request body must be a valid JSON object.",
    });
  }

  const allowedFields = [
    "fullName",
    "email",
    "age",
    "gender",
    "state",
    "annualIncome",
    "occupation",
    "category",
    "education",
    "residenceType",
    "isBpl",
    "isMinority",
    "hasDisability",
    "disabilityPercentage",
    "mobile",
    "language",
    "interestedCategories",
    "currentPassword",
    "googleCredential",
  ];

  const receivedFields = Object.keys(req.body); // Get the fields received in the request body

  const invalidFields = receivedFields.filter(
    (field) => !allowedFields.includes(field)
  );

  if (invalidFields.length > 0) {
    return res.status(400).json({
      success: false,
      message: "Invalid profile fields",
      fields: invalidFields,
    });
  }

  const {
    fullName,
    email,
    age,
    gender,
    state,
    annualIncome,
    occupation,
    category,
    education,
    residenceType,
    isBpl,
    isMinority,
    hasDisability,
    disabilityPercentage,
    mobile,
    language,
    interestedCategories,
    currentPassword,
    googleCredential,
  } = req.body;

  if (
    currentPassword !== undefined &&
    (typeof currentPassword !== "string" || currentPassword.length > 128)
  ) {
    return res.status(400).json({
      success: false,
      code: "INVALID_REAUTH_INPUT",
      message: "Current password must be a valid string (up to 128 characters).",
    });
  }

  if (
    googleCredential !== undefined &&
    (typeof googleCredential !== "string" || googleCredential.length > 8192)
  ) {
    return res.status(400).json({
      success: false,
      code: "INVALID_REAUTH_INPUT",
      message: "Google verification token must be a valid string.",
    });
  }

  if (
    fullName !== undefined &&
    (typeof fullName !== "string" ||
      fullName.trim().length === 0 ||
      fullName.trim().length > 120)
  ) {
    return res.status(400).json({
      success: false,
      message: "Full name must be a non-empty string (up to 120 characters)",
    });
  }

  if (
    email !== undefined &&
    (typeof email !== "string" ||
      email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
  ) {
    return res.status(400).json({
      success: false,
      message: "Email must be a valid email address",
    });
  }

  if (
    age !== undefined &&
    (typeof age !== "number" || !Number.isFinite(age) || age < 0 || age > 120)
  ) {
    return res.status(400).json({
      success: false,
      message: "Age must be a number between 0 and 120",
    });
  }

  if (
    annualIncome !== undefined &&
    (typeof annualIncome !== "number" || !Number.isFinite(annualIncome) || annualIncome < 0)
  ) {
    return res.status(400).json({
      success: false,
      message: "Annual income must be a non-negative number",
    });
  }

  const stringFields = {
    gender,
    state,
    occupation,
    category,
    education,
    residenceType,
    mobile,
    language,
  };

  for (const [field, value] of Object.entries(stringFields)) {
    if (field === "residenceType" && value === null) continue;
    if (value !== undefined && typeof value !== "string") {
      return res.status(400).json({
        success: false,
        message: `${field} must be a string`,
      });
    }
    if (typeof value === "string" && value.length > 120) {
      return res.status(400).json({
        success: false,
        message: `${field} must be 120 characters or fewer`,
      });
    }
  }

  if (
    residenceType !== undefined &&
    residenceType !== null &&
    residenceType !== "" &&
    !["Rural", "Urban"].includes(residenceType)
  ) {
    return res.status(400).json({
      success: false,
      message: "residenceType must be Rural or Urban",
    });
  }

  for (const [flagName, flagVal] of Object.entries({ isBpl, isMinority, hasDisability })) {
    if (flagVal !== undefined && typeof flagVal !== "boolean") {
      return res.status(400).json({
        success: false,
        message: `${flagName} must be a boolean`,
      });
    }
  }

  if (
    disabilityPercentage !== undefined &&
    disabilityPercentage !== null &&
    (typeof disabilityPercentage !== "number" ||
      Number.isNaN(disabilityPercentage) ||
      disabilityPercentage < 0 ||
      disabilityPercentage > 100)
  ) {
    return res.status(400).json({
      success: false,
      message: "disabilityPercentage must be a number between 0 and 100",
    });
  }

  if (
    interestedCategories !== undefined &&
    (!Array.isArray(interestedCategories) ||
      interestedCategories.length > 30 ||
      !interestedCategories.every(
        (category) => typeof category === "string" && category.length <= 100
      ))
  ) {
    return res.status(400).json({
      success: false,
      message: "Interested categories must be an array of up to 30 short strings",
    });
  }

  next();
};

module.exports = validateUserProfile;